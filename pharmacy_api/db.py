import os
import json
import uuid
import bcrypt
from pymongo import MongoClient
from pymongo.errors import ServerSelectionTimeoutError, ConnectionFailure

# Base Directory of the Django project
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_DATA_DIR = os.path.join(BASE_DIR, "db_data")

# Check if we should use a real MongoDB server
MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
DB_NAME = "pharmacy_db"

class JSONCursor:
    def __init__(self, results):
        self.results = results
        self._index = 0

    def sort(self, key_or_list, direction=1):
        if isinstance(key_or_list, list):
            sort_fields = key_or_list
        else:
            sort_fields = [(key_or_list, direction)]

        for field, order in reversed(sort_fields):
            reverse = (order == -1)
            def get_val(x):
                val = x.get(field, "")
                if val is None:
                    return ""
                try:
                    return float(val)
                except (ValueError, TypeError):
                    return str(val).lower()
            self.results.sort(key=get_val, reverse=reverse)
        return self

    def limit(self, count):
        self.results = self.results[:count]
        return self

    def __iter__(self):
        return iter(self.results)

    def __getitem__(self, index):
        return self.results[index]

    def __len__(self):
        return len(self.results)


class JSONCollection:
    def __init__(self, db_dir, name):
        self.db_dir = db_dir
        self.name = name
        self.file_path = os.path.join(db_dir, f"{name}.json")
        if not os.path.exists(self.file_path):
            with open(self.file_path, "w") as f:
                json.dump([], f)

    def _read(self):
        try:
            with open(self.file_path, "r") as f:
                return json.load(f)
        except Exception:
            return []

    def _write(self, data):
        with open(self.file_path, "w") as f:
            json.dump(data, f, indent=4, default=str)

    def find(self, query=None, sort=None, limit=None):
        data = self._read()
        results = []
        for doc in data:
            if self._match(doc, query):
                results.append(doc.copy())
        cursor = JSONCursor(results)
        if sort:
            cursor.sort(sort)
        if limit:
            cursor.limit(limit)
        return cursor

    def find_one(self, query=None):
        data = self._read()
        for doc in data:
            if self._match(doc, query):
                return doc.copy()
        return None

    def insert_one(self, document):
        data = self._read()
        doc = document.copy()
        if "_id" not in doc:
            doc["_id"] = str(uuid.uuid4())
        data.append(doc)
        self._write(data)
        class InsertOneResult:
            def __init__(self, inserted_id):
                self.inserted_id = inserted_id
        return InsertOneResult(doc["_id"])

    def update_one(self, query, update_dict, upsert=False):
        data = self._read()
        matched = False
        set_data = update_dict.get("$set", {})
        push_data = update_dict.get("$push", {})

        for doc in data:
            if self._match(doc, query):
                matched = True
                # Apply $set
                for k, v in set_data.items():
                    if "." in k:
                        parts = k.split(".")
                        curr = doc
                        for p in parts[:-1]:
                            if p not in curr or not isinstance(curr[p], dict):
                                curr[p] = {}
                            curr = curr[p]
                        curr[parts[-1]] = v
                    else:
                        doc[k] = v
                # Apply $push
                for k, v in push_data.items():
                    if k not in doc:
                        doc[k] = []
                    if isinstance(doc[k], list):
                        if isinstance(v, dict) and "$each" in v:
                            doc[k].extend(v["$each"])
                        else:
                            doc[k].append(v)
                break

        if not matched and upsert:
            new_doc = query.copy()
            for k, v in set_data.items():
                new_doc[k] = v
            if "_id" not in new_doc:
                new_doc["_id"] = str(uuid.uuid4())
            data.append(new_doc)
            self._write(data)
            return True

        if matched:
            self._write(data)
        class UpdateResult:
            def __init__(self, matched_count, modified_count):
                self.matched_count = matched_count
                self.modified_count = modified_count
        return UpdateResult(1 if matched else 0, 1 if matched else 0)

    def delete_one(self, query):
        data = self._read()
        deleted = False
        for idx, doc in enumerate(data):
            if self._match(doc, query):
                del data[idx]
                deleted = True
                break
        if deleted:
            self._write(data)
        class DeleteResult:
            def __init__(self, deleted_count):
                self.deleted_count = deleted_count
        return DeleteResult(1 if deleted else 0)

    def delete_many(self, query):
        data = self._read()
        initial_len = len(data)
        data = [doc for doc in data if not self._match(doc, query)]
        deleted_count = initial_len - len(data)
        if deleted_count > 0:
            self._write(data)
        class DeleteResult:
            def __init__(self, deleted_count):
                self.deleted_count = deleted_count
        return DeleteResult(deleted_count)

    def count_documents(self, query):
        data = self._read()
        count = 0
        for doc in data:
            if self._match(doc, query):
                count += 1
        return count

    def _match(self, doc, query):
        if not query:
            return True
        for qkey, qval in query.items():
            if qkey == "$or":
                any_match = False
                for sub_q in qval:
                    if self._match(doc, sub_q):
                        any_match = True
                        break
                if not any_match:
                    return False
                continue

            doc_val = doc
            if "." in qkey:
                parts = qkey.split(".")
                for p in parts:
                    if isinstance(doc_val, dict) and p in doc_val:
                        doc_val = doc_val[p]
                    else:
                        doc_val = None
                        break
            else:
                doc_val = doc.get(qkey)

            if isinstance(qval, dict):
                for op, op_val in qval.items():
                    if op == "$regex":
                        import re
                        options = qval.get("$options", "")
                        flags = 0
                        if "i" in options:
                            flags = re.IGNORECASE
                        try:
                            pattern = re.compile(str(op_val), flags)
                            if doc_val is None or not pattern.search(str(doc_val)):
                                return False
                        except Exception:
                            return False
                    elif op == "$options":
                        continue
                    elif op == "$gt":
                        try:
                            if doc_val is None or not (float(doc_val) > float(op_val)):
                                return False
                        except Exception:
                            return False
                    elif op == "$lt":
                        try:
                            if doc_val is None or not (float(doc_val) < float(op_val)):
                                return False
                        except Exception:
                            return False
                    elif op == "$in":
                        if doc_val not in op_val:
                            return False
                    elif op == "$ne":
                        if doc_val == op_val:
                            return False
            else:
                # Compare as strings or values depending on type
                if doc_val is None:
                    return False
                if str(doc_val).lower() != str(qval).lower():
                    return False
        return True


