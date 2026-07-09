from django.urls import path
from . import views

urlpatterns = [
    # Authentication
    path("register", views.api_register, name="api_register"),
    path("login", views.api_login, name="api_login"),
    path("logout", views.api_logout, name="api_logout"),
    path("profile", views.api_profile, name="api_profile"),

    # Categories
    path("categories", views.api_categories_list, name="api_categories_list"),
    path("categories/<str:id>", views.api_category_detail, name="api_category_detail"),

    # Medicines
    path("medicines", views.api_medicines_list, name="api_medicines_list"),
    path("medicines/search", views.api_medicines_search, name="api_medicines_search"),
    path("medicines/low-stock", views.api_medicines_low_stock, name="api_medicines_low_stock"),
    path("medicines/category/<str:category>", views.api_medicines_by_category, name="api_medicines_by_category"),
    path("medicines/<str:id>", views.api_medicine_detail, name="api_medicine_detail"),

    # Cart
    path("cart", views.api_cart_get, name="api_cart"),
    path("cart/add", views.api_cart_add, name="api_cart_add"),
    path("cart/update", views.api_cart_update, name="api_cart_update"),
    path("cart/remove/<str:id>", views.api_cart_remove, name="api_cart_remove"),
    path("cart/clear", views.api_cart_clear, name="api_cart_clear"),

    # Orders
    path("orders", views.api_orders_list, name="api_orders_list"),
    path("orders/<str:id>", views.api_order_detail, name="api_order_detail"),

    # Admin User Management
    path("users", views.api_users_list, name="api_users_list"),
    path("users/<str:id>/block", views.api_user_block, name="api_user_block"),
    path("users/<str:id>/activate", views.api_user_activate, name="api_user_activate"),
    path("users/<str:id>", views.api_user_delete, name="api_user_delete"),

    # Admin Dashboard
    path("dashboard", views.api_dashboard_summary, name="api_dashboard_summary"),
    path("dashboard/revenue", views.api_dashboard_revenue, name="api_dashboard_revenue"),
    path("dashboard/low-stock", views.api_dashboard_low_stock, name="api_dashboard_low_stock"),
    path("dashboard/recent-orders", views.api_dashboard_recent_orders, name="api_dashboard_recent_orders"),
]
