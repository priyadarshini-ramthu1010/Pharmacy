// SPA Controller - PharmaCare Client App

// --- Application State ---
const state = {
    user: null,
    cart: { items: [], total: 0 },
    categories: [],
    medicines: [],
    activeView: 'home',
    filters: {
        q: '',
        category: '',
        minPrice: '',
        maxPrice: '',
        sortBy: '',
        sortOrder: 'asc'
    }
};

// --- API Helper Function ---
async function apiFetch(url, options = {}) {
    // If body is not FormData, default to JSON
    if (options.body && !(options.body instanceof FormData)) {
        options.headers = {
            'Content-Type': 'application/json',
            ...options.headers
        };
        options.body = JSON.stringify(options.body);
    }
    
    // Credentials for session cookie retention
    options.credentials = 'same-origin';
    
    try {
        const response = await fetch(url, options);
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || 'Something went wrong.');
        }
        return data;
    } catch (err) {
        showToast(err.message, 'error');
        throw err;
    }
}

// --- Toast System ---
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconClass = 'fa-check-circle';
    if (type === 'error') iconClass = 'fa-exclamation-circle';
    if (type === 'warning') iconClass = 'fa-triangle-exclamation';
    
    toast.innerHTML = `
        <i class="fa-solid ${iconClass} toast-icon"></i>
        <span class="toast-msg">${message}</span>
    `;
    
    container.appendChild(toast);
    
    // Auto dismiss
    setTimeout(() => {
        toast.style.animation = 'slideDown 0.3s ease-in reverse';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// --- Modals Management ---
function openModal(modalId) {
    document.getElementById(modalId).classList.remove('hidden');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.add('hidden');
}

// Close modals on clicking backdrop
document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
            closeModal(backdrop.id);
        }
    });
});

// --- Theme Management ---
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const sunIcon = document.getElementById('theme-icon-sun');
const moonIcon = document.getElementById('theme-icon-moon');

// Load saved theme or default to dark
const currentTheme = localStorage.getItem('theme') || 'dark';
document.documentElement.setAttribute('data-theme', currentTheme);
updateThemeIcons(currentTheme);

themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    updateThemeIcons(next);
    showToast(`Switched to ${next} theme!`);
});

function updateThemeIcons(theme) {
    if (theme === 'dark') {
        sunIcon.classList.remove('hidden');
        moonIcon.classList.add('hidden');
    } else {
        sunIcon.classList.add('hidden');
        moonIcon.classList.remove('hidden');
    }
}

// --- Toggle Dropdown Menu ---
function toggleDropdown() {
    document.getElementById('user-dropdown-list').classList.toggle('hidden');
}

// Close user dropdown when clicking outside
window.addEventListener('click', (e) => {
    if (!e.target.closest('.user-menu')) {
        const dropdown = document.getElementById('user-dropdown-list');
        if (dropdown) dropdown.classList.add('hidden');
    }
});

// --- Mobile Navigation ---
function toggleMobileNav() {
    document.getElementById('nav-links').classList.toggle('mobile-active');
}

// Close mobile nav when link clicked
document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
        document.getElementById('nav-links').classList.remove('mobile-active');
    });
});


// --- Routing System ---
async function navigateTo(view) {
    state.activeView = view;
    
    // Update navbar active state
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    const navItem = document.getElementById(`nav-${view}`);
    if (navItem) navItem.classList.add('active');
    
    const viewport = document.getElementById('app-viewport');
    viewport.innerHTML = `<div class="flex-center" style="height: 300px;"><i class="fa-solid fa-spinner fa-spin fa-3x" style="color: var(--color-primary)"></i></div>`;
    
    try {
        switch(view) {
            case 'home':
                await renderHome(viewport);
                break;
            case 'browse':
                await renderBrowse(viewport);
                break;
            case 'cart':
                await renderCart(viewport);
                break;
            case 'checkout':
                await renderCart(viewport);
                break;
            case 'profile':
                await renderProfile(viewport);
                break;
            case 'orders':
                await renderOrders(viewport);
                break;
            // Admin Views
            case 'admin-dashboard':
                await renderAdminDashboard(viewport);
                break;
            case 'admin-medicines':
                await renderAdminMedicines(viewport);
                break;
            case 'admin-categories':
                await renderAdminCategories(viewport);
                break;
            case 'admin-users':
                await renderAdminUsers(viewport);
                break;
            case 'admin-orders':
            case 'nav-admin-orders':
                await renderAdminOrders(viewport);
                break;
            case 'login':
                renderLogin(viewport);
                break;
            case 'register':
                renderRegister(viewport);
                break;
            default:
                viewport.innerHTML = `<h2>Page Not Found</h2>`;
        }
    } catch (err) {
        viewport.innerHTML = `
            <div class="glass-panel flex-center" style="flex-direction: column; padding: 3rem; text-align: center;">
                <i class="fa-solid fa-triangle-exclamation fa-4x" style="color: var(--color-danger); margin-bottom: 1.5rem;"></i>
                <h3>Failed to load page content</h3>
                <p style="color: var(--text-muted); margin: 0.5rem 0 1.5rem;">${err.message}</p>
                <button class="btn btn-primary" onclick="navigateTo('home')">Back to Home</button>
            </div>
        `;
    }
}

// --- Check Login State ---
async function checkAuthStatus() {
    try {
        const user = await apiFetch('/api/profile');
        state.user = user;
        updateUIForLoginState();
        await fetchCartCount();
    } catch (err) {
        // Not logged in
        state.user = null;
        updateUIForLoginState();
    }
}

function updateUIForLoginState() {
    const authButtons = document.getElementById('auth-buttons-container');
    const userMenu = document.getElementById('user-menu-dropdown');
    const adminElements = document.querySelectorAll('.admin-only');
    const adminLinks = document.querySelectorAll('.admin-only-link');

    if (state.user) {
        authButtons.classList.add('hidden');
        userMenu.classList.remove('hidden');
        
        // Update user display name & avatar
        document.getElementById('user-display-name').textContent = state.user.name;
        document.getElementById('user-avatar-initial').textContent = state.user.name.charAt(0).toUpperCase();

        if (state.user.role === 'admin') {
            adminElements.forEach(el => el.classList.remove('hidden'));
            adminLinks.forEach(el => el.classList.remove('hidden'));
        } else {
            adminElements.forEach(el => el.classList.add('hidden'));
            adminLinks.forEach(el => el.classList.add('hidden'));
        }
    } else {
        authButtons.classList.remove('hidden');
        userMenu.classList.add('hidden');
        adminElements.forEach(el => el.classList.add('hidden'));
        adminLinks.forEach(el => el.classList.add('hidden'));
        document.getElementById('cart-count').textContent = '0';
    }
}

async function fetchCartCount() {
    if (!state.user) return;
    try {
        const cart = await apiFetch('/api/cart');
        state.cart = cart;
        const count = cart.items.reduce((acc, curr) => acc + curr.quantity, 0);
        document.getElementById('cart-count').textContent = count;
    } catch (err) {
        console.error(err);
    }
}

