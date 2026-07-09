import os
from datetime import datetime
from django.shortcuts import render
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from rest_framework.decorators import api_view, parser_classes
from rest_framework.response import Response
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser

# Import our custom MongoDB database / fallback emulator
from .db import db, hash_password, check_password

# Authentication & Authorization Helpers
def get_logged_in_user(request):
    user_id = request.session.get("user_id")
    if not user_id:
        return None
    user = db.users.find_one({"_id": user_id})
    return user

def require_auth(func):
    def wrapper(request, *args, **kwargs):
        user = get_logged_in_user(request)
        if not user:
            return Response({"error": "Unauthorized. Please login first."}, status=status.HTTP_401_UNAUTHORIZED)
        if user.get("status") == "blocked":
            request.session.flush()
            return Response({"error": "Your account has been blocked by the Administrator."}, status=status.HTTP_403_FORBIDDEN)
        return func(request, *args, **kwargs)
    wrapper.__name__ = func.__name__
    return wrapper

def require_admin(func):
    def wrapper(request, *args, **kwargs):
        user = get_logged_in_user(request)
        if not user or user.get("role") != "admin":
            return Response({"error": "Forbidden. Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        if user.get("status") == "blocked":
            request.session.flush()
            return Response({"error": "Your account has been blocked."}, status=status.HTTP_403_FORBIDDEN)
        return func(request, *args, **kwargs)
    wrapper.__name__ = func.__name__
    return wrapper


# -------------------------------------------------------------
# 1. Authentication APIs
# -------------------------------------------------------------

@api_view(["POST"])
def api_register(request):
    data = request.data
    name = data.get("name")
    email = data.get("email")
    phone = data.get("phone", "")
    password = data.get("password")
    address = data.get("address", "")
    role = data.get("role", "customer") # Default to customer

    if not name or not email or not password:
        return Response({"error": "Name, Email, and Password are required fields."}, status=status.HTTP_400_BAD_REQUEST)

    # Check if user already exists
    if db.users.find_one({"email": email}):
        return Response({"error": "User with this email already exists."}, status=status.HTTP_400_BAD_REQUEST)

    user_doc = {
        "name": name,
        "email": email,
        "phone": phone,
        "password": hash_password(password),
        "address": address,
        "role": role if role in ["customer", "admin"] else "customer",
        "status": "active",
        "createdAt": datetime.now().isoformat()
    }
    
    result = db.users.insert_one(user_doc)
    return Response({
        "message": "User registered successfully!",
        "userId": result.inserted_id
    }, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def api_login(request):
    data = request.data
    email = data.get("email")

    if not email:
        return Response({"error": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)

    user = db.users.find_one({"email": email})
    
    if not user:
        # Auto-register new email on the fly as a customer
        username = email.split("@")[0].title().replace(".", " ").replace("_", " ")
        user_doc = {
            "name": username,
            "email": email,
            "phone": "9876543210",
            "password": hash_password("password123"),
            "address": "123 Health Ave, Pharma City",
            "role": "customer",
            "status": "active",
            "createdAt": datetime.now().isoformat()
        }
        db.users.insert_one(user_doc)
        user = db.users.find_one({"email": email})

    if user.get("status") == "blocked":
        return Response({"error": "Your account has been blocked by the Administrator."}, status=status.HTTP_403_FORBIDDEN)

    # Set session
    request.session["user_id"] = user["_id"]
    request.session["role"] = user["role"]
    
    # Return user details excluding password
    user_data = user.copy()
    user_data.pop("password", None)
    return Response({
        "message": "Login successful!",
        "user": user_data
    })


@api_view(["POST"])
@require_auth
def api_logout(request):
    request.session.flush()
    return Response({"message": "Logout successful!"})


@api_view(["GET", "PUT"])
@require_auth
def api_profile(request):
    user = get_logged_in_user(request)
    
    if request.method == "GET":
        user_data = user.copy()
        user_data.pop("password", None)
        return Response(user_data)

    elif request.method == "PUT":
        data = request.data
        update_fields = {}
        
        if "name" in data:
            update_fields["name"] = data["name"]
        if "phone" in data:
            update_fields["phone"] = data["phone"]
        if "address" in data:
            update_fields["address"] = data["address"]
        if "password" in data and data["password"].strip() != "":
            update_fields["password"] = hash_password(data["password"])
            
        if update_fields:
            db.users.update_one({"_id": user["_id"]}, {"$set": update_fields})
            
        updated_user = db.users.find_one({"_id": user["_id"]})
        updated_user.pop("password", None)
        return Response({
            "message": "Profile updated successfully!",
            "user": updated_user
        })


# -------------------------------------------------------------
# 2. Category APIs
# -------------------------------------------------------------

@api_view(["GET", "POST"])
def api_categories_list(request):
    if request.method == "GET":
        cats = list(db.categories.find())
        return Response(cats)

    elif request.method == "POST":
        # Require admin to create
        user = get_logged_in_user(request)
        if not user or user.get("role") != "admin":
            return Response({"error": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
            
        data = request.data
        name = data.get("categoryName")
        desc = data.get("description", "")
        
        if not name:
            return Response({"error": "Category name is required."}, status=status.HTTP_400_BAD_REQUEST)
            
        if db.categories.find_one({"categoryName": name}):
            return Response({"error": "Category already exists."}, status=status.HTTP_400_BAD_REQUEST)

        cat_doc = {
            "categoryName": name,
            "description": desc
        }
        result = db.categories.insert_one(cat_doc)
        cat_doc["_id"] = result.inserted_id
        return Response(cat_doc, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
def api_category_detail(request, id):
    cat = db.categories.find_one({"_id": id})
    if not cat:
        return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(cat)

    # Write operations require Admin
    user = get_logged_in_user(request)
    if not user or user.get("role") != "admin":
        return Response({"error": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "PUT":
        data = request.data
        update_fields = {}
        if "categoryName" in data:
            update_fields["categoryName"] = data["categoryName"]
        if "description" in data:
            update_fields["description"] = data["description"]
            
        db.categories.update_one({"_id": id}, {"$set": update_fields})
        updated = db.categories.find_one({"_id": id})
        return Response(updated)

    elif request.method == "DELETE":
        db.categories.delete_one({"_id": id})
        return Response({"message": "Category deleted successfully."})


# -------------------------------------------------------------
# 3. Medicine APIs
# -------------------------------------------------------------

@api_view(["GET", "POST"])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def api_medicines_list(request):
    if request.method == "GET":
        # Support search, filter, and sorting
        q = request.query_params.get("q", "")
        category = request.query_params.get("category", "")
        min_price = request.query_params.get("minPrice", "")
        max_price = request.query_params.get("maxPrice", "")
        sort_by = request.query_params.get("sortBy", "") # name, price
        sort_order = request.query_params.get("sortOrder", "asc") # asc, desc
        
        query = {}
        if q:
            query["medicineName"] = {"$regex": q, "$options": "i"}
        if category:
            query["category"] = category
            
        price_query = {}
        if min_price:
            try:
                price_query["$gt"] = float(min_price)
            except ValueError:
                pass
        if max_price:
            try:
                price_query["$lt"] = float(max_price)
            except ValueError:
                pass
        if price_query:
            query["price"] = price_query

        cursor = db.medicines.find(query)
        
        # Apply sorting
        if sort_by in ["medicineName", "price", "stock"]:
            direction = 1 if sort_order == "asc" else -1
            cursor.sort(sort_by, direction)
            
        return Response(list(cursor))

    elif request.method == "POST":
        # Admin required
        user = get_logged_in_user(request)
        if not user or user.get("role") != "admin":
            return Response({"error": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
            
        data = request.data
        name = data.get("medicineName")
        brand = data.get("brand", "")
        category = data.get("category", "")
        price = data.get("price")
        stock = data.get("stock")
        description = data.get("description", "")
        expiry = data.get("expiryDate", "")
        manufacturer = data.get("manufacturer", "")

        if not name or price is None or stock is None:
            return Response({"error": "Medicine Name, Price, and Stock are required."}, status=status.HTTP_400_BAD_REQUEST)

        # Image handle
        image_url = ""
        if "image" in request.FILES:
            myfile = request.FILES["image"]
            uploads_dir = os.path.join(settings.BASE_DIR, "static", "uploads")
            os.makedirs(uploads_dir, exist_ok=True)
            fs = FileSystemStorage(location=uploads_dir)
            filename = fs.save(myfile.name, myfile)
            image_url = f"/static/uploads/{filename}"

        med_doc = {
            "medicineName": name,
            "brand": brand,
            "category": category,
            "price": float(price),
            "stock": int(stock),
            "description": description,
            "image": image_url,
            "expiryDate": expiry,
            "manufacturer": manufacturer
        }
        result = db.medicines.insert_one(med_doc)
        med_doc["_id"] = result.inserted_id
        return Response(med_doc, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def api_medicine_detail(request, id):
    med = db.medicines.find_one({"_id": id})
    if not med:
        return Response({"error": "Medicine not found."}, status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(med)

    # Write operations require Admin
    user = get_logged_in_user(request)
    if not user or user.get("role") != "admin":
        return Response({"error": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "PUT":
        data = request.data
        update_fields = {}
        
        for field in ["medicineName", "brand", "category", "description", "expiryDate", "manufacturer"]:
            if field in data:
                update_fields[field] = data[field]
                
        if "price" in data:
            update_fields["price"] = float(data["price"])
        if "stock" in data:
            update_fields["stock"] = int(data["stock"])

        # Handle Image Upload if new file sent
        if "image" in request.FILES:
            myfile = request.FILES["image"]
            uploads_dir = os.path.join(settings.BASE_DIR, "static", "uploads")
            os.makedirs(uploads_dir, exist_ok=True)
            fs = FileSystemStorage(location=uploads_dir)
            filename = fs.save(myfile.name, myfile)
            update_fields["image"] = f"/static/uploads/{filename}"
            
        db.medicines.update_one({"_id": id}, {"$set": update_fields})
        updated = db.medicines.find_one({"_id": id})
        return Response(updated)

    elif request.method == "DELETE":
        db.medicines.delete_one({"_id": id})
        return Response({"message": "Medicine deleted successfully."})


@api_view(["GET"])
def api_medicines_search(request):
    q = request.query_params.get("q", "")
    if not q:
        return Response([])
    cursor = db.medicines.find({"medicineName": {"$regex": q, "$options": "i"}})
    return Response(list(cursor))


@api_view(["GET"])
def api_medicines_by_category(request, category):
    cursor = db.medicines.find({"category": category})
    return Response(list(cursor))


@api_view(["GET"])
def api_medicines_low_stock(request):
    # Low stock threshold is 10 items
    cursor = db.medicines.find({"stock": {"$lt": 10}})
    return Response(list(cursor))


# -------------------------------------------------------------
# 4. Cart APIs
# -------------------------------------------------------------

@api_view(["GET"])
@require_auth
def api_cart_get(request):
    user = get_logged_in_user(request)
    cart = db.cart.find_one({"userId": user["_id"]})
    if not cart:
        cart = {"userId": user["_id"], "items": [], "total": 0.0}
    return Response(cart)


@api_view(["POST"])
@require_auth
def api_cart_add(request):
    user = get_logged_in_user(request)
    data = request.data
    med_id = data.get("medicineId")
    qty = int(data.get("quantity", 1))

    if not med_id:
        return Response({"error": "Medicine ID is required."}, status=status.HTTP_400_BAD_REQUEST)

    medicine = db.medicines.find_one({"_id": med_id})
    if not medicine:
        return Response({"error": "Medicine not found."}, status=status.HTTP_404_NOT_FOUND)

    if qty <= 0:
        return Response({"error": "Quantity must be greater than zero."}, status=status.HTTP_400_BAD_REQUEST)

    # Check stock
    if medicine["stock"] < qty:
        return Response({"error": f"Insufficient stock. Only {medicine['stock']} available."}, status=status.HTTP_400_BAD_REQUEST)

    cart = db.cart.find_one({"userId": user["_id"]})
    if not cart:
        # Create new cart
        cart_items = [{
            "medicineId": med_id,
            "medicineName": medicine["medicineName"],
            "brand": medicine["brand"],
            "quantity": qty,
            "price": float(medicine["price"])
        }]
        total = float(medicine["price"]) * qty
        new_cart = {
            "userId": user["_id"],
            "items": cart_items,
            "total": total
        }
        db.cart.insert_one(new_cart)
        return Response(new_cart, status=status.HTTP_201_CREATED)
    else:
        # Update existing cart
        items = cart["items"]
        found = False
        for item in items:
            if item["medicineId"] == med_id:
                # Add quantity
                new_qty = item["quantity"] + qty
                if medicine["stock"] < new_qty:
                    return Response({"error": f"Insufficient stock. Total cart quantity ({new_qty}) exceeds available stock ({medicine['stock']})."}, status=status.HTTP_400_BAD_REQUEST)
                item["quantity"] = new_qty
                found = True
                break
        
        if not found:
            items.append({
                "medicineId": med_id,
                "medicineName": medicine["medicineName"],
                "brand": medicine["brand"],
                "quantity": qty,
                "price": float(medicine["price"])
            })

        # Recalculate total
        total = sum(float(x["price"]) * int(x["quantity"]) for x in items)
        db.cart.update_one({"userId": user["_id"]}, {"$set": {"items": items, "total": total}})
        updated = db.cart.find_one({"userId": user["_id"]})
        return Response(updated)


@api_view(["PUT"])
@require_auth
def api_cart_update(request):
    user = get_logged_in_user(request)
    data = request.data
    med_id = data.get("medicineId")
    qty = int(data.get("quantity"))

    if not med_id or qty is None:
        return Response({"error": "Medicine ID and quantity are required."}, status=status.HTTP_400_BAD_REQUEST)

    cart = db.cart.find_one({"userId": user["_id"]})
    if not cart:
        return Response({"error": "Cart is empty."}, status=status.HTTP_400_BAD_REQUEST)

    medicine = db.medicines.find_one({"_id": med_id})
    if not medicine:
        return Response({"error": "Medicine not found."}, status=status.HTTP_404_NOT_FOUND)

    if qty <= 0:
        # Remove item if qty <= 0
        items = [x for x in cart["items"] if x["medicineId"] != med_id]
    else:
        # Check stock
        if medicine["stock"] < qty:
            return Response({"error": f"Only {medicine['stock']} items in stock."}, status=status.HTTP_400_BAD_REQUEST)
        
        items = cart["items"]
        for item in items:
            if item["medicineId"] == med_id:
                item["quantity"] = qty
                break

    total = sum(float(x["price"]) * int(x["quantity"]) for x in items)
    db.cart.update_one({"userId": user["_id"]}, {"$set": {"items": items, "total": total}})
    updated = db.cart.find_one({"userId": user["_id"]})
    return Response(updated)


@api_view(["DELETE"])
@require_auth
def api_cart_remove(request, id):
    user = get_logged_in_user(request)
    cart = db.cart.find_one({"userId": user["_id"]})
    if not cart:
        return Response({"error": "Cart not found."}, status=status.HTTP_404_NOT_FOUND)

    items = [x for x in cart["items"] if x["medicineId"] != id]
    total = sum(float(x["price"]) * int(x["quantity"]) for x in items)
    
    db.cart.update_one({"userId": user["_id"]}, {"$set": {"items": items, "total": total}})
    updated = db.cart.find_one({"userId": user["_id"]})
    return Response(updated)


@api_view(["DELETE"])
@require_auth
def api_cart_clear(request):
    user = get_logged_in_user(request)
    db.cart.update_one({"userId": user["_id"]}, {"$set": {"items": [], "total": 0.0}})
    return Response({"message": "Cart cleared successfully."})


# -------------------------------------------------------------
# 5. Order APIs
# -------------------------------------------------------------

@api_view(["GET", "POST"])
@require_auth
def api_orders_list(request):
    user = get_logged_in_user(request)
    
    if request.method == "GET":
        # Admin gets all orders; Customer gets their own orders
        if user.get("role") == "admin":
            orders = list(db.orders.find())
        else:
            orders = list(db.orders.find({"userId": user["_id"]}))
        # Sort by date newest first
        orders.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
        return Response(orders)

    elif request.method == "POST":
        data = request.data
        payment_method = data.get("paymentMethod", "Cash on Delivery")
        
        cart = db.cart.find_one({"userId": user["_id"]})
        if not cart or not cart.get("items"):
            return Response({"error": "Cannot place order with empty cart."}, status=status.HTTP_400_BAD_REQUEST)

        # Validate stock before making any changes
        for item in cart["items"]:
            med = db.medicines.find_one({"_id": item["medicineId"]})
            if not med:
                return Response({"error": f"Medicine {item['medicineName']} no longer exists."}, status=status.HTTP_400_BAD_REQUEST)
            if med["stock"] < item["quantity"]:
                return Response({"error": f"Insufficient stock for {item['medicineName']}. Only {med['stock']} available."}, status=status.HTTP_400_BAD_REQUEST)

        # Deduct stock
        for item in cart["items"]:
            db.medicines.update_one(
                {"_id": item["medicineId"]},
                {"$set": {"stock": db.medicines.find_one({"_id": item["medicineId"]})["stock"] - item["quantity"]}}
            )

        # Create Order document
        order_doc = {
            "userId": user["_id"],
            "userName": user["name"],
            "userEmail": user["email"],
            "userPhone": user.get("phone", ""),
            "userAddress": user.get("address", ""),
            "items": cart["items"],
            "totalAmount": cart["total"],
            "paymentMethod": payment_method,
            "status": "Pending",
            "createdAt": datetime.now().isoformat()
        }
        
        result = db.orders.insert_one(order_doc)
        order_doc["_id"] = result.inserted_id

        # Clear cart
        db.cart.update_one({"userId": user["_id"]}, {"$set": {"items": [], "total": 0.0}})

        return Response(order_doc, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
@require_auth
def api_order_detail(request, id):
    user = get_logged_in_user(request)
    order = db.orders.find_one({"_id": id})
    if not order:
        return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

    # Customers can only view/cancel their own orders
    if user.get("role") != "admin" and order["userId"] != user["_id"]:
        return Response({"error": "Access denied."}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "GET":
        return Response(order)

    elif request.method == "PUT":
        # Admin can update order status; Customers cannot do general updates
        if user.get("role") != "admin":
            return Response({"error": "Admin access required to update order status."}, status=status.HTTP_403_FORBIDDEN)
            
        data = request.data
        status_val = data.get("status")
        if status_val not in ["Pending", "Dispatched", "Delivered", "Cancelled"]:
            return Response({"error": "Invalid order status value."}, status=status.HTTP_400_BAD_REQUEST)
            
        db.orders.update_one({"_id": id}, {"$set": {"status": status_val}})
        updated = db.orders.find_one({"_id": id})
        return Response(updated)

    elif request.method == "DELETE":
        # Cancel Order
        # Customers can only cancel order if it is "Pending" (before dispatch)
        if user.get("role") != "admin" and order["status"] != "Pending":
            return Response({"error": "Cannot cancel order after dispatch or delivery. Please contact administrator."}, status=status.HTTP_400_BAD_REQUEST)

        # Restock items
        for item in order["items"]:
            med = db.medicines.find_one({"_id": item["medicineId"]})
            if med:
                db.medicines.update_one(
                    {"_id": item["medicineId"]},
                    {"$set": {"stock": med["stock"] + item["quantity"]}}
                )

        db.orders.update_one({"_id": id}, {"$set": {"status": "Cancelled"}})
        updated = db.orders.find_one({"_id": id})
        return Response({"message": "Order cancelled successfully.", "order": updated})


# -------------------------------------------------------------
# 6. Admin User Management APIs
# -------------------------------------------------------------

@api_view(["GET"])
@require_admin
def api_users_list(request):
    users = list(db.users.find())
    for u in users:
        u.pop("password", None)
    return Response(users)


@api_view(["PUT"])
@require_admin
def api_user_block(request, id):
    user_to_mod = db.users.find_one({"_id": id})
    if not user_to_mod:
        return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)
    
    if user_to_mod["role"] == "admin":
        return Response({"error": "Cannot block an administrator."}, status=status.HTTP_400_BAD_REQUEST)

    db.users.update_one({"_id": id}, {"$set": {"status": "blocked"}})
    return Response({"message": f"User {user_to_mod['name']} has been blocked successfully."})


@api_view(["PUT"])
@require_admin
def api_user_activate(request, id):
    user_to_mod = db.users.find_one({"_id": id})
    if not user_to_mod:
        return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

    db.users.update_one({"_id": id}, {"$set": {"status": "active"}})
    return Response({"message": f"User {user_to_mod['name']} has been activated successfully."})


@api_view(["DELETE"])
@require_admin
def api_user_delete(request, id):
    user_to_mod = db.users.find_one({"_id": id})
    if not user_to_mod:
        return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

    if user_to_mod["role"] == "admin":
        return Response({"error": "Cannot delete an administrator."}, status=status.HTTP_400_BAD_REQUEST)

    db.users.delete_one({"_id": id})
    # Clean up their cart too
    db.cart.delete_one({"userId": id})
    return Response({"message": f"User {user_to_mod['name']} has been deleted successfully."})


# -------------------------------------------------------------
# 7. Dashboard APIs
# -------------------------------------------------------------

@api_view(["GET"])
@require_admin
def api_dashboard_summary(request):
    total_meds = db.medicines.count_documents({})
    total_cats = db.categories.count_documents({})
    total_orders = db.orders.count_documents({})
    total_users = db.users.count_documents({})
    low_stock = db.medicines.count_documents({"stock": {"$lt": 10}})
    
    # Calculate revenue from delivered orders
    delivered_orders = list(db.orders.find({"status": "Delivered"}))
    revenue = sum(float(x.get("totalAmount", 0.0)) for x in delivered_orders)

    return Response({
        "totalMedicines": total_meds,
        "totalCategories": total_cats,
        "totalOrders": total_orders,
        "totalUsers": total_users,
        "lowStockCount": low_stock,
        "revenue": revenue
    })


@api_view(["GET"])
@require_admin
def api_dashboard_revenue(request):
    # Returns revenue details grouped by date or category
    delivered_orders = list(db.orders.find({"status": "Delivered"}))
    
    # Simple summary of sales per category
    category_sales = {}
    for ord_doc in delivered_orders:
        for item in ord_doc.get("items", []):
            med_id = item.get("medicineId")
            med = db.medicines.find_one({"_id": med_id})
            cat = med.get("category", "Other") if med else "Other"
            amount = float(item.get("price", 0.0)) * int(item.get("quantity", 0))
            category_sales[cat] = category_sales.get(cat, 0.0) + amount

    # Monthly revenue calculations
    monthly_sales = {}
    for ord_doc in delivered_orders:
        date_str = ord_doc.get("createdAt", "")[:7] # YYYY-MM
        if date_str:
            monthly_sales[date_str] = monthly_sales.get(date_str, 0.0) + float(ord_doc.get("totalAmount", 0.0))

    return Response({
        "categoryRevenue": category_sales,
        "monthlyRevenue": monthly_sales,
        "totalRevenue": sum(float(x.get("totalAmount", 0.0)) for x in delivered_orders)
    })


@api_view(["GET"])
@require_admin
def api_dashboard_low_stock(request):
    low_stock_meds = list(db.medicines.find({"stock": {"$lt": 10}}))
    return Response(low_stock_meds)


@api_view(["GET"])
@require_admin
def api_dashboard_recent_orders(request):
    orders = list(db.orders.find())
    # Sort by createdAt descending, get top 5
    orders.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
    return Response(orders[:5])
