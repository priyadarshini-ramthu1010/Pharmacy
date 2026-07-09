import json
from django.test import TestCase, Client
from django.urls import reverse
from .db import db, hash_password

class PharmacyAPITests(TestCase):
    def setUp(self):
        self.client = Client()
        
        # Clear collections in setup to isolate tests
        db.users.delete_many({})
        db.categories.delete_many({})
        db.medicines.delete_many({})
        db.cart.delete_many({})
        db.orders.delete_many({})

        # Insert a default category and medicine for tests
        self.test_cat = {
            "categoryName": "Pain Relief",
            "description": "Category for pain relief"
        }
        res_cat = db.categories.insert_one(self.test_cat)
        self.cat_id = res_cat.inserted_id

        self.test_med = {
            "medicineName": "Paracetamol 650 Test",
            "brand": "Cipla",
            "category": "Pain Relief",
            "price": 45.0,
            "stock": 100,
            "description": "Fever and pain reducer",
            "image": "",
            "expiryDate": "2028-12-31",
            "manufacturer": "Cipla Ltd."
        }
        res_med = db.medicines.insert_one(self.test_med)
        self.med_id = res_med.inserted_id

        # Insert a default customer and admin
        self.test_user = {
            "name": "Test Customer",
            "email": "test@gmail.com",
            "password": hash_password("testpwd123"),
            "role": "customer",
            "status": "active",
            "createdAt": "2026-07-09T15:00:00"
        }
        res_usr = db.users.insert_one(self.test_user)
        self.user_id = res_usr.inserted_id

        self.test_admin = {
            "name": "Test Admin",
            "email": "admin@gmail.com",
            "password": hash_password("adminpwd123"),
            "role": "admin",
            "status": "active",
            "createdAt": "2026-07-09T15:00:00"
        }
        res_adm = db.users.insert_one(self.test_admin)
        self.admin_id = res_adm.inserted_id

    def login_user(self, email, password):
        return self.client.post(
            reverse("api_login"),
            data=json.dumps({"email": email, "password": password}),
            content_type="application/json"
        )

    def test_user_registration(self):
        url = reverse("api_register")
        data = {
            "name": "New User",
            "email": "new@gmail.com",
            "password": "pwd123password",
            "role": "customer"
        }
        response = self.client.post(url, data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertIn("userId", response.json())

    def test_user_login_success(self):
        response = self.login_user("test@gmail.com", "testpwd123")
        self.assertEqual(response.status_code, 200)
        self.assertIn("Login successful!", response.json()["message"])

    def test_user_login_fail(self):
        response = self.client.post(
            reverse("api_login"),
            data=json.dumps({"email": ""}),
            content_type="application/json"
        )
        self.assertEqual(response.status_code, 400)

    def test_get_and_update_profile(self):
        # Attempt to get profile without login
        response = self.client.get(reverse("api_profile"))
        self.assertEqual(response.status_code, 401)

        # Login
        self.login_user("test@gmail.com", "testpwd123")

        # Get profile
        response = self.client.get(reverse("api_profile"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["email"], "test@gmail.com")

        # Update profile
        update_data = {
            "name": "Test Customer Updated",
            "phone": "1234567890",
            "address": "New Test Address"
        }
        response = self.client.put(reverse("api_profile"), data=json.dumps(update_data), content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["name"], "Test Customer Updated")
        self.assertEqual(response.json()["user"]["address"], "New Test Address")

    def test_categories_api(self):
        # List categories
        response = self.client.get(reverse("api_categories_list"))
        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(len(response.json()), 1)

        # Detail category
        response = self.client.get(reverse("api_category_detail", args=[self.cat_id]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["categoryName"], "Pain Relief")

    def test_medicines_api(self):
        # List medicines
        response = self.client.get(reverse("api_medicines_list"))
        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(len(response.json()), 1)

        # Detail medicine
        response = self.client.get(reverse("api_medicine_detail", args=[self.med_id]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["medicineName"], "Paracetamol 650 Test")

        # Search medicines
        response = self.client.get(reverse("api_medicines_search") + "?q=paracetamol")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()[0]["medicineName"], "Paracetamol 650 Test")

        # Test price filtering (test medicine price is 45.0)
        # Match price range
        response = self.client.get(reverse("api_medicines_list") + "?minPrice=30&maxPrice=50")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 1)
        self.assertEqual(response.json()[0]["medicineName"], "Paracetamol 650 Test")

        # Non-matching price range
        response = self.client.get(reverse("api_medicines_list") + "?minPrice=50&maxPrice=100")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 0)

    def test_cart_operations(self):
        # Login
        self.login_user("test@gmail.com", "testpwd123")

        # Add to cart
        data = {
            "medicineId": self.med_id,
            "quantity": 2
        }
        response = self.client.post(reverse("api_cart_add"), data=json.dumps(data), content_type="application/json")
        self.assertIn(response.status_code, [200, 201])
        self.assertEqual(len(response.json()["items"]), 1)
        self.assertEqual(response.json()["total"], 90.0)

        # Get cart
        response = self.client.get(reverse("api_cart"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["total"], 90.0)

        # Update cart item quantity
        update_data = {
            "medicineId": self.med_id,
            "quantity": 3
        }
        response = self.client.put(reverse("api_cart_update"), data=json.dumps(update_data), content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["items"][0]["quantity"], 3)
        self.assertEqual(response.json()["total"], 135.0)

        # Clear cart
        response = self.client.delete(reverse("api_cart_clear"))
        self.assertEqual(response.status_code, 200)
        
        # Verify cleared cart
        response = self.client.get(reverse("api_cart"))
        self.assertEqual(response.json()["items"], [])
        self.assertEqual(response.json()["total"], 0.0)

    def test_order_placement(self):
        # Login and add item to cart
        self.login_user("test@gmail.com", "testpwd123")
        self.client.post(
            reverse("api_cart_add"),
            data=json.dumps({"medicineId": self.med_id, "quantity": 1}),
            content_type="application/json"
        )

        # Checkout / Create Order
        data = {
            "paymentMethod": "Cash on Delivery"
        }
        response = self.client.post(reverse("api_orders_list"), data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "Pending")
        order_id = response.json()["_id"]

        # Check medicine stock was reduced
        med = db.medicines.find_one({"_id": self.med_id})
        self.assertEqual(med["stock"], 99) # Initial was 100, ordered 1

        # Check cart was cleared
        cart = db.cart.find_one({"userId": self.user_id})
        self.assertEqual(cart["items"], [])

        # List orders
        response = self.client.get(reverse("api_orders_list"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 1)

        # Cancel order before dispatch
        response = self.client.delete(reverse("api_order_detail", args=[order_id]))
        self.assertEqual(response.status_code, 200)
        
        # Check stock was restored
        med = db.medicines.find_one({"_id": self.med_id})
        self.assertEqual(med["stock"], 100)

    def test_admin_dashboard(self):
        # Login as Admin
        self.login_user("admin@gmail.com", "adminpwd123")

        # Get dashboard stats
        response = self.client.get(reverse("api_dashboard_summary"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["totalMedicines"], 1)
        self.assertEqual(response.json()["totalCategories"], 1)
        self.assertEqual(response.json()["totalUsers"], 2)