// --- Auth Submit Handlers ---
async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    
    try {
        const res = await apiFetch('/api/login', {
            method: 'POST',
            body: { email }
        });
        showToast(res.message, 'success');
        state.user = res.user;
        updateUIForLoginState();
        await fetchCartCount();
        
        if (state.user.role === 'admin') {
            navigateTo('admin-dashboard');
        } else {
            navigateTo('home');
        }
    } catch (err) {
        // Toast handled in apiFetch
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const name = document.getElementById('reg-name').value;
    const email = document.getElementById('reg-email').value;
    const phone = document.getElementById('reg-phone').value;
    const address = document.getElementById('reg-address').value;
    const password = document.getElementById('reg-password').value;
    const confirmPassword = document.getElementById('reg-confirm-password').value;
    const role = document.getElementById('reg-role').value;

    if (password !== confirmPassword) {
        showToast("Passwords do not match.", "error");
        return;
    }

    try {
        const res = await apiFetch('/api/register', {
            method: 'POST',
            body: { name, email, phone, address, password, role }
        });
        showToast(res.message, 'success');
        navigateTo('login');
    } catch (err) {
        // Handled
    }
}

async function handleLogout() {
    try {
        await apiFetch('/api/logout', { method: 'POST' });
        showToast("Logged out successfully.");
        state.user = null;
        state.cart = { items: [], total: 0 };
        updateUIForLoginState();
        navigateTo('home');
    } catch (err) {
        // Handled
    }
}


// -------------------------------------------------------------
// View Renderers: Customers
// -------------------------------------------------------------

async function renderHome(viewport) {
    // Fetch products list (limit to 3 featured)
    const medicines = await apiFetch('/api/medicines');
    state.medicines = medicines;
    const featured = medicines.slice(0, 3);
    
    const categories = await apiFetch('/api/categories');
    state.categories = categories;

    // Render Home HTML
    viewport.innerHTML = `
        <section class="hero">
            <div class="hero-text">
                <h1>Genuine Medicines,<br><span class="accent-text">Delivered Instantly</span></h1>
                <p>Welcome to PharmaCare, your premium online pharmacy store. Browse and buy prescription medicines, daily health supplements, vitamins, baby essentials, and skin care products with confidence.</p>
                <div class="hero-cta">
                    <button class="btn btn-primary" onclick="navigateTo('browse')"><i class="fa-solid fa-search"></i> Browse Store</button>
                    <button class="btn btn-outline" onclick="navigateTo('register')">Register Now</button>
                </div>
            </div>
            <div class="hero-image-container">
                <div class="hero-glow"></div>
                <i class="fa-solid fa-hand-holding-medical hero-artwork"></i>
            </div>
        </section>

        <section style="margin-bottom: 4rem;">
            <h2 class="section-title"><i class="fa-solid fa-layer-group"></i> Shop by Categories</h2>
            <div class="categories-container">
                ${categories.map(cat => `
                    <div class="glass-panel category-card" onclick="browseCategory('${cat.categoryName}')">
                        <i class="fa-solid fa-kit-medical"></i>
                        <h4>${cat.categoryName}</h4>
                    </div>
                `).join('')}
            </div>
        </section>

        <section style="margin-bottom: 2rem;">
            <h2 class="section-title"><i class="fa-solid fa-star"></i> Featured Products</h2>
            <div class="products-grid">
                ${featured.map(med => renderProductCard(med)).join('')}
            </div>
        </section>
    `;
}

function renderProductCard(med) {
    let badgeHtml = '';
    let disabledHtml = '';
    if (med.stock <= 0) {
        badgeHtml = `<span class="product-badge badge-out-of-stock">Out of Stock</span>`;
        disabledHtml = 'disabled';
    } else if (med.stock < 10) {
        badgeHtml = `<span class="product-badge badge-low-stock">Low Stock: Only ${med.stock}</span>`;
    }

    const imageStyle = med.image ? `style="background-image: url('${med.image}')"` : '';

    return `
        <div class="glass-panel product-card">
            <div class="product-image" ${imageStyle}>
                ${!med.image ? '<i class="fa-solid fa-prescription-bottle-medical"></i>' : ''}
                ${badgeHtml}
            </div>
            <div class="product-info">
                <span class="product-brand">${med.brand || 'Generic'}</span>
                <h3 class="product-name">${med.medicineName}</h3>
                <p class="product-desc">${med.description || 'No description available.'}</p>
                <div class="product-footer">
                    <span class="product-price">$${parseFloat(med.price).toFixed(2)}</span>
                    <div class="flex-center gap-sm">
                        <button class="btn btn-outline btn-sm" onclick="showMedicineDetails('${med._id}')"><i class="fa-solid fa-circle-info"></i> Info</button>
                        <button class="btn btn-primary btn-sm" ${disabledHtml} onclick="addToCart('${med._id}')"><i class="fa-solid fa-cart-plus"></i> Add</button>
                    </div>
                </div>
            </div>
        </div>
    `;
}

