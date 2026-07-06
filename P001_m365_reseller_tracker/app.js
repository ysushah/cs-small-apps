// State Management
let database = {
    orders: []
};

// Default Sample Data (Starts Empty)
const defaultData = {
    orders: []
};

// Formulas & Computed Properties for an Order
function calculateOrderDetails(order) {
    let totalSaleBase = 0;
    let totalGst = 0;
    let totalVendorBase = 0;
    let totalVendorGst = 0;
    let grossProfit = 0;
    let partnerMargin = 0;
    let tdsAmount = 0;

    order.lineItems.forEach(item => {
        const itemSaleBase = item.quantity * item.customerSellPrice;
        const custGstPct = item.customerGstPercent !== undefined ? item.customerGstPercent : 18;
        const itemGst = itemSaleBase * (custGstPct / 100);
        
        const vendorBase = item.vendorPrice || 0;
        const partnerMarg = item.partnerMargin !== undefined ? item.partnerMargin : 0;
        const ourBuyPrice = vendorBase + partnerMarg; // Calculated buy price
        
        const itemVendorBase = item.quantity * vendorBase;
        const vendGstPct = item.vendorGstPercent !== undefined ? item.vendorGstPercent : 18;
        const itemVendorGst = itemVendorBase * (vendGstPct / 100);
        
        const itemOurProfit = (item.customerSellPrice - ourBuyPrice) * item.quantity;
        const itemPartnerProfit = partnerMarg * item.quantity;

        const tdsPct = item.tdsPercent !== undefined ? item.tdsPercent : 10;
        const itemTds = itemSaleBase * (tdsPct / 100);

        totalSaleBase += itemSaleBase;
        totalGst += itemGst;
        totalVendorBase += itemVendorBase;
        totalVendorGst += itemVendorGst;
        grossProfit += itemOurProfit;
        partnerMargin += itemPartnerProfit;
        tdsAmount += itemTds;
    });

    const totalInvoiceValue = totalSaleBase + totalGst;
    const vendorTotalCost = totalVendorBase + totalVendorGst;
    const gstHold = totalVendorGst;

    // GST setoff is considered our profit, so total claim value is Gross Profit + GST Hold
    const totalExpectedProfit = grossProfit + gstHold;

    // Reconciliation values from settlement
    const initialReceived = order.settlement?.initialReceived || 0;
    const gstReceived = order.settlement?.gstReceived || 0;
    const tdsReceived = order.settlement?.tdsReceived || 0;

    const isGstPaid = order.gstLedger?.status === 'Received';
    // Partner Payouts: Partner Due = Gross Profit + gstHold - tdsAmount
    // Note: Partner does not pay TDS, TDS is recovered from government.
    const partnerDue = grossProfit + gstHold - tdsAmount;
    
    // Calculate the actual GST hold amount that was deducted from the initial payout on Day-1
    const gstHoldDeducted = Math.max(0, (grossProfit - tdsAmount) - initialReceived);
    
    // When GST return is received, the GST Hold is automatically paid/released by the partner.
    const partnerPaid = initialReceived + gstReceived + (isGstPaid ? gstHoldDeducted : 0);
    const partnerPending = partnerDue - partnerPaid;

    const tdsPending = tdsAmount - tdsReceived;
    const totalReceived = initialReceived + gstReceived + tdsReceived + (isGstPaid ? gstHoldDeducted : 0);
    const remainingPending = partnerPending + tdsPending;

    // Realized Profit = Gross Profit - TDS
    const immediateRealizedProfit = grossProfit - tdsAmount;
    const futureRecoverableProfit = Math.max(0, totalExpectedProfit - totalReceived);

    return {
        totalSaleBase,
        totalGst,
        totalInvoiceValue,
        totalVendorBase,
        totalVendorGst,
        vendorTotalCost,
        grossProfit,
        partnerMargin,
        tdsAmount,
        gstHold,
        immediateRealizedProfit,
        futureRecoverableProfit,
        totalReceived,
        totalExpectedProfit,
        partnerDue,
        partnerPaid,
        partnerPending,
        tdsPending,
        remainingPending
    };
}

// Currency Formatter (Indian Rupees)
const formatCurrency = (val) => {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2
    }).format(val || 0);
};

// Authentication Control (Temporary Password Lock via PHP API)
async function checkAuthStatus() {
    const screen = document.getElementById('password-screen');
    try {
        const res = await fetch('api.php?action=check_auth');
        const data = await res.json();
        
        if (data.authenticated === true) {
            sessionStorage.setItem('m365_reseller_authenticated', 'true');
            if (screen) {
                screen.style.display = 'none';
            }
            await loadDatabase();
            renderAll();
        } else {
            sessionStorage.removeItem('m365_reseller_authenticated');
            if (screen) {
                screen.style.display = 'flex';
                // Set up form submission listener
                const form = document.getElementById('password-form');
                if (form) {
                    form.addEventListener('submit', handlePasswordSubmit);
                }
            }
        }
    } catch (e) {
        console.error("Auth check error:", e);
        if (screen) {
            screen.style.display = 'flex';
        }
    }
}

async function handlePasswordSubmit(e) {
    e.preventDefault();
    const input = document.getElementById('app-password-input').value;
    const errorEl = document.getElementById('password-error');
    const submitBtn = e.target.querySelector('button[type="submit"]');
    
    if (submitBtn) submitBtn.disabled = true;
    
    try {
        const res = await fetch('api.php?action=login', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ password: input })
        });
        
        const data = await res.json();
        
        if (res.ok && data.success) {
            sessionStorage.setItem('m365_reseller_authenticated', 'true');
            const screen = document.getElementById('password-screen');
            if (screen) {
                screen.classList.add('fade-out');
                setTimeout(async () => {
                    screen.style.display = 'none';
                    await loadDatabase();
                    renderAll();
                }, 400);
            }
        } else {
            if (errorEl) {
                errorEl.innerText = data.error || "Invalid password. Please try again.";
            }
            document.getElementById('app-password-input').value = '';
            document.getElementById('app-password-input').focus();
        }
    } catch (err) {
        console.error("Login request failed:", err);
        if (errorEl) {
            errorEl.innerText = "Server connection error. Please try again.";
        }
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

// Initialize Application
window.addEventListener('DOMContentLoaded', () => {
    setupNavigation();
    setupEventListeners();
    checkAuthStatus();
});

// Load Database from Server
async function loadDatabase() {
    try {
        const res = await fetch('api.php?action=load');
        if (res.ok) {
            database = await res.json();
        } else {
            throw new Error("Failed to retrieve data from cloud database.");
        }
    } catch (e) {
        console.error("Load database error:", e);
        database = JSON.parse(JSON.stringify(defaultData));
    }
}

async function saveDatabase() {
    try {
        const res = await fetch('api.php?action=save', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(database)
        });
        if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || 'Server rejected save action');
        }
    } catch (e) {
        console.error("Save database error:", e);
        alert("Error saving data to cloud server: " + e.message);
    }
}

// Reset to Default Mock Data
function resetDatabaseToDefault() {
    if (confirm("Are you sure you want to reset the database to default sample data? This will overwrite your changes.")) {
        database = JSON.parse(JSON.stringify(defaultData));
        saveDatabase();
        renderAll();
    }
}

async function logout() {
    try {
        await fetch('api.php?action=logout', { method: 'POST' });
    } catch (e) {
        console.error("API logout call failed:", e);
    } finally {
        sessionStorage.removeItem('m365_reseller_authenticated');
        window.location.reload();
    }
}

// Navigation Logic
function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const tabPanels = document.querySelectorAll('.tab-panel');

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const targetTab = item.getAttribute('data-tab');

            navItems.forEach(n => n.classList.remove('active'));
            tabPanels.forEach(p => p.classList.remove('active'));

            item.classList.add('active');
            const targetPanel = document.getElementById(`${targetTab}-panel`);
            if (targetPanel) {
                targetPanel.classList.add('active');
            }
            
            // Close mobile sidebar if open
            closeSidebar();
        });
    });
}

// Sidebar Drawer Control Functions
function openSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar) sidebar.classList.add('active');
    if (overlay) overlay.classList.add('active');
}

function closeSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar) sidebar.classList.remove('active');
    if (overlay) overlay.classList.remove('active');
}

// Event Listeners
function setupEventListeners() {
    // Modal controls
    document.getElementById('btn-add-order').addEventListener('click', () => openOrderModal());
    document.getElementById('modal-close-btn').addEventListener('click', closeOrderModal);
    document.getElementById('btn-cancel-order').addEventListener('click', closeOrderModal);
    document.getElementById('order-form').addEventListener('submit', saveOrder);
    document.getElementById('btn-add-line-item').addEventListener('click', () => addLineItemRow());

    // Database Actions
    document.getElementById('btn-export-json').addEventListener('click', exportDatabase);
    document.getElementById('btn-import-json').addEventListener('click', () => document.getElementById('import-file-input').click());
    document.getElementById('import-file-input').addEventListener('change', importDatabase);
    document.getElementById('btn-reset-db').addEventListener('click', resetDatabaseToDefault);

    // Search and Filter Listeners
    document.getElementById('order-search').addEventListener('input', renderOrderBook);
    document.getElementById('order-filter-status').addEventListener('change', renderOrderBook);

    // Mobile Navigation Drawer Event Listeners
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    if (mobileMenuBtn) {
        mobileMenuBtn.addEventListener('click', openSidebar);
    }
    
    const mobileCloseBtn = document.getElementById('mobile-close-sidebar');
    if (mobileCloseBtn) {
        mobileCloseBtn.addEventListener('click', closeSidebar);
    }
    
    const sidebarOverlay = document.getElementById('sidebar-overlay');
    if (sidebarOverlay) {
        sidebarOverlay.addEventListener('click', closeSidebar);
    }

    // Logout Button Event Listener
    const logoutBtn = document.getElementById('nav-logout');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (confirm("Are you sure you want to log out of the Reseller Dashboard?")) {
                logout();
            }
        });
    }
}