class JSONDatabase:
    def __init__(self, db_dir):
        self.db_dir = db_dir
        os.makedirs(db_dir, exist_ok=True)
        self._collections = {}

    def __getattr__(self, name):
        if name not in self._collections:
            self._collections[name] = JSONCollection(self.db_dir, name)
        return self._collections[name]

    def __getitem__(self, name):
        return getattr(self, name)


# Initialize Database Client
db = None
try:
    # Try connecting to real MongoDB first
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
    # Trigger a call to check if connection works
    client.server_info()
    db = client[DB_NAME]
    print("Database Connection Status: Connected to MongoDB server successfully!")
except (ServerSelectionTimeoutError, ConnectionFailure, Exception) as e:
    print(f"Database Connection Status: MongoDB not detected ({e}). Using persistent JSON database emulator.")
    db = JSONDatabase(DB_DATA_DIR)


# Password hashing helpers using bcrypt
def hash_password(password):
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def check_password(password, hashed):
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def seed_database():
    """Seeds the database collections if they are empty."""
    # 1. Categories
    if db.categories.count_documents({}) == 0:
        categories = [
            {"categoryName": "Pain Relief", "description": "Medicines for pain and inflammation relief"},
            {"categoryName": "Diabetes", "description": "Treatments and insulin for blood glucose control"},
            {"categoryName": "Vitamin Supplements", "description": "Multivitamins, mineral pills, and health boosters"},
            {"categoryName": "Skin Care", "description": "Dermatological creams, lotions, and treatments"},
            {"categoryName": "Baby Care", "description": "Nourishing lotions, powders, and baby essentials"},
            {"categoryName": "Allergy", "description": "Antihistamines and allergy relief pills"}
        ]
        for cat in categories:
            db.categories.insert_one(cat)
        print("Seeded Categories.")

    # 2. Medicines
    if db.medicines.count_documents({}) <= 7:
        # Delete existing 7 to avoid duplicates during re-seeding
        db.medicines.delete_many({})
        medicines = [
            {
                "medicineName": "Paracetamol 650",
                "brand": "Cipla",
                "category": "Pain Relief",
                "price": 45.0,
                "stock": 120,
                "description": "Used to treat mild to moderate pain and reduce fever.",
                "image": "",
                "expiryDate": "2028-12-31",
                "manufacturer": "Cipla Ltd."
            },
            {
                "medicineName": "Dolo 650",
                "brand": "Micro Labs",
                "category": "Pain Relief",
                "price": 38.0,
                "stock": 90,
                "description": "Effective anti-pyretic and pain reliever tablet.",
                "image": "",
                "expiryDate": "2028-10-30",
                "manufacturer": "Micro Labs Ltd."
            },
            {
                "medicineName": "Metformin 500",
                "brand": "Sun Pharma",
                "category": "Diabetes",
                "price": 80.0,
                "stock": 65,
                "description": "Oral diabetes medicine that helps control blood sugar levels.",
                "image": "",
                "expiryDate": "2027-08-15",
                "manufacturer": "Sun Pharmaceutical Industries"
            },
            {
                "medicineName": "Vitamin C Tablets",
                "brand": "Himalaya",
                "category": "Vitamin Supplements",
                "price": 150.0,
                "stock": 50,
                "description": "Daily immunity booster with Vitamin C and Zinc.",
                "image": "",
                "expiryDate": "2029-01-01",
                "manufacturer": "The Himalaya Drug Company"
            },
            {
                "medicineName": "Cetirizine",
                "brand": "Dr. Reddy's",
                "category": "Allergy",
                "price": 65.0,
                "stock": 150,
                "description": "Antihistamine that reduces natural chemical histamine in the body.",
                "image": "",
                "expiryDate": "2028-05-20",
                "manufacturer": "Dr. Reddy's Laboratories"
            },
            {
                "medicineName": "Moisturizing Cream",
                "brand": "Nivea",
                "category": "Skin Care",
                "price": 220.0,
                "stock": 40,
                "description": "Deeply nourishing cream for soft and healthy skin.",
                "image": "",
                "expiryDate": "2028-04-10",
                "manufacturer": "Beiersdorf AG"
            },
            {
                "medicineName": "Baby Lotion",
                "brand": "Johnson's",
                "category": "Baby Care",
                "price": 180.0,
                "stock": 70,
                "description": "Gentle, hypoallergenic lotion designed for baby's soft skin.",
                "image": "",
                "expiryDate": "2027-11-25",
                "manufacturer": "Johnson & Johnson"
            },
            {
                "medicineName": "Ibuprofen 400",
                "brand": "Abbott",
                "category": "Pain Relief",
                "price": 50.0,
                "stock": 80,
                "description": "Nonsteroidal anti-inflammatory drug (NSAID) used for pain relief.",
                "image": "",
                "expiryDate": "2028-09-12",
                "manufacturer": "Abbott Laboratories"
            },
            {
                "medicineName": "Cough Syrup",
                "brand": "Benadryl",
                "category": "Allergy",
                "price": 120.0,
                "stock": 110,
                "description": "Relieves cough, throat irritation, and runny nose.",
                "image": "",
                "expiryDate": "2027-06-30",
                "manufacturer": "Kenvue Inc."
            },
            {
                "medicineName": "Insulin Glargine",
                "brand": "Lantus",
                "category": "Diabetes",
                "price": 350.0,
                "stock": 30,
                "description": "Long-acting insulin used to treat type 1 and type 2 diabetes.",
                "image": "",
                "expiryDate": "2027-03-15",
                "manufacturer": "Sanofi"
            },
            {
                "medicineName": "Aspirin 75",
                "brand": "Bayer",
                "category": "Pain Relief",
                "price": 30.0,
                "stock": 150,
                "description": "Low-dose aspirin used to prevent blood clots and stroke risk.",
                "image": "",
                "expiryDate": "2029-02-28",
                "manufacturer": "Bayer AG"
            },
            {
                "medicineName": "Antacid Liquid",
                "brand": "Gaviscon",
                "category": "Pain Relief",
                "price": 90.0,
                "stock": 60,
                "description": "Fast-acting relief from heartburn, acid reflux, and indigestion.",
                "image": "",
                "expiryDate": "2028-01-20",
                "manufacturer": "Reckitt Benckiser"
            },
            {
                "medicineName": "Calcium Supplements",
                "brand": "Caltrate",
                "category": "Vitamin Supplements",
                "price": 160.0,
                "stock": 75,
                "description": "Supports strong bones and healthy muscle function.",
                "image": "",
                "expiryDate": "2029-05-10",
                "manufacturer": "Haleon plc"
            }
        ]
        for med in medicines:
            db.medicines.insert_one(med)
        print("Seeded Medicines.")

    # 3. Users
    if db.users.count_documents({}) == 0:
        users = [
            {
                "name": "Admin",
                "email": "admin@pharmacy.com",
                "phone": "9999999999",
                "password": hash_password("admin123"),
                "address": "123 Admin HQ, Medical Plaza",
                "role": "admin",
                "createdAt": "2026-07-09T15:00:00"
            },
            {
                "name": "Rahul Sharma",
                "email": "rahul@gmail.com",
                "phone": "9876543210",
                "password": hash_password("rahul123"),
                "address": "B-404, Shanti Nagar, New Delhi",
                "role": "customer",
                "createdAt": "2026-07-09T15:01:00"
            },
            {
                "name": "Priya Verma",
                "email": "priya@gmail.com",
                "phone": "9812345678",
                "password": hash_password("priya123"),
                "address": "Flat 12A, Lotus Apartments, Mumbai",
                "role": "customer",
                "createdAt": "2026-07-09T15:02:00"
            }
        ]
        for usr in users:
            db.users.insert_one(usr)
        print("Seeded Users.")

    # 4. Orders
    if db.orders.count_documents({}) == 0:
        # Fetch Rahul and Priya to map userId
        rahul = db.users.find_one({"email": "rahul@gmail.com"})
        priya = db.users.find_one({"email": "priya@gmail.com"})
        
        # Fetch medicines to map medicineId and price
        para = db.medicines.find_one({"medicineName": "Paracetamol 650"})
        vitc = db.medicines.find_one({"medicineName": "Vitamin C Tablets"})

        if rahul and priya and para and vitc:
            orders = [
                {
                    "userId": rahul["_id"],
                    "items": [
                        {
                            "medicineId": para["_id"],
                            "medicineName": para["medicineName"],
                            "quantity": 2,
                            "price": para["price"]
                        }
                    ],
                    "totalAmount": 90.0,
                    "paymentMethod": "Cash on Delivery",
                    "status": "Pending",
                    "createdAt": "2026-07-09T15:01:30"
                },
                {
                    "userId": priya["_id"],
                    "items": [
                        {
                            "medicineId": vitc["_id"],
                            "medicineName": vitc["medicineName"],
                            "quantity": 1,
                            "price": vitc["price"]
                        }
                    ],
                    "totalAmount": 150.0,
                    "paymentMethod": "Cash on Delivery",
                    "status": "Delivered",
                    "createdAt": "2026-07-09T15:02:15"
                }
            ]
            for ord_doc in orders:
                db.orders.insert_one(ord_doc)
            print("Seeded Orders.")

# Run seeding
seed_database()