async function renderBrowse(viewport) {
    const categories = await apiFetch('/api/categories');
    state.categories = categories;

    // Load initial medicines with state filters
    const queryParams = new URLSearchParams();
    if (state.filters.q) queryParams.set('q', state.filters.q);
    if (state.filters.category) queryParams.set('category', state.filters.category);
    if (state.filters.minPrice) queryParams.set('minPrice', state.filters.minPrice);
    if (state.filters.maxPrice) queryParams.set('maxPrice', state.filters.maxPrice);
    if (state.filters.sortBy) {
        queryParams.set('sortBy', state.filters.sortBy);
        queryParams.set('sortOrder', state.filters.sortOrder);
    }
    
    const medicines = await apiFetch(`/api/medicines?${queryParams.toString()}`);
    state.medicines = medicines;

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Browse Medicines</h2>
        </div>

        <div class="glass-panel filters-bar">
            <div class="search-input-wrapper">
                <i class="fa-solid fa-search"></i>
                <input type="text" id="search-q" placeholder="Search medicines by name..." value="${state.filters.q}" oninput="applyFilters()">
            </div>
            
            <select class="filter-select" id="filter-cat" onchange="applyFilters()">
                <option value="">All Categories</option>
                ${categories.map(cat => `
                    <option value="${cat.categoryName}" ${state.filters.category === cat.categoryName ? 'selected' : ''}>${cat.categoryName}</option>
                `).join('')}
            </select>

            <div style="display: flex; gap: 0.5rem; align-items: center;">
                <input type="number" id="filter-min-price" placeholder="Min Price ($)" style="width: 110px; padding: 0.55rem; background-color: var(--bg-input); border: 1px solid var(--border-color); color: var(--text-main); border-radius: var(--radius-sm);" value="${state.filters.minPrice}" oninput="applyFilters()">
                <span style="color: var(--text-muted)">-</span>
                <input type="number" id="filter-max-price" placeholder="Max Price ($)" style="width: 110px; padding: 0.55rem; background-color: var(--bg-input); border: 1px solid var(--border-color); color: var(--text-main); border-radius: var(--radius-sm);" value="${state.filters.maxPrice}" oninput="applyFilters()">
            </div>

            <select class="filter-select" id="sort-by" onchange="applyFilters()">
                <option value="">Sort By</option>
                <option value="medicineName-asc" ${state.filters.sortBy === 'medicineName' && state.filters.sortOrder === 'asc' ? 'selected' : ''}>Name: A-Z</option>
                <option value="medicineName-desc" ${state.filters.sortBy === 'medicineName' && state.filters.sortOrder === 'desc' ? 'selected' : ''}>Name: Z-A</option>
                <option value="price-asc" ${state.filters.sortBy === 'price' && state.filters.sortOrder === 'asc' ? 'selected' : ''}>Price: Low to High</option>
                <option value="price-desc" ${state.filters.sortBy === 'price' && state.filters.sortOrder === 'desc' ? 'selected' : ''}>Price: High to Low</option>
            </select>
        </div>

        <div class="products-grid" id="browse-products-list">
            ${medicines.length > 0 ? medicines.map(med => renderProductCard(med)).join('') : `
                <div class="glass-panel flex-center" style="grid-column: 1 / -1; flex-direction: column; padding: 4rem; text-align: center; width: 100%;">
                    <i class="fa-solid fa-magnifying-glass fa-3x" style="color: var(--text-muted); margin-bottom: 1rem;"></i>
                    <p style="color: var(--text-muted)">No medicines found matching filters.</p>
                </div>
            `}
        </div>
    `;
}

function browseCategory(catName) {
    state.filters.category = catName;
    state.filters.q = '';
    state.filters.minPrice = '';
    state.filters.maxPrice = '';
    state.filters.sortBy = '';
    navigateTo('browse');
}

function applyFilters() {
    const q = document.getElementById('search-q').value;
    const category = document.getElementById('filter-cat').value;
    const minPrice = document.getElementById('filter-min-price').value;
    const maxPrice = document.getElementById('filter-max-price').value;
    const sortVal = document.getElementById('sort-by').value;
    
    state.filters.q = q;
    state.filters.category = category;
    state.filters.minPrice = minPrice;
    state.filters.maxPrice = maxPrice;
    
    if (sortVal) {
        const parts = sortVal.split('-');
        state.filters.sortBy = parts[0];
        state.filters.sortOrder = parts[1];
    } else {
        state.filters.sortBy = '';
        state.filters.sortOrder = 'asc';
    }
    
    // De-bounce/Execute refresh products list
    clearTimeout(state.filterTimeout);
    state.filterTimeout = setTimeout(async () => {
        const queryParams = new URLSearchParams();
        if (state.filters.q) queryParams.set('q', state.filters.q);
        if (state.filters.category) queryParams.set('category', state.filters.category);
        if (state.filters.minPrice) queryParams.set('minPrice', state.filters.minPrice);
        if (state.filters.maxPrice) queryParams.set('maxPrice', state.filters.maxPrice);
        if (state.filters.sortBy) {
            queryParams.set('sortBy', state.filters.sortBy);
            queryParams.set('sortOrder', state.filters.sortOrder);
        }
        
        try {
            const listContainer = document.getElementById('browse-products-list');
            const medicines = await apiFetch(`/api/medicines?${queryParams.toString()}`);
            state.medicines = medicines;
            
            listContainer.innerHTML = medicines.length > 0 ? medicines.map(med => renderProductCard(med)).join('') : `
                <div class="glass-panel flex-center" style="grid-column: 1 / -1; flex-direction: column; padding: 4rem; text-align: center; width: 100%;">
                    <i class="fa-solid fa-magnifying-glass fa-3x" style="color: var(--text-muted); margin-bottom: 1rem;"></i>
                    <p style="color: var(--text-muted)">No medicines found matching filters.</p>
                </div>
            `;
        } catch (err) {
            // Toast done
        }
    }, 250);
}

async function showMedicineDetails(id) {
    try {
        const med = await apiFetch(`/api/medicines/${id}`);
        const modalTitle = document.getElementById('modal-med-title');
        const modalBody = document.getElementById('modal-med-body');
        
        modalTitle.textContent = med.medicineName;
        
        const imageStyle = med.image ? `style="background-image: url('${med.image}')"` : '';
        
        modalBody.innerHTML = `
            <div class="med-details-layout">
                <div class="med-details-img" ${imageStyle}>
                    ${!med.image ? '<i class="fa-solid fa-prescription-bottle-medical"></i>' : ''}
                </div>
                <div class="med-meta">
                    <p><strong>Brand:</strong> ${med.brand || 'Generic'}</p>
                    <p><strong>Category:</strong> ${med.category}</p>
                    <p><strong>Manufacturer:</strong> ${med.manufacturer || 'Unknown'}</p>
                    <p><strong>Expiry Date:</strong> ${med.expiryDate || 'N/A'}</p>
                    <p><strong>Price:</strong> <span class="product-price">$${parseFloat(med.price).toFixed(2)}</span></p>
                    <p><strong>Stock Level:</strong> ${med.stock > 0 ? `${med.stock} units available` : '<span style="color: var(--color-danger)">Out of Stock</span>'}</p>
                    <div style="margin-top: 1rem;">
                        <p style="margin-bottom: 0.5rem; font-weight: 600;">Description:</p>
                        <p style="color: var(--text-muted); line-height: 1.6;">${med.description || 'No description available for this medicine.'}</p>
                    </div>
                </div>
            </div>
        `;
        openModal('med-details-modal');
    } catch (err) {
        // Handled
    }
}

async function addToCart(medId) {
    if (!state.user) {
        showToast("Please login to add medicines to cart.", "warning");
        navigateTo('login');
        return;
    }
    
    try {
        await apiFetch('/api/cart/add', {
            method: 'POST',
            body: { medicineId: medId, quantity: 1 }
        });
        showToast("Medicine added to cart!");
        await fetchCartCount();
    } catch (err) {
        // Error toast handled
    }
}

async function renderCart(viewport) {
    if (!state.user) {
        viewport.innerHTML = `
            <div class="glass-panel flex-center" style="flex-direction: column; padding: 4rem; text-align: center;">
                <i class="fa-solid fa-lock fa-3x" style="color: var(--text-muted); margin-bottom: 1rem;"></i>
                <h2>Please Login to View Cart</h2>
                <button class="btn btn-primary" style="margin-top: 1.5rem;" onclick="navigateTo('login')">Go to Login</button>
            </div>
        `;
        return;
    }

    const cart = await apiFetch('/api/cart');
    state.cart = cart;

    if (!cart.items || cart.items.length === 0) {
        viewport.innerHTML = `
            <div class="page-header">
                <h2>Shopping Cart</h2>
            </div>
            <div class="glass-panel flex-center" style="flex-direction: column; padding: 4rem; text-align: center;">
                <i class="fa-solid fa-cart-shopping fa-4x" style="color: var(--text-muted); margin-bottom: 1.5rem;"></i>
                <h2>Your shopping cart is empty</h2>
                <p style="color: var(--text-muted); margin-top: 0.5rem;">Add some medicines from the catalog to checkout.</p>
                <button class="btn btn-primary" style="margin-top: 1.5rem;" onclick="navigateTo('browse')">Browse catalog</button>
            </div>
        `;
        return;
    }

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Shopping Cart & Checkout</h2>
            <button class="btn btn-outline btn-sm" onclick="clearCart()"><i class="fa-solid fa-trash-can"></i> Clear Cart</button>
        </div>

        <div class="cart-layout">
            <div style="display: flex; flex-direction: column; gap: 1.5rem;">
                <div class="cart-items-list">
                    ${cart.items.map(item => `
                        <div class="glass-panel cart-item">
                            <div class="cart-item-img">
                                <i class="fa-solid fa-prescription-bottle-medical"></i>
                            </div>
                            <div>
                                <h4 style="font-weight: 700;">${item.medicineName}</h4>
                                <small style="color: var(--text-muted)">${item.brand || 'Generic'}</small>
                            </div>
                            <div>
                                <span style="font-weight: 600;">$${parseFloat(item.price).toFixed(2)}</span>
                            </div>
                            <div class="qty-control">
                                <button class="qty-btn" onclick="updateCartItemQty('${item.medicineId}', ${item.quantity - 1})">-</button>
                                <span class="qty-val">${item.quantity}</span>
                                <button class="qty-btn" onclick="updateCartItemQty('${item.medicineId}', ${item.quantity + 1})">+</button>
                            </div>
                            <button class="btn btn-outline btn-sm" style="border-color: transparent; color: var(--color-danger)" onclick="removeCartItem('${item.medicineId}')">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </div>
                    `).join('')}
                </div>

                <div class="glass-panel" style="padding: 2rem;">
                    <h3 style="margin-bottom: 1.5rem;"><i class="fa-solid fa-truck-fast" style="color: var(--color-primary)"></i> Shipping & Billing Address</h3>
                    <div class="form-group">
                        <label>Delivery Address *</label>
                        <textarea id="checkout-address" rows="3" required placeholder="Enter complete address">${state.user.address || ''}</textarea>
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label>Phone Number *</label>
                            <input type="text" id="checkout-phone" value="${state.user.phone || ''}" required placeholder="Phone number">
                        </div>
                        <div class="form-group">
                            <label>Payment Method</label>
                            <select id="checkout-payment-method">
                                <option value="Cash on Delivery">Cash on Delivery (COD)</option>
                                <option value="Online Payment" disabled>Card/UPI (Temporarily Offline)</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>
            
            <div class="glass-panel summary-card" style="position: sticky; top: 90px;">
                <h3 style="margin-bottom: 1.5rem;">Order Summary</h3>
                <div class="summary-row">
                    <span>Subtotal</span>
                    <span>$${parseFloat(cart.total).toFixed(2)}</span>
                </div>
                <div class="summary-row">
                    <span>Shipping</span>
                    <span style="color: var(--color-primary); font-weight: 600;">FREE</span>
                </div>
                <div class="summary-row total">
                    <span>Total Bill</span>
                    <span>$${parseFloat(cart.total).toFixed(2)}</span>
                </div>
                <button class="btn btn-primary" style="width: 100%; margin-top: 1.5rem;" onclick="placeOrder()">
                    Confirm & Place Order <i class="fa-solid fa-circle-check"></i>
                </button>
            </div>
        </div>
    `;
}