// Dynamic Line Items Row Builder for Modal
function addLineItemRow(data = {}) {
    const container = document.getElementById('modal-line-items-container');
    const rowIndex = container.children.length;

    const row = document.createElement('div');
    row.className = 'line-item-row';
    row.dataset.index = rowIndex;

    const customerGst = data.customerGstPercent !== undefined ? data.customerGstPercent : 18;
    const vendorPrice = data.vendorPrice !== undefined ? data.vendorPrice : 0;
    const partnerMargin = data.partnerMargin !== undefined ? data.partnerMargin : 0;
    const computedBuyPrice = vendorPrice + partnerMargin;
    const tdsPercent = data.tdsPercent !== undefined ? data.tdsPercent : 10;
    const vendorGst = data.vendorGstPercent !== undefined ? data.vendorGstPercent : 18;

    row.innerHTML = `
        <div class="form-group">
            <label>Product Name</label>
            <input type="text" class="item-name" value="${data.productName || ''}" placeholder="e.g., M365 License" required>
        </div>
        <div class="form-group half-width">
            <label>Quantity</label>
            <input type="number" class="item-qty" value="${data.quantity || 1}" min="1" required>
        </div>
        <div class="form-group half-width">
            <label>Customer Sell (Base)</label>
            <input type="number" class="item-sell" value="${data.customerSellPrice || 0}" min="0" step="any" required>
        </div>
        <div class="form-group half-width">
            <label>Customer GST %</label>
            <input type="number" class="item-cust-gst-pct" value="${customerGst}" min="0" max="100" required>
        </div>
        <div class="form-group half-width">
            <label>Price for MS365 Partner (Vendor Price)</label>
            <input type="number" class="item-vendor" value="${vendorPrice}" min="0" step="any" oninput="calculateRowBuyPrice(this)" required>
        </div>
        <div class="form-group half-width">
            <label>Profit Add for GST Partner</label>
            <input type="number" class="item-partner-margin" value="${partnerMargin}" min="0" step="any" oninput="calculateRowBuyPrice(this)" required>
        </div>
        <div class="form-group half-width">
            <label>Our Buy Price (Calculated)</label>
            <input type="number" class="item-our-buy" value="${computedBuyPrice}" min="0" step="any" readonly style="background-color: var(--bg-tertiary); color: var(--accent-gold);">
        </div>
        <div class="form-group half-width">
            <label>TDS Cut %</label>
            <input type="number" class="item-tds-pct" value="${tdsPercent}" min="0" max="100" required>
        </div>
        <div class="form-group half-width">
            <label>Vendor GST %</label>
            <input type="number" class="item-vendor-gst-pct" value="${vendorGst}" min="0" max="100" required>
        </div>
        <button type="button" class="btn btn-danger btn-sm" onclick="this.parentElement.remove()"><span class="delete-icon">🗑</span> <span class="delete-text">Remove Item</span></button>
    `;
    container.appendChild(row);
}

// On-the-fly row buy price calculator
window.calculateRowBuyPrice = function(el) {
    const row = el.closest('.line-item-row');
    const vendorVal = parseFloat(row.querySelector('.item-vendor').value) || 0;
    const marginVal = parseFloat(row.querySelector('.item-partner-margin').value) || 0;
    row.querySelector('.item-our-buy').value = (vendorVal + marginVal).toFixed(2);
};

// Open Order Modal (Add or Edit)
let editingOrderId = null;
function openOrderModal(orderId = null) {
    editingOrderId = orderId;
    const form = document.getElementById('order-form');
    form.reset();
    document.getElementById('modal-line-items-container').innerHTML = '';

    if (orderId) {
        document.getElementById('modal-title').innerText = "Edit Order & Line Items";
        const order = database.orders.find(o => o.orderId === orderId);
        if (order) {
            document.getElementById('order-id-input').value = order.orderId;
            document.getElementById('order-id-input').readOnly = true;
            document.getElementById('order-date-input').value = order.orderDate;
            document.getElementById('customer-name-input').value = order.customerName;
            document.getElementById('payment-status-input').value = order.paymentStatus;
            document.getElementById('settlement-status-input').value = order.settlementStatus;
            document.getElementById('notes-input').value = order.notes || '';

            // Ledgers & Settlement values
            document.getElementById('gst-month-input').value = order.gstLedger?.returnMonth || '';
            document.getElementById('gst-rec-date-input').value = order.gstLedger?.receivedDate || '';
            document.getElementById('gst-rec-amount-input').value = order.gstLedger?.amountReceived || 0;
            document.getElementById('gst-status-input').value = order.gstLedger?.status || 'Pending';
            document.getElementById('gst-expected-date-input').value = order.gstLedger?.expectedDate || '';

            document.getElementById('tds-fy-input').value = order.tdsLedger?.financialYear || '';
            document.getElementById('tds-cert-input').value = order.tdsLedger?.certificateReceived || 'No';
            document.getElementById('tds-rec-amount-input').value = order.tdsLedger?.recovered || 0;
            document.getElementById('tds-status-input').value = order.tdsLedger?.recoveryStatus || 'Pending';
            document.getElementById('tds-expected-date-input').value = order.tdsLedger?.expectedDate || '';

            document.getElementById('set-initial-input').value = order.settlement?.initialReceived || 0;
            document.getElementById('set-gst-input').value = order.settlement?.gstReceived || 0;
            document.getElementById('set-tds-input').value = order.settlement?.tdsReceived || 0;

            order.lineItems.forEach(item => addLineItemRow(item));
        }
    } else {
        document.getElementById('modal-title').innerText = "Add New Order & Products";
        document.getElementById('order-id-input').value = `ORD-${String(database.orders.length + 1).padStart(3, '0')}`;
        document.getElementById('order-id-input').readOnly = false;
        document.getElementById('order-date-input').value = new Date().toISOString().split('T')[0];
        document.getElementById('gst-expected-date-input').value = '';
        document.getElementById('tds-expected-date-input').value = '';
        
        // Provide standard placeholder sets
        addLineItemRow({ productName: 'M365 License', quantity: 31, customerSellPrice: 1740, customerGstPercent: 18, vendorPrice: 1400, partnerMargin: 150, tdsPercent: 10, vendorGstPercent: 18 });
    }

    document.getElementById('order-modal').classList.add('active');
}

function closeOrderModal() {
    document.getElementById('order-modal').classList.remove('active');
}

// Save Order Action
function saveOrder(e) {
    e.preventDefault();

    const orderId = document.getElementById('order-id-input').value.trim();
    const orderDate = document.getElementById('order-date-input').value;
    const customerName = document.getElementById('customer-name-input').value.trim();
    const paymentStatus = document.getElementById('payment-status-input').value;
    const settlementStatus = document.getElementById('settlement-status-input').value;
    const notes = document.getElementById('notes-input').value.trim();

    // Read Line Items from Builder
    const lineItemRows = document.querySelectorAll('#modal-line-items-container .line-item-row');
    const lineItems = [];
    lineItemRows.forEach(row => {
        const productName = row.querySelector('.item-name').value.trim();
        const quantity = parseInt(row.querySelector('.item-qty').value) || 0;
        const customerSellPrice = parseFloat(row.querySelector('.item-sell').value) || 0;
        const customerGstPercent = isNaN(parseFloat(row.querySelector('.item-cust-gst-pct').value)) ? 18 : parseFloat(row.querySelector('.item-cust-gst-pct').value);
        const vendorPrice = parseFloat(row.querySelector('.item-vendor').value) || 0;
        const partnerMargin = parseFloat(row.querySelector('.item-partner-margin').value) || 0;
        const tdsPercent = isNaN(parseFloat(row.querySelector('.item-tds-pct').value)) ? 10 : parseFloat(row.querySelector('.item-tds-pct').value);
        const vendorGstPercent = isNaN(parseFloat(row.querySelector('.item-vendor-gst-pct').value)) ? 18 : parseFloat(row.querySelector('.item-vendor-gst-pct').value);

        if (productName && quantity > 0) {
            lineItems.push({
                productName,
                quantity,
                customerSellPrice,
                customerGstPercent,
                vendorPrice,
                partnerMargin,
                tdsPercent,
                vendorGstPercent
            });
        }
    });

    if (lineItems.length === 0) {
        alert("Please add at least one valid product line item.");
        return;
    }

    // Ledgers & Settlement values
    const gstLedger = {
        returnMonth: document.getElementById('gst-month-input').value.trim(),
        receivedDate: document.getElementById('gst-rec-date-input').value,
        amountReceived: parseFloat(document.getElementById('gst-rec-amount-input').value) || 0,
        status: document.getElementById('gst-status-input').value,
        expectedDate: document.getElementById('gst-expected-date-input').value
    };

    const tdsLedger = {
        financialYear: document.getElementById('tds-fy-input').value.trim(),
        certificateReceived: document.getElementById('tds-cert-input').value,
        recovered: parseFloat(document.getElementById('tds-rec-amount-input').value) || 0,
        recoveryStatus: document.getElementById('tds-status-input').value,
        expectedDate: document.getElementById('tds-expected-date-input').value
    };

    // Auto override TDS Ledger values if total TDS is 0
    const tempCalc = calculateOrderDetails({ lineItems });
    if (tempCalc.tdsAmount === 0) {
        tdsLedger.financialYear = '';
        tdsLedger.certificateReceived = 'N/A';
        tdsLedger.recovered = 0;
        tdsLedger.recoveryStatus = 'N/A';
    }

    const settlement = {
        initialReceived: parseFloat(document.getElementById('set-initial-input').value) || 0,
        gstReceived: parseFloat(document.getElementById('set-gst-input').value) || 0,
        tdsReceived: parseFloat(document.getElementById('set-tds-input').value) || 0
    };

    const newOrder = {
        orderId,
        orderDate,
        customerName,
        paymentStatus,
        settlementStatus,
        notes,
        lineItems,
        gstLedger,
        tdsLedger,
        settlement
    };

    if (editingOrderId) {
        const index = database.orders.findIndex(o => o.orderId === editingOrderId);
        if (index !== -1) {
            database.orders[index] = newOrder;
        }
    } else {
        // Check uniqueness of Order ID
        if (database.orders.some(o => o.orderId === orderId)) {
            alert(`Error: Order ID ${orderId} already exists! Please use a unique ID.`);
            return;
        }
        database.orders.push(newOrder);
    }

    saveDatabase();
    closeOrderModal();
    renderAll();
}