async function updateCartItemQty(medId, newQty) {
    try {
        await apiFetch('/api/cart/update', {
            method: 'PUT',
            body: { medicineId: medId, quantity: newQty }
        });
        await fetchCartCount();
        await renderCart(document.getElementById('app-viewport'));
    } catch (err) {
        // error handled
    }
}

async function removeCartItem(medId) {
    try {
        await apiFetch(`/api/cart/remove/${medId}`, { method: 'DELETE' });
        showToast("Item removed from cart.");
        await fetchCartCount();
        await renderCart(document.getElementById('app-viewport'));
    } catch (err) {
        // error
    }
}

async function clearCart() {
    if (!confirm("Are you sure you want to clear your cart?")) return;
    try {
        await apiFetch('/api/cart/clear', { method: 'DELETE' });
        showToast("Cart cleared.");
        await fetchCartCount();
        await renderCart(document.getElementById('app-viewport'));
    } catch (err) {
        // error
    }
}

async function renderCheckout(viewport) {
    if (!state.user) {
        navigateTo('login');
        return;
    }
    
    const cart = await apiFetch('/api/cart');
    state.cart = cart;
    
    if (cart.items.length === 0) {
        navigateTo('cart');
        return;
    }

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Checkout Details</h2>
        </div>

        <div class="cart-layout">
            <div class="glass-panel" style="padding: 2rem;">
                <h3 style="margin-bottom: 1.5rem;"><i class="fa-solid fa-truck-fast" style="color: var(--color-primary)"></i> Shipping & Billing Address</h3>
                
                <div class="form-group">
                    <label>Recipient Name</label>
                    <input type="text" value="${state.user.name}" readonly>
                </div>
                
                <div class="form-group">
                    <label>Delivery Address *</label>
                    <textarea id="checkout-address" rows="3" required placeholder="Enter complete address">${state.user.address || ''}</textarea>
                </div>

                <div class="form-row">
                    <div class="form-group">
                        <label>Phone Number *</label>
                        <input type="text" id="checkout-phone" value="${state.user.phone || ''}" required placeholder="Phone number">
                    </div>
                    <div class="form-group">
                        <label>Payment Method</label>
                        <select id="checkout-payment-method">
                            <option value="Cash on Delivery">Cash on Delivery (COD)</option>
                            <option value="Online Payment" disabled>Card/UPI (Temporarily Offline)</option>
                        </select>
                    </div>
                </div>
                
                <p style="font-size: 0.8rem; color: var(--text-muted); margin-top: 1rem;"><i class="fa-solid fa-info-circle"></i> Place order to deduct medicine stock and register request.</p>
            </div>
            
            <div class="glass-panel summary-card">
                <h3 style="margin-bottom: 1.5rem;">Cart Items</h3>
                <div style="max-height: 200px; overflow-y: auto; margin-bottom: 1.5rem;">
                    ${cart.items.map(item => `
                        <div class="summary-row" style="font-size: 0.9rem; margin-bottom: 0.8rem;">
                            <span style="max-width: 70%;">${item.medicineName} (x${item.quantity})</span>
                            <span>$${parseFloat(item.price * item.quantity).toFixed(2)}</span>
                        </div>
                    `).join('')}
                </div>
                <div class="summary-row total" style="border-top: 1px solid var(--border-color); padding-top: 1rem;">
                    <span>Total Amount</span>
                    <span>$${parseFloat(cart.total).toFixed(2)}</span>
                </div>
                <button class="btn btn-primary" style="width: 100%; margin-top: 1.5rem;" onclick="placeOrder()">
                    Confirm & Place Order <i class="fa-solid fa-circle-check"></i>
                </button>
            </div>
        </div>
    `;
}

async function placeOrder() {
    const address = document.getElementById('checkout-address').value.trim();
    const phone = document.getElementById('checkout-phone').value.trim();
    const paymentMethod = document.getElementById('checkout-payment-method').value;

    if (!address || !phone) {
        showToast("Please provide delivery address and contact phone number.", "error");
        return;
    }

    try {
        // Save details to profile first if they were updated/missing
        if (state.user.address !== address || state.user.phone !== phone) {
            await apiFetch('/api/profile', {
                method: 'PUT',
                body: { address, phone }
            });
            state.user.address = address;
            state.user.phone = phone;
            updateUIForLoginState();
        }

        // Place Order
        const order = await apiFetch('/api/orders', {
            method: 'POST',
            body: { paymentMethod }
        });
        showToast("Order placed successfully!");
        await fetchCartCount();
        navigateTo('orders');
    } catch (err) {
        // handled
    }
}

async function renderOrders(viewport) {
    if (!state.user) {
        navigateTo('login');
        return;
    }

    const orders = await apiFetch('/api/orders');
    
    viewport.innerHTML = `
        <div class="page-header">
            <h2>Order History</h2>
        </div>
        
        ${orders.length === 0 ? `
            <div class="glass-panel flex-center" style="flex-direction: column; padding: 4rem; text-align: center;">
                <i class="fa-solid fa-receipt fa-4x" style="color: var(--text-muted); margin-bottom: 1.5rem;"></i>
                <h2>You haven't placed any orders yet</h2>
                <button class="btn btn-primary" style="margin-top: 1.5rem;" onclick="navigateTo('browse')">Shop Medicines</button>
            </div>
        ` : `
            <div style="display: flex; flex-direction: column; gap: 1.5rem;">
                ${orders.map(order => `
                    <div class="glass-panel" style="padding: 1.5rem;">
                        <div class="flex-center" style="justify-content: space-between; flex-wrap: wrap; gap: 1rem; border-bottom: 1px solid var(--border-color); padding-bottom: 1rem; margin-bottom: 1rem;">
                            <div>
                                <span style="color: var(--text-muted); font-size: 0.85rem;">Order ID:</span>
                                <span style="font-weight: 700; font-family: monospace;">${order._id}</span>
                                <div style="color: var(--text-muted); font-size: 0.8rem; margin-top: 0.2rem;">Ordered on: ${new Date(order.createdAt).toLocaleString()}</div>
                            </div>
                            <div class="flex-center gap-sm">
                                <span class="status-badge status-${order.status.toLowerCase()}">${order.status}</span>
                                <span style="font-size: 1.25rem; font-weight: 800; margin-left: 1rem;">$${parseFloat(order.totalAmount).toFixed(2)}</span>
                            </div>
                        </div>
                        
                        <div style="margin-bottom: 1rem;">
                            <h4 style="font-weight: 700; margin-bottom: 0.5rem;">Items</h4>
                            <div style="display: grid; gap: 0.5rem;">
                                ${order.items.map(item => `
                                    <div style="display: flex; justify-content: space-between; font-size: 0.9rem; color: var(--text-muted)">
                                        <span>${item.medicineName} x ${item.quantity}</span>
                                        <span>$${parseFloat(item.price * item.quantity).toFixed(2)}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </div>

                        <div class="flex-center" style="justify-content: space-between; flex-wrap: wrap; gap: 1rem; font-size: 0.85rem; border-top: 1px solid var(--border-color); padding-top: 1rem;">
                            <div style="color: var(--text-muted)">
                                <strong>Delivery Address:</strong> ${order.userAddress} | <strong>Phone:</strong> ${order.userPhone}
                            </div>
                            <div>
                                ${order.status === 'Pending' ? `
                                    <button class="btn btn-danger btn-sm" onclick="cancelOrder('${order._id}')"><i class="fa-solid fa-rectangle-xmark"></i> Cancel Order</button>
                                ` : ''}
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `}
    `;
}

async function cancelOrder(orderId) {
    if (!confirm("Are you sure you want to cancel this order?")) return;
    try {
        await apiFetch(`/api/orders/${orderId}`, { method: 'DELETE' });
        showToast("Order cancelled successfully.");
        await navigateTo('orders');
    } catch (err) {
        // error
    }
}

async function renderProfile(viewport) {
    if (!state.user) {
        navigateTo('login');
        return;
    }

    viewport.innerHTML = `
        <div class="page-header">
            <h2>User Profile</h2>
        </div>

        <div class="profile-layout">
            <div class="glass-panel profile-sidebar">
                <div class="profile-avatar">${state.user.name.charAt(0).toUpperCase()}</div>
                <h3 class="profile-name">${state.user.name}</h3>
                <span class="profile-role">${state.user.role}</span>
                <p style="color: var(--text-muted); font-size: 0.85rem; margin-top: 1rem;">Member since: ${new Date(state.user.createdAt).toLocaleDateString()}</p>
            </div>
            
            <div class="glass-panel" style="padding: 2.5rem;">
                <h3 style="margin-bottom: 2rem;">Update Account Details</h3>
                <form id="profile-edit-form" onsubmit="handleProfileUpdate(event)">
                    <div class="form-row">
                        <div class="form-group">
                            <label for="prof-name">Full Name *</label>
                            <input type="text" id="prof-name" value="${state.user.name}" required>
                        </div>
                        <div class="form-group">
                            <label for="prof-email">Email Address</label>
                            <input type="email" id="prof-email" value="${state.user.email}" readonly style="cursor: not-allowed; opacity: 0.7;">
                        </div>
                    </div>

                    <div class="form-row">
                        <div class="form-group">
                            <label for="prof-phone">Phone Number</label>
                            <input type="text" id="prof-phone" value="${state.user.phone || ''}">
                        </div>
                        <div class="form-group">
                            <label for="prof-password">New Password (leave empty to keep current)</label>
                            <input type="password" id="prof-password" placeholder="New Password">
                        </div>
                    </div>

                    <div class="form-group">
                        <label for="prof-address">Delivery Address</label>
                        <textarea id="prof-address" rows="3">${state.user.address || ''}</textarea>
                    </div>

                    <div style="margin-top: 2rem;" class="text-right">
                        <button type="submit" class="btn btn-primary"><i class="fa-solid fa-floppy-disk"></i> Save Profile Details</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

async function handleProfileUpdate(e) {
    e.preventDefault();
    const name = document.getElementById('prof-name').value.trim();
    const phone = document.getElementById('prof-phone').value.trim();
    const password = document.getElementById('prof-password').value;
    const address = document.getElementById('prof-address').value.trim();

    try {
        const res = await apiFetch('/api/profile', {
            method: 'PUT',
            body: { name, phone, password, address }
        });
        showToast(res.message);
        state.user = res.user;
        updateUIForLoginState();
        navigateTo('profile');
    } catch (err) {
        // error
    }
}


// -------------------------------------------------------------
// View Renderers: Admin Dashboard & Panels
// -------------------------------------------------------------

async function renderAdminDashboard(viewport) {
    // Fetch dashboard stats
    const summary = await apiFetch('/api/dashboard');
    const recentOrders = await apiFetch('/api/dashboard/recent-orders');

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Admin Management Dashboard</h2>
        </div>

        <div class="dashboard-grid">
            <div class="glass-panel stat-card">
                <div class="stat-icon"><i class="fa-solid fa-pills"></i></div>
                <div class="stat-info">
                    <h2>${summary.totalMedicines}</h2>
                    <p>Total Medicines</p>
                </div>
            </div>
            
            <div class="glass-panel stat-card">
                <div class="stat-icon"><i class="fa-solid fa-tags"></i></div>
                <div class="stat-info">
                    <h2>${summary.totalCategories}</h2>
                    <p>Categories</p>
                </div>
            </div>

            <div class="glass-panel stat-card">
                <div class="stat-icon"><i class="fa-solid fa-receipt"></i></div>
                <div class="stat-info">
                    <h2>${summary.totalOrders}</h2>
                    <p>Total Orders</p>
                </div>
            </div>

            <div class="glass-panel stat-card">
                <div class="stat-icon"><i class="fa-solid fa-users"></i></div>
                <div class="stat-info">
                    <h2>${summary.totalUsers}</h2>
                    <p>Registered Users</p>
                </div>
            </div>

            <div class="glass-panel stat-card">
                <div class="stat-icon danger"><i class="fa-solid fa-triangle-exclamation"></i></div>
                <div class="stat-info">
                    <h2>${summary.lowStockCount}</h2>
                    <p>Low Stock Items</p>
                </div>
            </div>

            <div class="glass-panel stat-card">
                <div class="stat-icon success"><i class="fa-solid fa-hand-holding-dollar"></i></div>
                <div class="stat-info">
                    <h2>$${parseFloat(summary.revenue).toFixed(2)}</h2>
                    <p>Revenue Summary</p>
                </div>
            </div>
        </div>

        <div class="dash-layouts-split">
            <div class="glass-panel" style="padding: 1.5rem;">
                <h3 style="margin-bottom: 1.5rem;"><i class="fa-solid fa-clock-rotate-left"></i> Recent Orders</h3>
                
                <div class="admin-table-wrapper">
                    <table class="admin-table">
                        <thead>
                            <tr>
                                <th>Order ID</th>
                                <th>Customer</th>
                                <th>Total</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${recentOrders.map(ord => `
                                <tr>
                                    <td style="font-family: monospace; font-size: 0.8rem;">${ord._id}</td>
                                    <td>${ord.userName}</td>
                                    <td>$${parseFloat(ord.totalAmount).toFixed(2)}</td>
                                    <td><span class="status-badge status-${ord.status.toLowerCase()}">${ord.status}</span></td>
                                    <td>
                                        <button class="btn btn-outline btn-sm" onclick="navigateTo('admin-orders')">Manage</button>
                                    </td>
                                </tr>
                            `).join('')}
                            ${recentOrders.length === 0 ? '<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No orders placed yet.</td></tr>' : ''}
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="glass-panel" style="padding: 1.5rem;">
                <h3 style="margin-bottom: 1.5rem;"><i class="fa-solid fa-arrow-trend-up"></i> Sales & Inventory Analysis</h3>
                <div style="display: flex; flex-direction: column; gap: 1rem;">
                    <div style="display: flex; justify-content: space-between; border-bottom: 1px solid var(--border-color); padding-bottom: 0.8rem;">
                        <span>Low Stock Medicines Warning:</span>
                        <span class="accent-text" style="font-weight: 800; cursor: pointer;" onclick="navigateTo('admin-medicines'); filterMedsLowStock();">
                            ${summary.lowStockCount} items <i class="fa-solid fa-arrow-right"></i>
                        </span>
                    </div>
                    <div style="display: flex; justify-content: space-between; border-bottom: 1px solid var(--border-color); padding-bottom: 0.8rem;">
                        <span>Total Registered Users:</span>
                        <span style="font-weight: 700;">${summary.totalUsers} users</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; border-bottom: 1px solid var(--border-color); padding-bottom: 0.8rem;">
                        <span>Orders Count:</span>
                        <span style="font-weight: 700;">${summary.totalOrders} total</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span>Earnings from Completed:</span>
                        <span style="color: var(--color-success); font-weight: 800;">$${parseFloat(summary.revenue).toFixed(2)}</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}

async function renderAdminMedicines(viewport) {
    const categories = await apiFetch('/api/categories');
    state.categories = categories;
    
    const medicines = await apiFetch('/api/medicines');
    state.medicines = medicines;

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Medicine Catalog Management</h2>
            <button class="btn btn-primary btn-sm" onclick="openMedicineForm()"><i class="fa-solid fa-plus"></i> Add New Medicine</button>
        </div>

        <div class="glass-panel" style="padding: 1.5rem;">
            <div class="admin-table-wrapper">
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>Image</th>
                            <th>Medicine Name</th>
                            <th>Brand</th>
                            <th>Category</th>
                            <th>Price</th>
                            <th>Stock</th>
                            <th>Expiry</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody id="admin-med-list-body">
                        ${medicines.map(med => renderAdminMedicineRow(med)).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;

    // Populate category dropdown in modal
    const catSelect = document.getElementById('med-form-category');
    catSelect.innerHTML = `<option value="">Select Category</option>` + 
        categories.map(cat => `<option value="${cat.categoryName}">${cat.categoryName}</option>`).join('');
}

function renderAdminMedicineRow(med) {
    const isLowStock = med.stock < 10;
    const stockClass = isLowStock ? 'style="color: var(--color-danger); font-weight: 800;"' : '';
    const imgHtml = med.image ? `<img src="${med.image}" style="width: 40px; height: 40px; object-fit: cover; border-radius: var(--radius-sm);">` : '<i class="fa-solid fa-prescription-bottle-medical fa-2x" style="color: var(--text-muted)"></i>';

    return `
        <tr id="med-row-${med._id}">
            <td>${imgHtml}</td>
            <td style="font-weight: 700;">${med.medicineName}</td>
            <td>${med.brand || 'N/A'}</td>
            <td><span class="status-badge" style="background-color: var(--bg-card); border: 1px solid var(--border-color);">${med.category}</span></td>
            <td>$${parseFloat(med.price).toFixed(2)}</td>
            <td ${stockClass}>${med.stock} ${isLowStock ? '<i class="fa-solid fa-triangle-exclamation"></i>' : ''}</td>
            <td>${med.expiryDate || 'N/A'}</td>
            <td>
                <div class="flex-center gap-sm" style="justify-content: flex-start;">
                    <button class="btn btn-outline btn-sm" onclick="openMedicineForm('${med._id}')"><i class="fa-solid fa-edit"></i></button>
                    <button class="btn btn-danger btn-sm" onclick="deleteMedicine('${med._id}')"><i class="fa-solid fa-trash"></i></button>
                </div>
            </td>
        </tr>
    `;
}

function openMedicineForm(id = null) {
    const modalTitle = document.getElementById('admin-med-modal-title');
    const form = document.getElementById('admin-med-form');
    
    form.reset();
    document.getElementById('med-form-id').value = '';

    if (id) {
        modalTitle.textContent = "Edit Medicine Details";
        const med = state.medicines.find(m => m._id === id);
        
        document.getElementById('med-form-id').value = med._id;
        document.getElementById('med-form-name').value = med.medicineName;
        document.getElementById('med-form-brand').value = med.brand || '';
        document.getElementById('med-form-category').value = med.category;
        document.getElementById('med-form-price').value = med.price;
        document.getElementById('med-form-stock').value = med.stock;
        document.getElementById('med-form-expiry').value = med.expiryDate || '';
        document.getElementById('med-form-manufacturer').value = med.manufacturer || '';
        document.getElementById('med-form-desc').value = med.description || '';
    } else {
        modalTitle.textContent = "Add New Medicine";
    }
    openModal('admin-med-modal');
}

// Admin Med form submission handler
document.getElementById('admin-med-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('med-form-id').value;
    
    // Use FormData for file upload compatibility
    const formData = new FormData();
    formData.append('medicineName', document.getElementById('med-form-name').value.trim());
    formData.append('brand', document.getElementById('med-form-brand').value.trim());
    formData.append('category', document.getElementById('med-form-category').value);
    formData.append('price', document.getElementById('med-form-price').value);
    formData.append('stock', document.getElementById('med-form-stock').value);
    formData.append('expiryDate', document.getElementById('med-form-expiry').value);
    formData.append('manufacturer', document.getElementById('med-form-manufacturer').value.trim());
    formData.append('description', document.getElementById('med-form-desc').value.trim());
    
    const fileField = document.getElementById('med-form-image');
    if (fileField.files[0]) {
        formData.append('image', fileField.files[0]);
    }

    try {
        let res;
        if (id) {
            // Edit
            res = await apiFetch(`/api/medicines/${id}`, {
                method: 'PUT',
                body: formData
            });
            showToast("Medicine updated successfully.");
        } else {
            // Add
            res = await apiFetch('/api/medicines', {
                method: 'POST',
                body: formData
            });
            showToast("Medicine created successfully.");
        }
        closeModal('admin-med-modal');
        navigateTo('admin-medicines');
    } catch (err) {
        // error handled
    }
});

async function deleteMedicine(id) {
    if (!confirm("Are you sure you want to delete this medicine?")) return;
    try {
        await apiFetch(`/api/medicines/${id}`, { method: 'DELETE' });
        showToast("Medicine deleted successfully.");
        navigateTo('admin-medicines');
    } catch (err) {
        // error
    }
}

async function renderAdminCategories(viewport) {
    const categories = await apiFetch('/api/categories');
    state.categories = categories;

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Category Management</h2>
            <button class="btn btn-primary btn-sm" onclick="openCategoryForm()"><i class="fa-solid fa-plus"></i> Add Category</button>
        </div>

        <div class="glass-panel" style="padding: 1.5rem;">
            <div class="admin-table-wrapper">
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>Category ID</th>
                            <th>Category Name</th>
                            <th>Description</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${categories.map(cat => `
                            <tr>
                                <td style="font-family: monospace; font-size: 0.85rem;">${cat._id}</td>
                                <td style="font-weight: 700;">${cat.categoryName}</td>
                                <td style="color: var(--text-muted);">${cat.description || 'N/A'}</td>
                                <td>
                                    <div class="flex-center gap-sm" style="justify-content: flex-start;">
                                        <button class="btn btn-outline btn-sm" onclick="openCategoryForm('${cat._id}')"><i class="fa-solid fa-edit"></i></button>
                                        <button class="btn btn-danger btn-sm" onclick="deleteCategory('${cat._id}')"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function openCategoryForm(id = null) {
    const modalTitle = document.getElementById('admin-cat-modal-title');
    const form = document.getElementById('admin-cat-form');
    
    form.reset();
    document.getElementById('cat-form-id').value = '';

    if (id) {
        modalTitle.textContent = "Edit Category Details";
        const cat = state.categories.find(c => c._id === id);
        
        document.getElementById('cat-form-id').value = cat._id;
        document.getElementById('cat-form-name').value = cat.categoryName;
        document.getElementById('cat-form-desc').value = cat.description || '';
    } else {
        modalTitle.textContent = "Add Category";
    }
    openModal('admin-cat-modal');
}

document.getElementById('admin-cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('cat-form-id').value;
    const categoryName = document.getElementById('cat-form-name').value.trim();
    const description = document.getElementById('cat-form-desc').value.trim();

    try {
        if (id) {
            await apiFetch(`/api/categories/${id}`, {
                method: 'PUT',
                body: { categoryName, description }
            });
            showToast("Category updated.");
        } else {
            await apiFetch('/api/categories', {
                method: 'POST',
                body: { categoryName, description }
            });
            showToast("Category created.");
        }
        closeModal('admin-cat-modal');
        navigateTo('admin-categories');
    } catch (err) {
        // error
    }
});

async function deleteCategory(id) {
    if (!confirm("Are you sure you want to delete this category?")) return;
    try {
        await apiFetch(`/api/categories/${id}`, { method: 'DELETE' });
        showToast("Category deleted.");
        navigateTo('admin-categories');
    } catch (err) {
        // error
    }
}

async function renderAdminUsers(viewport) {
    const users = await apiFetch('/api/users');
    
    viewport.innerHTML = `
        <div class="page-header">
            <h2>User Account Management</h2>
        </div>

        <div class="glass-panel" style="padding: 1.5rem;">
            <div class="admin-table-wrapper">
                <table class="admin-table">
                    <thead>
                        <tr>
                            <th>User ID</th>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Phone</th>
                            <th>Role</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${users.map(u => `
                            <tr>
                                <td style="font-family: monospace; font-size: 0.85rem;">${u._id}</td>
                                <td style="font-weight: 750;">${u.name}</td>
                                <td>${u.email}</td>
                                <td>${u.phone || 'N/A'}</td>
                                <td><span style="font-weight: 700; text-transform: uppercase; font-size: 0.75rem;">${u.role}</span></td>
                                <td>
                                    <span class="status-badge status-${u.status === 'blocked' ? 'blocked' : 'active'}">
                                        ${u.status === 'blocked' ? 'Blocked' : 'Active'}
                                    </span>
                                </td>
                                <td>
                                    <div class="flex-center gap-sm" style="justify-content: flex-start;">
                                        ${u.role !== 'admin' ? `
                                            ${u.status === 'blocked' ? `
                                                <button class="btn btn-outline btn-sm" style="color: var(--color-primary); border-color: var(--color-primary);" onclick="activateUser('${u._id}')">Activate</button>
                                            ` : `
                                                <button class="btn btn-warning btn-sm" onclick="blockUser('${u._id}')">Block</button>
                                            `}
                                            <button class="btn btn-danger btn-sm" onclick="deleteUser('${u._id}')"><i class="fa-solid fa-trash"></i></button>
                                        ` : '<span style="font-size: 0.8rem; color: var(--text-muted);">Protected Admin</span>'}
                                    </div>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

async function blockUser(id) {
    try {
        await apiFetch(`/api/users/${id}/block`, { method: 'PUT' });
        showToast("User blocked successfully.");
        navigateTo('admin-users');
    } catch (err) {
        // error
    }
}

async function activateUser(id) {
    try {
        await apiFetch(`/api/users/${id}/activate`, { method: 'PUT' });
        showToast("User activated successfully.");
        navigateTo('admin-users');
    } catch (err) {
        // error
    }
}

async function deleteUser(id) {
    if (!confirm("Are you sure you want to delete this user account permanently?")) return;
    try {
        await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
        showToast("User deleted successfully.");
        navigateTo('admin-users');
    } catch (err) {
        // error
    }
}

async function renderAdminOrders(viewport) {
    const orders = await apiFetch('/api/orders');

    viewport.innerHTML = `
        <div class="page-header">
            <h2>Order Administration</h2>
        </div>

        <div style="display: flex; flex-direction: column; gap: 1.5rem;">
            ${orders.map(order => `
                <div class="glass-panel" style="padding: 1.5rem;">
                    <div class="flex-center" style="justify-content: space-between; flex-wrap: wrap; gap: 1rem; border-bottom: 1px solid var(--border-color); padding-bottom: 1rem; margin-bottom: 1rem;">
                        <div>
                            <span style="color: var(--text-muted); font-size: 0.85rem;">Order ID:</span>
                            <span style="font-weight: 700; font-family: monospace;">${order._id}</span>
                            <div style="color: var(--text-muted); font-size: 0.8rem; margin-top: 0.2rem;">Ordered by: <strong>${order.userName}</strong> (${order.userEmail})</div>
                        </div>
                        <div class="flex-center gap-sm">
                            <span class="status-badge status-${order.status.toLowerCase()}">${order.status}</span>
                            <span style="font-size: 1.25rem; font-weight: 800; margin-left: 1rem;">$${parseFloat(order.totalAmount).toFixed(2)}</span>
                        </div>
                    </div>

                    <div style="margin-bottom: 1rem;">
                        <h4 style="font-weight: 700; margin-bottom: 0.5rem;">Ordered Items</h4>
                        <div style="display: grid; gap: 0.5rem;">
                            ${order.items.map(item => `
                                <div style="display: flex; justify-content: space-between; font-size: 0.9rem; color: var(--text-muted)">
                                    <span>${item.medicineName} (x${item.quantity})</span>
                                    <span>$${parseFloat(item.price * item.quantity).toFixed(2)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="flex-center" style="justify-content: space-between; flex-wrap: wrap; gap: 1rem; border-top: 1px solid var(--border-color); padding-top: 1rem; font-size: 0.85rem;">
                        <div style="color: var(--text-muted)">
                            <strong>Shipping:</strong> ${order.userAddress} | <strong>Phone:</strong> ${order.userPhone}
                        </div>
                        <div class="flex-center gap-sm">
                            ${order.status === 'Pending' ? `
                                <button class="btn btn-primary btn-sm" onclick="updateOrderStatus('${order._id}', 'Dispatched')"><i class="fa-solid fa-truck-ramp-box"></i> Dispatch</button>
                                <button class="btn btn-danger btn-sm" onclick="cancelOrderAdmin('${order._id}')"><i class="fa-solid fa-rectangle-xmark"></i> Cancel</button>
                            ` : ''}
                            ${order.status === 'Dispatched' ? `
                                <button class="btn btn-primary btn-sm" style="background-color: var(--color-success); color: var(--text-inverse)" onclick="updateOrderStatus('${order._id}', 'Delivered')"><i class="fa-solid fa-circle-check"></i> Mark Delivered</button>
                            ` : ''}
                        </div>
                    </div>
                </div>
            `).join('')}
            ${orders.length === 0 ? `
                <div class="glass-panel flex-center" style="padding: 4rem; text-align: center; color: var(--text-muted);">
                    <p>No customer orders placed yet.</p>
                </div>
            ` : ''}
        </div>
    `;
}

async function updateOrderStatus(orderId, nextStatus) {
    try {
        await apiFetch(`/api/orders/${orderId}`, {
            method: 'PUT',
            body: { status: nextStatus }
        });
        showToast(`Order status updated to ${nextStatus}.`);
        navigateTo('admin-orders');
    } catch (err) {
        // error
    }
}

async function cancelOrderAdmin(orderId) {
    if (!confirm("Are you sure you want to cancel this order?")) return;
    try {
        await apiFetch(`/api/orders/${orderId}`, { method: 'DELETE' });
        showToast("Order has been cancelled.");
        navigateTo('admin-orders');
    } catch (err) {
        // error
    }
}


// -------------------------------------------------------------
// View Renderers: Authentication Screens
// -------------------------------------------------------------

function renderLogin(viewport) {
    viewport.innerHTML = `
        <div class="glass-panel auth-container">
            <h2 class="auth-title">Login</h2>
            <p class="auth-subtitle">Access your medicine records and order details instantly by entering your email</p>
            
            <form onsubmit="handleLogin(event)">
                <div class="form-group" style="margin-bottom: 2rem;">
                    <label for="login-email">Email Address</label>
                    <input type="email" id="login-email" required placeholder="e.g. rahul@gmail.com">
                </div>
                <button type="submit" class="btn btn-primary" style="width: 100%;">Sign In</button>
            </form>
            
            <p class="auth-footer-text">Don't have an account? <a href="#" onclick="navigateTo('register')">Register here</a></p>
        </div>
    `;
}

function renderRegister(viewport) {
    viewport.innerHTML = `
        <div class="glass-panel auth-container" style="max-width: 550px; margin: 2rem auto;">
            <h2 class="auth-title">Register Account</h2>
            <p class="auth-subtitle">Create an account to purchase medicines online</p>
            
            <form onsubmit="handleRegister(event)">
                <div class="form-row">
                    <div class="form-group">
                        <label for="reg-name">Full Name *</label>
                        <input type="text" id="reg-name" required placeholder="Full Name">
                    </div>
                    <div class="form-group">
                        <label for="reg-email">Email Address *</label>
                        <input type="email" id="reg-email" required placeholder="Email Address">
                    </div>
                </div>

                <div class="form-row">
                    <div class="form-group">
                        <label for="reg-phone">Phone Number</label>
                        <input type="text" id="reg-phone" placeholder="Phone Number">
                    </div>
                    <div class="form-group">
                        <label for="reg-role">Account Type *</label>
                        <select id="reg-role" required>
                            <option value="customer" selected>Customer</option>
                            <option value="admin">Administrator</option>
                        </select>
                    </div>
                </div>

                <div class="form-row">
                    <div class="form-group">
                        <label for="reg-password">Password *</label>
                        <input type="password" id="reg-password" required placeholder="Password">
                    </div>
                    <div class="form-group">
                        <label for="reg-confirm-password">Confirm Password *</label>
                        <input type="password" id="reg-confirm-password" required placeholder="Confirm Password">
                    </div>
                </div>

                <div class="form-group" style="margin-bottom: 2rem;">
                    <label for="reg-address">Delivery Address</label>
                    <textarea id="reg-address" rows="3" placeholder="Enter complete home delivery address"></textarea>
                </div>

                <button type="submit" class="btn btn-primary" style="width: 100%;">Create Account</button>
            </form>
            
            <p class="auth-footer-text">Already have an account? <a href="#" onclick="navigateTo('login')">Sign In here</a></p>
        </div>
    `;
}


// --- App Bootstrap ---
window.addEventListener('DOMContentLoaded', async () => {
    // Initial Auth State check
    await checkAuthStatus();
    
    // Parse Hash URL Routing fallback
    const hash = window.location.hash.replace('#', '') || 'home';
    navigateTo(hash);
});