// Delete Order Action
function deleteOrder(orderId) {
    if (confirm(`Are you sure you want to delete order ${orderId}? This will remove all associated products and ledger entries.`)) {
        database.orders = database.orders.filter(o => o.orderId !== orderId);
        saveDatabase();
        renderAll();
    }
}

// Export JSON Database File
function exportDatabase() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(database, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "m365_gst_profit_tracker_db.json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
}

// Import JSON Database File
function importDatabase(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const imported = JSON.parse(e.target.result);
            if (imported && Array.isArray(imported.orders)) {
                database = imported;
                saveDatabase();
                renderAll();
                alert("Database imported successfully!");
            } else {
                alert("Invalid format: The selected file does not contain a valid orders list.");
            }
        } catch (err) {
            alert("Error parsing JSON file. Please make sure the file is valid.");
        }
    };
    reader.readAsText(file);
}

// Global UI Rendering Router
function renderAll() {
    renderDashboard();
    renderOrderBook();
    renderProductLineItems();
    renderGstCreditLedger();
    renderTdsLedger();
    renderPartnerSettlement();
    renderOurProfitReport();
    renderPartnerProfitReport();
    renderMonthlyReconciliation();
}

// Helper to create an alert card on the dashboard
function createAlertCard(container, orderId, customerName, type, diffDays, expectedDateStr) {
    const card = document.createElement('div');
    card.className = 'alert-card';
    
    let urgencyClass = 'alert-info';
    let countdownText = '';
    
    if (diffDays < 0) {
        urgencyClass = 'alert-danger';
        countdownText = `OVERDUE by ${Math.abs(diffDays)} day${Math.abs(diffDays) > 1 ? 's' : ''} (Expected ${expectedDateStr})`;
    } else if (diffDays === 0) {
        urgencyClass = 'alert-warning';
        countdownText = `DUE TODAY (Expected ${expectedDateStr})`;
    } else if (diffDays === 1) {
        urgencyClass = 'alert-warning';
        countdownText = `Due in 1 day (Tomorrow)`;
    } else {
        urgencyClass = 'alert-info';
        countdownText = `Due in ${diffDays} days (Expected ${expectedDateStr})`;
    }
    
    card.classList.add(urgencyClass);
    
    card.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 16px;">${urgencyClass === 'alert-danger' ? '🚨' : (urgencyClass === 'alert-warning' ? '⚠️' : '🔔')}</span>
            <div>
                <strong>${type}</strong> for <strong>${orderId}</strong> (${customerName}) is <span style="font-weight: 600;">${countdownText}</span>
            </div>
        </div>
        <button class="alert-action-btn" onclick="openOrderModal('${orderId}')">Update</button>
    `;
    
    container.appendChild(card);
}

// 1. Dashboard Tab Rendering
function renderDashboard() {
    let totalSalesBase = 0;
    let totalSales = 0;
    let grossProfit = 0;
    let realizedProfit = 0;
    let pendingGst = 0;
    let pendingTds = 0;
    let totalReceivable = 0;
    let immediateProfit = 0;
    let partnerMargin = 0;
    let totalAvailableGstCredits = 0;

    // Clear and build alerts
    const alertsContainer = document.getElementById('dashboard-alerts-container');
    if (alertsContainer) {
        alertsContainer.innerHTML = '';
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    database.orders.forEach(o => {
        const calc = calculateOrderDetails(o);
        totalSalesBase += calc.totalSaleBase;
        totalSales += calc.totalInvoiceValue;
        grossProfit += calc.totalExpectedProfit;
        realizedProfit += calc.totalReceived; // Actual money landed
        immediateProfit += calc.immediateRealizedProfit;
        partnerMargin += calc.partnerMargin;
        totalReceivable += calc.remainingPending;
        
        // Pending recovery calculations
        // GST hold pending
        const isGstPaid = o.gstLedger?.status === 'Received';
        const orderPendingGst = isGstPaid ? 0 : calc.gstHold;
        pendingGst += orderPendingGst;

        // TDS pending
        const isTdsPaid = o.tdsLedger?.recoveryStatus === 'Recovered';
        const orderPendingTds = isTdsPaid ? 0 : calc.tdsAmount;
        pendingTds += orderPendingTds;

        // Available utilizable GST credits sitting with partner (Customer GST - Paid Out/Utilized)
        const orderCustomerGst = calc.totalGst;
        const orderGstPayout = o.settlement?.gstReceived || 0;
        totalAvailableGstCredits += Math.max(0, orderCustomerGst - orderGstPayout);

        // GST expected date alert check
        const gstExpectedDateStr = o.gstLedger?.expectedDate;
        if (o.gstLedger?.status === 'Pending' && calc.totalGst > 0 && gstExpectedDateStr) {
            const expectedDate = new Date(gstExpectedDateStr);
            expectedDate.setHours(0, 0, 0, 0);
            const diffTime = expectedDate.getTime() - today.getTime();
            const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
            if (diffDays <= 5 && alertsContainer) {
                createAlertCard(alertsContainer, o.orderId, o.customerName, 'GST Credit Recovery', diffDays, gstExpectedDateStr);
            }
        }

        // TDS expected date alert check
        const tdsExpectedDateStr = o.tdsLedger?.expectedDate;
        if (o.tdsLedger?.recoveryStatus === 'Pending' && calc.tdsAmount > 0 && tdsExpectedDateStr) {
            const expectedDate = new Date(tdsExpectedDateStr);
            expectedDate.setHours(0, 0, 0, 0);
            const diffTime = expectedDate.getTime() - today.getTime();
            const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
            if (diffDays <= 5 && alertsContainer) {
                createAlertCard(alertsContainer, o.orderId, o.customerName, 'TDS Payout Recovery', diffDays, tdsExpectedDateStr);
            }
        }
    });

    document.getElementById('dash-total-sales-base').innerText = formatCurrency(totalSalesBase);
    document.getElementById('dash-total-sales').innerText = formatCurrency(totalSales);
    document.getElementById('dash-gross-profit').innerText = formatCurrency(grossProfit);
    document.getElementById('dash-realized-profit').innerText = formatCurrency(realizedProfit);
    document.getElementById('dash-immediate-profit').innerText = formatCurrency(immediateProfit);
    document.getElementById('dash-pending-gst').innerText = formatCurrency(pendingGst);
    document.getElementById('dash-pending-tds').innerText = formatCurrency(pendingTds);
    document.getElementById('dash-available-gst-credits').innerText = formatCurrency(totalAvailableGstCredits);
    document.getElementById('dash-total-receivable').innerText = formatCurrency(totalReceivable);
    document.getElementById('dash-total-partner-margin').innerText = formatCurrency(partnerMargin);

    // Render Mini-Dashboard table (recent orders)
    const recentBody = document.getElementById('dash-recent-orders-body');
    recentBody.innerHTML = '';
    
    const slice = database.orders.slice(-5).reverse();
    if (slice.length === 0) {
        recentBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No orders recorded yet. Click "Add Order" above.</td></tr>`;
        return;
    }

    slice.forEach(o => {
        const calc = calculateOrderDetails(o);
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${o.orderId}</strong></td>
            <td>${o.customerName}</td>
            <td>${formatCurrency(calc.totalInvoiceValue)}</td>
            <td>${formatCurrency(calc.grossProfit)}</td>
            <td><span class="badge ${o.paymentStatus === 'Paid' ? 'badge-success' : 'badge-warning'}">${o.paymentStatus}</span></td>
        `;
        recentBody.appendChild(tr);
    });
}

// 2. Order Book (Master Sheet)
function renderOrderBook() {
    const tbody = document.getElementById('order-book-body');
    tbody.innerHTML = '';

    const masterChk = document.getElementById('select-all-orders');
    if (masterChk) masterChk.checked = false;

    const searchQuery = document.getElementById('order-search').value.toLowerCase();
    const filterStatus = document.getElementById('order-filter-status').value;

    let filtered = database.orders;

    if (searchQuery) {
        filtered = filtered.filter(o => 
            o.orderId.toLowerCase().includes(searchQuery) ||
            o.customerName.toLowerCase().includes(searchQuery) ||
            (o.notes && o.notes.toLowerCase().includes(searchQuery))
        );
    }

    if (filterStatus !== 'all') {
        filtered = filtered.filter(o => o.paymentStatus === filterStatus);
    }

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="22" style="text-align: center; color: var(--text-muted); padding: 30px;">No matching orders found.</td></tr>`;
        return;
    }

    // Totals accumulation variables
    let sumSaleBase = 0, sumGstAmount = 0, sumInvoiceValue = 0;
    let sumVendorBase = 0, sumVendorGst = 0, sumVendorTotal = 0;
    let sumNetProfitBase = 0, sumTdsAmount = 0, sumGstHold = 0;
    let sumRealized = 0, sumGrossProfitTotal = 0, sumReceivedTotal = 0, sumFuture = 0;

    filtered.forEach(o => {
        const calc = calculateOrderDetails(o);

        sumSaleBase += calc.totalSaleBase;
        sumGstAmount += calc.totalGst;
        sumInvoiceValue += calc.totalInvoiceValue;
        sumVendorBase += calc.totalVendorBase;
        sumVendorGst += calc.totalVendorGst;
        sumVendorTotal += calc.vendorTotalCost;
        sumNetProfitBase += calc.grossProfit;
        sumTdsAmount += calc.tdsAmount;
        sumGstHold += calc.gstHold;
        sumRealized += calc.immediateRealizedProfit;
        sumGrossProfitTotal += calc.totalExpectedProfit;
        sumReceivedTotal += calc.totalReceived;
        sumFuture += calc.futureRecoverableProfit;

        // Categorize categories dynamically
        const categories = [...new Set(o.lineItems.map(i => i.productName))].join(', ');

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><input type="checkbox" class="order-select-chk" data-id="${o.orderId}" style="cursor: pointer;"></td>
            <td>
                <div style="display: flex; gap: 6px;">
                    <button class="btn btn-secondary btn-sm" onclick="openOrderModal('${o.orderId}')" title="Edit">✎</button>
                    <button class="btn btn-secondary btn-sm" onclick="printSingleOrder('${o.orderId}', 'internal')" title="Print Internal Report">🖨 Us</button>
                    <button class="btn btn-primary btn-sm" onclick="printSingleOrder('${o.orderId}', 'partner')" title="Print Partner Copy">🖨 Partner</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteOrder('${o.orderId}')" title="Delete">×</button>
                </div>
            </td>
            <td><strong>${o.orderId}</strong></td>
            <td>${o.orderDate}</td>
            <td>${o.customerName}</td>
            <td title="${categories}">${categories.length > 25 ? categories.substring(0, 25) + '...' : categories}</td>
            <td>${formatCurrency(calc.totalSaleBase)}</td>
            <td>${formatCurrency(calc.totalGst)}</td>
            <td><strong>${formatCurrency(calc.totalInvoiceValue)}</strong></td>
            <td>${formatCurrency(calc.totalVendorBase)}</td>
            <td>${formatCurrency(calc.totalVendorGst)}</td>
            <td>${formatCurrency(calc.vendorTotalCost)}</td>
            <td style="color: var(--success); font-weight: 500;">${formatCurrency(calc.grossProfit)}</td>
            <td>${formatCurrency(calc.tdsAmount)}</td>
            <td>${formatCurrency(calc.gstHold)}</td>
            <td style="color: var(--info);">${formatCurrency(calc.immediateRealizedProfit)}</td>
            <td style="color: var(--success); font-weight: 600;">${formatCurrency(calc.totalExpectedProfit)}</td>
            <td style="color: var(--info); font-weight: 500;">${formatCurrency(calc.totalReceived)}</td>
            <td>${formatCurrency(calc.futureRecoverableProfit)}</td>
            <td><span class="badge ${o.paymentStatus === 'Paid' ? 'badge-success' : 'badge-warning'}">${o.paymentStatus}</span></td>
            <td><span class="badge ${o.settlementStatus === 'Settled' ? 'badge-success' : (o.settlementStatus === 'Partially Settled' ? 'badge-warning' : 'badge-danger')}">${o.settlementStatus}</span></td>
            <td title="${o.notes || ''}">${o.notes || ''}</td>
        `;
        tbody.appendChild(tr);
    });

    // Add Summary Rollup Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td></td>
        <td>TOTAL</td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
        <td>${formatCurrency(sumSaleBase)}</td>
        <td>${formatCurrency(sumGstAmount)}</td>
        <td>${formatCurrency(sumInvoiceValue)}</td>
        <td>${formatCurrency(sumVendorBase)}</td>
        <td>${formatCurrency(sumVendorGst)}</td>
        <td>${formatCurrency(sumVendorTotal)}</td>
        <td style="color: var(--success);">${formatCurrency(sumNetProfitBase)}</td>
        <td>${formatCurrency(sumTdsAmount)}</td>
        <td>${formatCurrency(sumGstHold)}</td>
        <td style="color: var(--info);">${formatCurrency(sumRealized)}</td>
        <td style="color: var(--success); font-weight: bold;">${formatCurrency(sumGrossProfitTotal)}</td>
        <td style="color: var(--info); font-weight: bold;">${formatCurrency(sumReceivedTotal)}</td>
        <td>${formatCurrency(sumFuture)}</td>
        <td></td>
        <td></td>
        <td></td>
    `;
    tbody.appendChild(tfoot);
}

// 3. Product Line Items
function renderProductLineItems() {
    const tbody = document.getElementById('line-items-body');
    tbody.innerHTML = '';

    let sumQty = 0, sumNetProfitBase = 0, sumGrossProfitTotal = 0, sumPartnerProfit = 0;

    database.orders.forEach(o => {
        o.lineItems.forEach(item => {
            const itemSaleBase = item.quantity * item.customerSellPrice;
            const custGstPct = item.customerGstPercent !== undefined ? item.customerGstPercent : 18;
            const itemGst = itemSaleBase * (custGstPct / 100);
            
            // Calculate GST Partner Price dynamically as Vendor Price + Partner Margin
            const gstPartnerPrice = (item.vendorPrice || 0) + (item.partnerMargin || 0);
            
            // Our Profit (Base): (Sell Price - gstPartnerPrice) * Qty
            const itemOurProfit = (item.customerSellPrice - gstPartnerPrice) * item.quantity;
            
            // Vendor GST (GST Setoff) for this item
            const vendGstPct = item.vendorGstPercent !== undefined ? item.vendorGstPercent : 18;
            const itemVendorGst = (item.vendorPrice || 0) * item.quantity * (vendGstPct / 100);
            
            // Gross Profit (Total): Net Profit (Base) + GST Setoff
            const itemGrossProfitTotal = itemOurProfit + itemVendorGst;
            
            // Partner Profit: partnerMargin * Qty
            const itemPartnerProfit = (item.partnerMargin || 0) * item.quantity;

            sumQty += item.quantity;
            sumNetProfitBase += itemOurProfit;
            sumGrossProfitTotal += itemGrossProfitTotal;
            sumPartnerProfit += itemPartnerProfit;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${o.orderId}</strong></td>
                <td>${o.customerName}</td>
                <td>${item.productName}</td>
                <td>${item.quantity}</td>
                <td>${formatCurrency(item.customerSellPrice)}</td>
                <td>${formatCurrency(itemGst)}</td>
                <td>${formatCurrency(gstPartnerPrice)}</td>
                <td>${formatCurrency(item.vendorPrice)}</td>
                <td>${formatCurrency(item.vendorPrice * (vendGstPct / 100))}</td>
                <td style="color: var(--success); font-weight: 500;">${formatCurrency(itemOurProfit)}</td>
                <td style="color: var(--success); font-weight: 600;">${formatCurrency(itemGrossProfitTotal)}</td>
                <td style="color: var(--accent-gold);">${formatCurrency(itemPartnerProfit)}</td>
            `;
            tbody.appendChild(tr);
        });
    });

    // Summary Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td>TOTAL</td>
        <td></td>
        <td></td>
        <td>${sumQty}</td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
        <td style="color: var(--success);">${formatCurrency(sumNetProfitBase)}</td>
        <td style="color: var(--success); font-weight: bold;">${formatCurrency(sumGrossProfitTotal)}</td>
        <td style="color: var(--accent-gold);">${formatCurrency(sumPartnerProfit)}</td>
    `;
    tbody.appendChild(tfoot);
}

// 4. GST Credit Ledger
function renderGstCreditLedger() {
    const tbody = document.getElementById('gst-ledger-body');
    tbody.innerHTML = '';

    let sumCustomerGst = 0;
    let sumVendorGst = 0;
    let sumNetCredit = 0;
    let sumPayoutUtilized = 0;
    let sumRemainingBalance = 0;

    database.orders.forEach(o => {
        const calc = calculateOrderDetails(o);
        const customerGst = calc.totalGst;
        const vendorGst = calc.gstHold;
        const netCredit = Math.max(0, customerGst - vendorGst);
        const payoutUtilized = o.settlement?.gstReceived || 0;
        const remainingBalance = Math.max(0, customerGst - payoutUtilized);

        sumCustomerGst += customerGst;
        sumVendorGst += vendorGst;
        sumNetCredit += netCredit;
        sumPayoutUtilized += payoutUtilized;
        sumRemainingBalance += remainingBalance;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${o.orderId}</strong></td>
            <td>${o.customerName}</td>
            <td>${formatCurrency(customerGst)}</td>
            <td>${formatCurrency(vendorGst)}</td>
            <td style="color: var(--accent-gold); font-weight: 500;">${formatCurrency(netCredit)}</td>
            <td>${o.gstLedger?.returnMonth || '—'}</td>
            <td>${o.gstLedger?.receivedDate || '—'}</td>
            <td>${formatCurrency(payoutUtilized)}</td>
            <td style="font-weight: 600; color: ${remainingBalance > 1 ? 'var(--warning)' : 'var(--success)'};">${formatCurrency(remainingBalance)}</td>
            <td><span class="badge ${o.gstLedger?.status === 'Received' ? 'badge-success' : 'badge-warning'}">${o.gstLedger?.status || 'Pending'}</span></td>
        `;
        tbody.appendChild(tr);
    });

    // Summary Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td>TOTAL</td>
        <td></td>
        <td>${formatCurrency(sumCustomerGst)}</td>
        <td>${formatCurrency(sumVendorGst)}</td>
        <td style="color: var(--accent-gold);">${formatCurrency(sumNetCredit)}</td>
        <td></td>
        <td></td>
        <td>${formatCurrency(sumPayoutUtilized)}</td>
        <td style="color: var(--warning);">${formatCurrency(sumRemainingBalance)}</td>
        <td></td>
    `;
    tbody.appendChild(tfoot);
}

// 5. TDS Ledger
function renderTdsLedger() {
    const tbody = document.getElementById('tds-ledger-body');
    tbody.innerHTML = '';

    let totalTds = 0, totalRecovered = 0, totalPending = 0;

    database.orders.forEach(o => {
        const calc = calculateOrderDetails(o);
        const tds = calc.tdsAmount;
        
        // If TDS is 0, status is automatically N/A
        const isNAs = tds === 0;
        const status = isNAs ? 'N/A' : (o.tdsLedger?.recoveryStatus || 'Pending');
        const cert = isNAs ? 'N/A' : (o.tdsLedger?.certificateReceived || 'No');
        const recovered = isNAs ? 0 : (status === 'Recovered' ? (o.tdsLedger.recovered || tds) : 0);
        const pending = isNAs ? 0 : (tds - recovered);

        totalTds += tds;
        totalRecovered += recovered;
        totalPending += pending;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${o.orderId}</strong></td>
            <td>${o.customerName}</td>
            <td>${formatCurrency(tds)}</td>
            <td>${isNAs ? '—' : (o.tdsLedger?.financialYear || '—')}</td>
            <td><span class="badge ${cert === 'N/A' ? 'badge-secondary' : (cert === 'Yes' ? 'badge-success' : 'badge-warning')}">${cert}</span></td>
            <td>${formatCurrency(recovered)}</td>
            <td style="font-weight: 600; color: ${pending > 0 ? 'var(--warning)' : 'var(--success)'};">${formatCurrency(pending)}</td>
            <td><span class="badge ${status === 'N/A' ? 'badge-secondary' : (status === 'Recovered' ? 'badge-success' : 'badge-warning')}">${status}</span></td>
        `;
        tbody.appendChild(tr);
    });

    // Summary Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td>TOTAL</td>
        <td></td>
        <td>${formatCurrency(totalTds)}</td>
        <td></td>
        <td></td>
        <td>${formatCurrency(totalRecovered)}</td>
        <td style="color: var(--warning);">${formatCurrency(totalPending)}</td>
        <td></td>
    `;
    tbody.appendChild(tfoot);
}

// 6. GST Partner Settlement
function renderPartnerSettlement() {
    const tbody = document.getElementById('settlement-body');
    tbody.innerHTML = '';

    let sumGross = 0, sumInit = 0, sumGst = 0, sumTds = 0, sumTotalRec = 0, sumPending = 0;

    database.orders.forEach(o => {
        const calc = calculateOrderDetails(o);

        sumGross += calc.totalExpectedProfit;
        sumInit += o.settlement?.initialReceived || 0;
        sumGst += o.settlement?.gstReceived || 0;
        sumTds += o.settlement?.tdsReceived || 0;
        sumTotalRec += calc.partnerPaid;
        sumPending += calc.remainingPending;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <button class="btn btn-secondary btn-sm" onclick="openSettlementModal('${o.orderId}')">💸 Record</button>
            </td>
            <td><strong>${o.orderId}</strong></td>
            <td>${o.customerName}</td>
            <td style="color: var(--success); font-weight: 500;">${formatCurrency(calc.totalExpectedProfit)}</td>
            <td>${formatCurrency(o.settlement?.initialReceived || 0)}</td>
            <td>${formatCurrency(o.settlement?.gstReceived || 0)}</td>
            <td>${formatCurrency(o.settlement?.tdsReceived || 0)}</td>
            <td style="font-weight: 600; color: var(--info);">${formatCurrency(calc.partnerPaid)}</td>
            <td style="color: ${calc.remainingPending > 1 ? 'var(--warning)' : 'var(--success)'}; font-weight: 600;">${formatCurrency(calc.remainingPending)}</td>
            <td><span class="badge ${o.settlementStatus === 'Settled' ? 'badge-success' : (o.settlementStatus === 'Partially Settled' ? 'badge-warning' : 'badge-danger')}">${o.settlementStatus}</span></td>
        `;
        tbody.appendChild(tr);
    });

    // Summary Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td>TOTAL</td>
        <td></td>
        <td></td>
        <td style="color: var(--success);">${formatCurrency(sumGross)}</td>
        <td>${formatCurrency(sumInit)}</td>
        <td>${formatCurrency(sumGst)}</td>
        <td>${formatCurrency(sumTds)}</td>
        <td style="color: var(--info);"><strong>${formatCurrency(sumTotalRec)}</strong></td>
        <td style="color: var(--warning);">${formatCurrency(sumPending)}</td>
        <td></td>
    `;
    tbody.appendChild(tfoot);
}

// 7. Our Profit Report
function renderOurProfitReport() {
    const tbody = document.getElementById('our-profit-body');
    tbody.innerHTML = '';

    let totalGross = 0, totalRealized = 0, totalLocked = 0, totalPending = 0, totalNet = 0;

    database.orders.forEach(o => {
        const calc = calculateOrderDetails(o);
        
        // Locked Profit = TDS + GST Hold (unless they have been realized/recovered)
        const isGstPaid = o.gstLedger?.status === 'Received';
        const isTdsPaid = o.tdsLedger?.recoveryStatus === 'Recovered';
        
        const lockedGst = isGstPaid ? 0 : calc.gstHold;
        const lockedTds = isTdsPaid ? 0 : calc.tdsAmount;
        const lockedProfit = lockedGst + lockedTds;

        // Pending recovery = Remaining pending settlement from partner
        const pendingRecovery = calc.partnerPending;

        // Final Net Profit = Gross Profit + GST Hold (eventually completely ours once all stages complete)
        const netProfit = calc.totalExpectedProfit;

        totalGross += calc.totalExpectedProfit;
        totalRealized += calc.immediateRealizedProfit;
        totalLocked += lockedProfit;
        totalPending += pendingRecovery;
        totalNet += netProfit;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${o.orderId}</strong></td>
            <td>${o.customerName}</td>
            <td style="color: var(--success);">${formatCurrency(calc.totalExpectedProfit)}</td>
            <td style="color: var(--info);">${formatCurrency(calc.immediateRealizedProfit)}</td>
            <td style="color: var(--warning);">${formatCurrency(lockedProfit)}</td>
            <td style="color: var(--danger);">${formatCurrency(pendingRecovery)}</td>
            <td style="font-weight: 600; color: white;">${formatCurrency(netProfit)}</td>
        `;
        tbody.appendChild(tr);
    });

    // Summary Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td>TOTAL</td>
        <td></td>
        <td style="color: var(--success);">${formatCurrency(totalGross)}</td>
        <td style="color: var(--info);">${formatCurrency(totalRealized)}</td>
        <td style="color: var(--warning);">${formatCurrency(totalLocked)}</td>
        <td style="color: var(--danger);">${formatCurrency(totalPending)}</td>
        <td style="color: white;"><strong>${formatCurrency(totalNet)}</strong></td>
    `;
    tbody.appendChild(tfoot);
}

// 8. GST Partner Profit Report
function renderPartnerProfitReport() {
    const tbody = document.getElementById('partner-profit-body');
    tbody.innerHTML = '';

    let sumMargin = 0, sumCost = 0, sumSell = 0, sumPartnerOperational = 0, sumPartnerGst = 0;

    database.orders.forEach(o => {
        const calc = calculateOrderDetails(o);
        
        sumMargin += calc.partnerMargin;
        sumCost += calc.totalVendorBase;
        sumSell += calc.totalSaleBase;
        sumPartnerOperational += calc.partnerMargin;
        sumPartnerGst += calc.totalVendorGst;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${o.orderId}</strong></td>
            <td>${o.customerName}</td>
            <td>${formatCurrency(calc.totalVendorBase)}</td>
            <td>${formatCurrency(calc.totalSaleBase)}</td>
            <td style="color: var(--accent-gold); font-weight: 600;">${formatCurrency(calc.partnerMargin)}</td>
            <td style="color: var(--info);">${formatCurrency(calc.totalVendorGst)}</td>
        `;
        tbody.appendChild(tr);
    });

    // Summary Row
    const tfoot = document.createElement('tr');
    tfoot.className = 'summary-row';
    tfoot.innerHTML = `
        <td>TOTAL</td>
        <td></td>
        <td>${formatCurrency(sumCost)}</td>
        <td>${formatCurrency(sumSell)}</td>
        <td style="color: var(--accent-gold);">${formatCurrency(sumPartnerOperational)}</td>
        <td style="color: var(--info);">${formatCurrency(sumPartnerGst)}</td>
    `;
    tbody.appendChild(tfoot);
}

// 9. Monthly Reconciliation
function renderMonthlyReconciliation() {
    const tbody = document.getElementById('monthly-recon-body');
    tbody.innerHTML = '';

    // Group by Month (using YYYY-MM format from orderDate)
    const monthlyGroups = {};

    database.orders.forEach(o => {
        const dateStr = o.orderDate;
        const monthKey = dateStr ? dateStr.substring(0, 7) : 'Unknown';

        if (!monthlyGroups[monthKey]) {
            monthlyGroups[monthKey] = {
                sales: 0,
                gst: 0,
                profit: 0,
                lockedGst: 0,
                tds: 0,
                pendingRecovery: 0,
                realized: 0
            };
        }

        const calc = calculateOrderDetails(o);
        const group = monthlyGroups[monthKey];

        group.sales += calc.totalSaleBase;
        group.gst += calc.totalGst;
        group.profit += calc.totalExpectedProfit;
        
        // Locked GST if ledger status is not 'Received'
        if (o.gstLedger?.status !== 'Received') {
            group.lockedGst += calc.gstHold;
        }

        group.tds += calc.tdsAmount;
        group.pendingRecovery += calc.partnerPending;
        group.realized += calc.totalReceived;
    });

    const sortedMonths = Object.keys(monthlyGroups).sort().reverse();

    if (sortedMonths.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted);">No monthly data yet.</td></tr>`;
        return;
    }

    sortedMonths.forEach(m => {
        const group = monthlyGroups[m];
        const displayMonth = new Date(m + "-02").toLocaleString('default', { month: 'long', year: 'numeric' });

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${displayMonth}</strong></td>
            <td>${formatCurrency(group.sales)}</td>
            <td>${formatCurrency(group.gst)}</td>
            <td style="color: var(--success); font-weight: 500;">${formatCurrency(group.profit)}</td>
            <td>${formatCurrency(group.lockedGst)}</td>
            <td>${formatCurrency(group.tds)}</td>
            <td style="color: var(--danger);">${formatCurrency(group.pendingRecovery)}</td>
            <td style="color: var(--info); font-weight: 600;">${formatCurrency(group.realized)}</td>
        `;
        tbody.appendChild(tr);
    });
}

// Settlement Modal Controller
window.openSettlementModal = function(orderId) {
    const order = database.orders.find(o => o.orderId === orderId);
    if (!order) return;

    document.getElementById('settlement-order-id').value = order.orderId;
    document.getElementById('settlement-order-label').innerText = order.orderId + ' (' + order.customerName + ')';
    
    document.getElementById('payout-initial-input').value = order.settlement?.initialReceived || 0;
    document.getElementById('payout-gst-input').value = order.settlement?.gstReceived || 0;
    document.getElementById('payout-tds-input').value = order.settlement?.tdsReceived || 0;

    document.getElementById('settlement-modal').classList.add('active');
};

window.closeSettlementModal = function() {
    document.getElementById('settlement-modal').classList.remove('active');
};

document.getElementById('settlement-form').addEventListener('submit', function(e) {
    e.preventDefault();
    const orderId = document.getElementById('settlement-order-id').value;
    const order = database.orders.find(o => o.orderId === orderId);
    if (order) {
        if (!order.settlement) order.settlement = {};
        order.settlement.initialReceived = parseFloat(document.getElementById('payout-initial-input').value) || 0;
        order.settlement.gstReceived = parseFloat(document.getElementById('payout-gst-input').value) || 0;
        order.settlement.tdsReceived = parseFloat(document.getElementById('payout-tds-input').value) || 0;

        // Auto-update other things based on settlement
        const calc = calculateOrderDetails(order);
        
        // Auto update GST return status in ledger
        if (order.settlement.gstReceived >= (calc.gstHold - 50) && calc.gstHold > 0) {
            if (!order.gstLedger) order.gstLedger = {};
            order.gstLedger.status = 'Received';
            order.gstLedger.amountReceived = order.settlement.gstReceived;
            if (!order.gstLedger.receivedDate) {
                order.gstLedger.receivedDate = new Date().toISOString().split('T')[0];
            }
        } else {
            if (!order.gstLedger) order.gstLedger = {};
            order.gstLedger.status = 'Pending';
        }
        
        // Auto update TDS Ledger recovered status
        if (calc.tdsAmount === 0) {
            if (!order.tdsLedger) order.tdsLedger = {};
            order.tdsLedger.recoveryStatus = 'N/A';
            order.tdsLedger.certificateReceived = 'N/A';
            order.tdsLedger.recovered = 0;
        } else if (order.settlement.tdsReceived >= calc.tdsAmount) {
            if (!order.tdsLedger) order.tdsLedger = {};
            order.tdsLedger.recoveryStatus = 'Recovered';
            order.tdsLedger.recovered = order.settlement.tdsReceived;
        } else {
            if (!order.tdsLedger) order.tdsLedger = {};
            order.tdsLedger.recoveryStatus = 'Pending';
        }

        // Auto update Partner Settlement Status
        const newCalc = calculateOrderDetails(order);
        if (newCalc.partnerPending <= 1) {
            order.settlementStatus = 'Settled';
        } else if (order.settlement.initialReceived > 0 || order.settlement.gstReceived > 0) {
            order.settlementStatus = 'Partially Settled';
        } else {
            order.settlementStatus = 'Pending';
        }

        saveDatabase();
        closeSettlementModal();
        renderAll();
    }
});

// Toggle Select All Checkboxes in Order Book
window.toggleSelectAllOrders = function(master) {
    const chks = document.querySelectorAll('.order-select-chk');
    chks.forEach(chk => {
        chk.checked = master.checked;
    });
};

// Print Single Order Statement
window.printSingleOrder = function(orderId, mode = 'internal') {
    const order = database.orders.find(o => o.orderId === orderId);
    if (order) {
        generateAndPrintStatement([order], mode);
    }
};

// Print Selected Orders Statement (Bulk)
window.printSelectedOrders = function(mode = 'internal') {
    const chks = document.querySelectorAll('.order-select-chk:checked');
    const selectedIds = Array.from(chks).map(chk => chk.dataset.id);
    
    if (selectedIds.length === 0) {
        alert("Please select at least one order to print.");
        return;
    }
    
    const selectedOrders = database.orders.filter(o => selectedIds.includes(o.orderId));
    generateAndPrintStatement(selectedOrders, mode);
};

// Generate and open print window with statement
function generateAndPrintStatement(orders, mode = 'internal') {
    const partnerInput = document.getElementById('print-partner-name');
    const partnerName = partnerInput ? (partnerInput.value.trim() || 'GST Partner') : 'GST Partner';
    const dateStr = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    
    // Accumulate total calculations
    let totalSaleBase = 0;
    let totalGst = 0;
    let totalInvoice = 0;
    let totalVendorBase = 0;
    let totalVendorGst = 0;
    let totalVendorCost = 0;
    let totalGrossProfit = 0;
    let totalPartnerMargin = 0;
    
    let totalInitialReceived = 0;
    let totalGstReceived = 0;
    let totalTdsReceived = 0;
    let totalReceived = 0;
    let totalOutstanding = 0;
    
    let totalTdsAmount = 0;
    let totalGstHold = 0;
    let totalUtilizableGst = 0;
    let totalPendingInitialPayout = 0;
    let totalPendingGst = 0;

    const orderRowsHtml = orders.map(o => {
        const calc = calculateOrderDetails(o);
        
        totalSaleBase += calc.totalSaleBase;
        totalGst += calc.totalGst;
        totalInvoice += calc.totalInvoiceValue;
        totalVendorBase += calc.totalVendorBase;
        totalVendorGst += calc.totalVendorGst;
        totalVendorCost += calc.vendorTotalCost;
        totalGrossProfit += calc.totalExpectedProfit;
        totalPartnerMargin += calc.partnerMargin;
        
        const initRec = o.settlement?.initialReceived || 0;
        const gstRec = o.settlement?.gstReceived || 0;
        const tdsRec = o.settlement?.tdsReceived || 0;
        
        totalInitialReceived += initRec;
        totalGstReceived += gstRec;
        totalTdsReceived += tdsRec;
        totalReceived += calc.totalReceived;
        totalOutstanding += calc.partnerPending;
        
        totalTdsAmount += calc.tdsAmount;
        totalGstHold += calc.gstHold;
        
        const isGstPaid = o.gstLedger?.status === 'Received';
        totalPendingGst += (isGstPaid ? 0 : calc.gstHold) + (calc.gstHold - gstRec);
        
        // Initial Payout pending: (Immediate expected profit - Initial payouts received)
        const orderPendingInitial = Math.max(0, calc.immediateRealizedProfit - initRec);
        totalPendingInitialPayout += orderPendingInitial;
        
        // Utilizable GST credit: Customer GST - Payouts
        const orderRemainingGst = Math.max(0, calc.totalGst - gstRec);
        totalUtilizableGst += orderRemainingGst;

        if (mode === 'internal') {
            return `
                <tr>
                    <td><strong>${o.orderId}</strong></td>
                    <td>${o.orderDate}</td>
                    <td>${o.customerName}</td>
                    <td align="right">${formatCurrency(calc.totalInvoiceValue)}</td>
                    <td align="right">${formatCurrency(calc.totalExpectedProfit)}</td>
                    <td align="right">${formatCurrency(initRec)}</td>
                    <td align="right">${formatCurrency(gstRec)}</td>
                    <td align="right">${formatCurrency(tdsRec)}</td>
                    <td align="right" style="font-weight: bold; color: ${calc.partnerPending > 1 ? '#d97706' : '#16a34a'};">${formatCurrency(calc.partnerPending)}</td>
                </tr>
            `;
        } else {
            // Partner Copy: hides our private Gross Profit and replaces with Vendor Cost and Partner Margin
            return `
                <tr>
                    <td><strong>${o.orderId}</strong></td>
                    <td>${o.orderDate}</td>
                    <td>${o.customerName}</td>
                    <td align="right">${formatCurrency(calc.totalInvoiceValue)}</td>
                    <td align="right">${formatCurrency(calc.vendorTotalCost)}</td>
                    <td align="right" style="color: #6366f1; font-weight: 500;">${formatCurrency(calc.partnerMargin)}</td>
                    <td align="right">${formatCurrency(calc.totalReceived)}</td>
                    <td align="right" style="font-weight: bold; color: ${calc.partnerPending > 1 ? '#d97706' : '#16a34a'};">${formatCurrency(calc.partnerPending)}</td>
                </tr>
            `;
        }
    }).join('');

    // Detailed breakdown per order
    const detailBreakdownsHtml = orders.map(o => {
        const calc = calculateOrderDetails(o);
        const productsHtml = o.lineItems.map(item => {
            const sellTotal = item.quantity * item.customerSellPrice;
            return `
                <tr>
                    <td>${item.productName}</td>
                    <td align="center">${item.quantity}</td>
                    <td align="right">${formatCurrency(item.customerSellPrice)}</td>
                    <td align="right">${formatCurrency(sellTotal)}</td>
                    <td align="right">${formatCurrency(item.vendorPrice || 0)}</td>
                    <td align="right">${formatCurrency(item.partnerMargin || 0)}</td>
                </tr>
            `;
        }).join('');

        return `
            <div class="order-detail-section">
                <h3>Order ${o.orderId} - Details (${o.customerName})</h3>
                <table class="detail-table">
                    <thead>
                        <tr>
                            <th>Product/Service Name</th>
                            <th align="center">Qty</th>
                            <th align="right">Sell Price</th>
                            <th align="right">Total Sell</th>
                            <th align="right">Vendor Price</th>
                            <th align="right">Partner Margin (Profit Share)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${productsHtml}
                    </tbody>
                </table>
                <div style="display: flex; justify-content: space-between; margin-top: 10px; font-size: 12px; background: #f8fafc; padding: 10px; border-radius: 4px;">
                    <div>
                        <strong>GST Ledger:</strong> Status: ${o.gstLedger?.status || 'Pending'} | Month: ${o.gstLedger?.returnMonth || '—'} | Expected Date: ${o.gstLedger?.expectedDate || '—'}
                    </div>
                    <div>
                        <strong>TDS Ledger:</strong> Status: ${o.tdsLedger?.recoveryStatus || 'Pending'} | FY: ${o.tdsLedger?.financialYear || '—'} | Expected Date: ${o.tdsLedger?.expectedDate || '—'}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        alert("Pop-up blocked! Please allow pop-ups for this website to print statements.");
        return;
    }

    const titleText = mode === 'internal' 
        ? "GST Reseller Reconciliation Statement (Internal Copy) - codescreen.in"
        : `GST Reseller Statement (GST Partner Copy) - codescreen.in`;

    const summaryCardsHtml = mode === 'internal'
        ? `
        <div class="summary-card">
            <div class="card-label">Total Customer Invoiced</div>
            <div class="card-value">${formatCurrency(totalInvoice)}</div>
        </div>
        <div class="summary-card">
            <div class="card-label">Gross Profit (Due to Us)</div>
            <div class="card-value" style="color: #16a34a;">${formatCurrency(totalGrossProfit)}</div>
        </div>
        <div class="summary-card">
            <div class="card-label">Total Settlements Received</div>
            <div class="card-value">${formatCurrency(totalReceived)}</div>
        </div>
        <div class="summary-card highlight">
            <div class="card-label">Net Outstanding Balance</div>
            <div class="card-value" style="color: #b45309;">${formatCurrency(totalOutstanding)}</div>
        </div>
        `
        : `
        <div class="summary-card">
            <div class="card-label">Total Customer Invoiced</div>
            <div class="card-value">${formatCurrency(totalInvoice)}</div>
        </div>
        <div class="summary-card">
            <div class="card-label">Total Distributor Cost</div>
            <div class="card-value">${formatCurrency(totalVendorCost)}</div>
        </div>
        <div class="summary-card">
            <div class="card-label">Partner Margin (Your Profit)</div>
            <div class="card-value" style="color: #6366f1;">${formatCurrency(totalPartnerMargin)}</div>
        </div>
        <div class="summary-card">
            <div class="card-label">Total Payouts to codescreen.in</div>
            <div class="card-value">${formatCurrency(totalReceived)}</div>
        </div>
        <div class="summary-card highlight">
            <div class="card-label">Net Outstanding Balance</div>
            <div class="card-value" style="color: #b45309;">${formatCurrency(totalOutstanding)}</div>
        </div>
        `;

    const tableHeadersHtml = mode === 'internal'
        ? `
        <tr>
            <th align="left">Order ID</th>
            <th align="left">Order Date</th>
            <th align="left">Customer Name</th>
            <th align="right">Invoice Total</th>
            <th align="right">Gross Profit</th>
            <th align="right">Initial Payout</th>
            <th align="right">GST Recovery</th>
            <th align="right">TDS Share</th>
            <th align="right">Remaining Due</th>
        </tr>
        `
        : `
        <tr>
            <th align="left">Order ID</th>
            <th align="left">Order Date</th>
            <th align="left">Customer Name</th>
            <th align="right">Invoice Total</th>
            <th align="right">Distributor Cost</th>
            <th align="right">Partner Margin</th>
            <th align="right">Settlements Paid</th>
            <th align="right">Remaining Due</th>
        </tr>
        `;

    const tableSummaryRowHtml = mode === 'internal'
        ? `
        <tr class="summary-row">
            <td colspan="3">TOTAL</td>
            <td align="right">${formatCurrency(totalInvoice)}</td>
            <td align="right" style="color: #16a34a;">${formatCurrency(totalGrossProfit)}</td>
            <td align="right">${formatCurrency(totalInitialReceived)}</td>
            <td align="right">${formatCurrency(totalGstReceived)}</td>
            <td align="right">${formatCurrency(totalTdsReceived)}</td>
            <td align="right" style="color: #b45309;">${formatCurrency(totalOutstanding)}</td>
        </tr>
        `
        : `
        <tr class="summary-row">
            <td colspan="3">TOTAL</td>
            <td align="right">${formatCurrency(totalInvoice)}</td>
            <td align="right">${formatCurrency(totalVendorCost)}</td>
            <td align="right" style="color: #6366f1;">${formatCurrency(totalPartnerMargin)}</td>
            <td align="right">${formatCurrency(totalReceived)}</td>
            <td align="right" style="color: #b45309;">${formatCurrency(totalOutstanding)}</td>
        </tr>
        `;

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>${titleText}</title>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            color: #1e293b;
            background: #ffffff;
            margin: 30px;
            font-size: 14px;
            line-height: 1.5;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 15px;
            margin-bottom: 25px;
        }
        .logo-box h1 {
            margin: 0;
            font-size: 24px;
            color: #0f172a;
            font-weight: 700;
        }
        .logo-box span {
            font-size: 12px;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 1px;
        }
        .meta-box {
            text-align: right;
            font-size: 13px;
        }
        .meta-box div {
            margin-bottom: 4px;
        }
        .summary-title {
            font-size: 18px;
            font-weight: 600;
            color: #0f172a;
            margin-bottom: 15px;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 5px;
        }
        .grid-summary {
            display: grid;
            grid-template-columns: repeat(${mode === 'internal' ? 4 : 5}, 1fr);
            gap: 15px;
            margin-bottom: 30px;
        }
        .summary-card {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 15px;
        }
        .summary-card.highlight {
            background: #fef3c7;
            border-color: #f59e0b;
        }
        .card-label {
            font-size: 11px;
            color: #64748b;
            text-transform: uppercase;
            font-weight: 600;
            margin-bottom: 6px;
        }
        .card-value {
            font-size: 18px;
            font-weight: 700;
            color: #0f172a;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 25px;
        }
        th {
            background-color: #0f172a;
            color: #ffffff;
            font-weight: 600;
            padding: 10px 12px;
            font-size: 12px;
            text-transform: uppercase;
        }
        td {
            padding: 10px 12px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 13px;
        }
        tr:nth-child(even) td {
            background-color: #f8fafc;
        }
        .summary-row {
            font-weight: 700;
            background-color: #f1f5f9 !important;
        }
        .summary-row td {
            border-top: 1.5px solid #0f172a;
            border-bottom: 1.5px solid #0f172a;
        }
        .order-detail-section {
            margin-top: 35px;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 20px;
            background-color: #ffffff;
            page-break-inside: avoid;
        }
        .order-detail-section h3 {
            margin-top: 0;
            margin-bottom: 12px;
            font-size: 15px;
            color: #0f172a;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 6px;
        }
        .detail-table th {
            background-color: #334155;
        }
        .detail-table td {
            font-size: 12px;
            padding: 8px 12px;
        }
        .footer-note {
            margin-top: 40px;
            text-align: center;
            font-size: 11px;
            color: #94a3b8;
            border-top: 1px solid #e2e8f0;
            padding-top: 15px;
        }
        @media print {
            body {
                margin: 20px;
                font-size: 12px;
            }
            .grid-summary {
                gap: 10px;
            }
            .summary-card {
                padding: 10px;
            }
            .card-value {
                font-size: 15px;
            }
            .order-detail-section {
                padding: 15px;
                margin-top: 25px;
            }
            .no-print {
                display: none !important;
            }
        }
    </style>
</head>
<body>
    <div class="no-print" style="margin-bottom: 20px; background: #f1f5f9; padding: 12px; border-radius: 6px; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-weight: 500; font-size: 13px;">Print Preview Mode - Reconciled copy for ${mode === 'internal' ? 'Internal Reseller' : 'GST Billing Partner'}.</span>
        <button onclick="window.print()" style="background: #0f172a; color: white; border: none; padding: 8px 16px; border-radius: 4px; font-weight: 600; cursor: pointer;">🖨 Print / Save as PDF</button>
    </div>

    <div class="header">
        <div class="logo-box">
            <h1>codescreen.in</h1>
            <span>M365 Reseller Settlement Report (${mode === 'internal' ? 'Internal Copy' : 'GST Partner Verification Copy'})</span>
        </div>
        <div class="meta-box">
            <div><strong>Statement Date:</strong> ${dateStr}</div>
            <div><strong>GST Partner:</strong> ${partnerName}</div>
            <div><strong>Reseller (Ourselves):</strong> codescreen.in</div>
        </div>
    </div>

    <div class="summary-title">Statement Summary Totals</div>
    <div class="grid-summary">
        ${summaryCardsHtml}
    </div>

    <div class="summary-title" style="color: #b45309; margin-top: 25px;">Outstanding Pending Balances (Due from GST Partner to codescreen.in)</div>
    <div class="grid-summary" style="margin-bottom: 35px; grid-template-columns: repeat(4, 1fr);">
        <div class="summary-card" style="border-left: 4px solid #fbbf24; background: #fffbeb; border-top: 1px solid #fde68a; border-right: 1px solid #fde68a; border-bottom: 1px solid #fde68a;">
            <div class="card-label" style="color: #d97706;">Pending Initial Payout (Day-1 Cash)</div>
            <div class="card-value" style="color: #b45309;">${formatCurrency(totalPendingInitialPayout)}</div>
        </div>
        <div class="summary-card" style="border-left: 4px solid #3b82f6; background: #eff6ff; border-top: 1px solid #bfdbfe; border-right: 1px solid #bfdbfe; border-bottom: 1px solid #bfdbfe;">
            <div class="card-label" style="color: #2563eb;">Pending GST Recovery (Holds)</div>
            <div class="card-value" style="color: #1d4ed8;">${formatCurrency(totalPendingGst)}</div>
        </div>
        <div class="summary-card" style="border-left: 4px solid #8b5cf6; background: #f5f3ff; border-top: 1px solid #ddd6fe; border-right: 1px solid #ddd6fe; border-bottom: 1px solid #ddd6fe;">
            <div class="card-label" style="color: #7c3aed;">Pending TDS Recovery</div>
            <div class="card-value" style="color: #6d28d9;">${formatCurrency(totalTdsAmount - totalTdsReceived)}</div>
        </div>
        <div class="summary-card" style="border-left: 4px solid #10b981; background: #ecfdf5; border-top: 1px solid #a7f3d0; border-right: 1px solid #a7f3d0; border-bottom: 1px solid #a7f3d0;">
            <div class="card-label" style="color: #059669;">Utilizable GST Credit (sitting with partner)</div>
            <div class="card-value" style="color: #047857;">${formatCurrency(totalUtilizableGst)}</div>
        </div>
    </div>

    <div class="summary-title">Orders Reconciled in this Statement</div>
    <table>
        <thead>
            ${tableHeadersHtml}
        </thead>
        <tbody>
            ${orderRowsHtml}
            ${tableSummaryRowHtml}
        </tbody>
    </table>

    <div class="summary-title" style="margin-top: 40px; page-break-before: always;">Detailed Order Product & Service Rollups</div>
    ${detailBreakdownsHtml}

    <div class="footer-note">
        Generated electronically from M365 Reseller Profit & Tax Tracker. Confidentially prepared for ${partnerName} by codescreen.in.
    </div>
</body>
</html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
}

// ==========================================
// Email Copy Modal & Clipboard functionality
// ==========================================
window.generateEmailForSelected = function() {
    const chks = document.querySelectorAll('.order-select-chk:checked');
    const selectedIds = Array.from(chks).map(chk => chk.dataset.id);
    
    if (selectedIds.length === 0) {
        alert("Please select at least one order to generate an email template.");
        return;
    }
    
    const partnerInput = document.getElementById('print-partner-name');
    const partnerName = partnerInput ? (partnerInput.value.trim() || 'GST Partner') : 'GST Partner';
    const dateStr = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
    
    const selectedOrders = database.orders.filter(o => selectedIds.includes(o.orderId));
    
    let totalInvoice = 0;
    let totalVendorCost = 0;
    let totalPartnerMargin = 0;
    let totalReceived = 0;
    let totalOutstanding = 0;
    let totalPendingInitialPayout = 0;
    let totalGstHold = 0;
    let totalGstReceived = 0;
    let totalTdsAmount = 0;
    let totalTdsReceived = 0;
    let totalUtilizableGst = 0;
    let totalPendingGst = 0;
    
    selectedOrders.forEach(o => {
        const calc = calculateOrderDetails(o);
        
        totalInvoice += calc.totalInvoiceValue;
        totalVendorCost += calc.vendorTotalCost;
        totalPartnerMargin += calc.partnerMargin;
        totalReceived += calc.totalReceived;
        totalOutstanding += calc.partnerPending;
        
        const initRec = o.settlement?.initialReceived || 0;
        const gstRec = o.settlement?.gstReceived || 0;
        const tdsRec = o.settlement?.tdsReceived || 0;
        
        totalGstReceived += gstRec;
        totalTdsReceived += tdsRec;
        totalTdsAmount += calc.tdsAmount;
        totalGstHold += calc.gstHold;
        
        const isGstPaid = o.gstLedger?.status === 'Received';
        totalPendingGst += (isGstPaid ? 0 : calc.gstHold) + (calc.gstHold - gstRec);
        
        const orderPendingInitial = Math.max(0, calc.immediateRealizedProfit - initRec);
        totalPendingInitialPayout += orderPendingInitial;
        
        const orderRemainingGst = Math.max(0, calc.totalGst - gstRec);
        totalUtilizableGst += orderRemainingGst;
    });
    
    const orderListStr = selectedOrders.map(o => `  - ${o.orderId} (${o.customerName})`).join('\n');
    const subject = `M365 Order Settlement & Reconciliation - ${partnerName} - ${dateStr}`;
    
    const body = `Dear Team,

Please find attached the M365 Reseller Settlement PDF statement for the following orders:
${orderListStr}

Here is a summary of the financial details for your verification:

- Total Customer Invoiced: ${formatCurrency(totalInvoice)}
- Total Distributor Cost: ${formatCurrency(totalVendorCost)}
- Partner Margin (Your Profit Share): ${formatCurrency(totalPartnerMargin)}
- Total Settlements Paid to codescreen.in: ${formatCurrency(totalReceived)}

Outstanding Pending Balances (Due from ${partnerName} to codescreen.in):
----------------------------------------------------------------------
1. Pending Initial Payout (Day-1 Cash): ${formatCurrency(totalPendingInitialPayout)}
2. Pending GST Recovery (Holds): ${formatCurrency(totalPendingGst)}
3. Pending TDS Recovery: ${formatCurrency(totalTdsAmount - totalTdsReceived)}
----------------------------------------------------------------------
Utilizable GST Credit (sitting with partner): ${formatCurrency(totalUtilizableGst)}
Net Outstanding Balance (Net Due): ${formatCurrency(totalOutstanding)}

Please review the attached statement details. If you have any questions or find any discrepancies, please let us know. Otherwise, please process the pending payouts.

Best regards,
codescreen.in Reseller Team`;
    
    document.getElementById('email-subject').value = subject;
    document.getElementById('email-body').value = body;
    
    const emailModal = document.getElementById('email-modal');
    if (emailModal) {
        emailModal.classList.add('active');
    }
};

window.closeEmailModal = function() {
    const emailModal = document.getElementById('email-modal');
    if (emailModal) {
        emailModal.classList.remove('active');
    }
};

window.copyTextToClipboard = function(elementId, buttonEl) {
    const el = document.getElementById(elementId);
    if (!el) return;
    
    el.select();
    el.setSelectionRange(0, 99999);
    
    navigator.clipboard.writeText(el.value).then(() => {
        const originalText = buttonEl.innerHTML;
        buttonEl.innerHTML = "✅ Copied!";
        buttonEl.style.backgroundColor = "var(--success)";
        buttonEl.style.color = "white";
        setTimeout(() => {
            buttonEl.innerHTML = originalText;
            buttonEl.style.backgroundColor = "";
            buttonEl.style.color = "";
        }, 2000);
    }).catch(err => {
        console.error('Failed to copy: ', err);
        alert('Failed to copy automatically. Please select text and copy manually.');
    });
};
