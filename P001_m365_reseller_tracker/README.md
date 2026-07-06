# M365 Reseller Tracker - Core Logic & Deployment Guide

Welcome to the **M365 Reseller Tracker** documentation. This guide details the project structure, the core business logic formulas for profit and tax tracking, and instructions to run and deploy the application on a local server or cloud hosting environment.

---

## 1. Project Directory Structure

The project is structured as a lightweight, secure PHP Single Page Application (SPA) with a server-side JSON database:

```
cs-small-apps/P001_m365_reseller_tracker/
├── index.html          # Main HTML5 layout and dashboards
├── style.css           # Premium Slate design theme and responsive media queries
├── app.js              # Client-side routing, calculation engine, and API fetching
├── api.php             # Secure server-side gateway router (Auth, Load, Save, Logout)
├── config.php          # Server security configuration (App password, database path)
├── README.md           # This documentation guide
└── data/
    ├── database.json   # Server-side JSON database storage file
    └── .htaccess       # Apache directives blocking direct HTTP access to data
```

---

## 2. Core Business Logic & Calculations

The application operates on specific reseller rules tailored for Indian business workflows (GST & TDS tracking). Calculations are rolled up dynamically for each order based on its product line items:

### Input Variables (per Product Line Item)
- $Q$ = Quantity
- $P_{sell}$ = Customer Sell Price (Base)
- $P_{vendor}$ = Vendor Price (Distributor Cost)
- $M_{partner}$ = GST Partner Margin Add (Profit share paid to the billing partner)
- $TDS\%$ = TDS rate (default 10%)
- $GST\%$ = GST rate (default 18%)

---

### Core Formula References

#### 1. Invoiced Totals
- **Customer Sales (Base)** = $\sum (Q \times P_{sell})$
- **Customer GST (18%)** = $\sum (Q \times P_{sell} \times \frac{GST\%}{100})$
- **Invoice Total Value** = **Customer Sales (Base)** + **Customer GST**

#### 2. Cost Rollups
- **Vendor Base Cost** = $\sum (Q \times P_{vendor})$
- **Vendor GST (18%)** = $\sum (Q \times P_{vendor} \times \frac{GST\%}{100})$
- **Our Buy Price (Base)** = $P_{vendor} + M_{partner}$

#### 3. Profit & Payout Splits
- **Gross Profit (Ours)** = $\sum (Q \times (P_{sell} - \text{Our Buy Price (Base)}))$
- **Partner Margin (Their Profit)** = $\sum (Q \times M_{partner})$

#### 4. Tax Withholdings & Recovery Ledger
- **TDS Amount** = $\sum (Q \times P_{sell} \times \frac{TDS\%}{100})$
  - *Note*: Deducted by the client at the source (10%). Outstanding until ITR returns are reconciled next financial year.
- **GST Credit Hold (Setoff)** = **Vendor GST**
  - *Note*: Cash locked in input tax credit (ITC) return filings from your distributor/vendor.
- **Immediate Day-1 Cash Expected** = **Gross Profit (Ours)** - **TDS Amount** - **GST Credit Hold**
  - *Note*: The liquid cash payout expected on Day 1 of the transaction.
- **Future Recovery** = **TDS Amount** + **GST Credit Hold**

#### 5. GST Partner Credit Tracking
- **Customer GST (Output)** = $\sum (Q \times P_{sell} \times \frac{GST\%}{100})$ (Total GST paid by customer)
- **Vendor GST (Setoff)** = $\sum (Q \times P_{vendor} \times \frac{GST\%}{100})$ (Total GST paid to vendor)
- **Net GST Credit (Utilizable)** = **Customer GST** - **Vendor GST** (Realized credit sitting with partner that we can utilize in other purchases)
- **Remaining GST Credit Balance** = **Customer GST** - **GST Payout/Utilized** (Remaining GST credit due from the partner)

#### 6. Settlement Reconciliation
- **Total Received Till Date** = Initial Partner Payouts + GST Recoveries + TDS Recoveries
- **Total Expected Payout (Our Profit Share)** = **Gross Profit (Ours)** + **GST Credit Hold (Setoff)**
  - *Note*: GST setoff is considered our profit under this billing model.
- **Remaining Pending (Receivables)** = **Total Expected Payout (Our Profit Share)** - **Total Received Till Date**

#### 7. Recovery Countdown Alerts
- For pending GST or TDS recovery where an `Expected Date` is set:
  - **Countdown (Days)** = $\text{Expected Date} - \text{Today}$
  - Alerts trigger on the Dashboard when $\text{Countdown} \le 5$ days.

---

## 3. How to Run on a Local Server

Since the application uses PHP for server-side sessions and database writing, it must be run on a server rather than opened as a static file (i.e. `file:///` path in the browser).

### Option A: Using PHP's Built-in Web Server (Recommended)
If you have PHP installed on your machine, you can run the app directly from your terminal:

1. Open your terminal (PowerShell, Command Prompt, or Bash).
2. Navigate to the project root directory:
   ```bash
   cd d:\Projects\cs-small-apps\P001_m365_reseller_tracker
   ```
3. Start the PHP development server:
   ```bash
   php -S localhost:8080
   ```
4. Open your web browser and navigate to:
   ```
   http://localhost:8080
   ```

---

### Option B: Using XAMPP / WampServer (Local Apache Stack)
1. Install and open **XAMPP**.
2. Start the **Apache** module from the control panel.
3. Copy the entire `P001_m365_reseller_tracker/` folder into the server's public root directory:
   - For Windows XAMPP: `C:\xampp\htdocs\cs-small-apps\P001_m365_reseller_tracker\`
   - For Mac XAMPP: `/Applications/XAMPP/htdocs/cs-small-apps/P001_m365_reseller_tracker/`
4. Open your browser and navigate to:
   ```
   http://localhost/cs-small-apps/P001_m365_reseller_tracker/
   ```

---

## 4. Cloud Deployment & Security

When hosting this app on a live cloud server (such as Apache, cPanel, or Linux VPS):

### 1. Database Protection
The `/data` folder contains your sensitive financial data (`database.json`). 
- The [data/.htaccess](file:///d:/Projects/cs-small-apps/data/.htaccess) file contains directives blocking direct web requests. 
- If someone visits `http://yourdomain.com/data/database.json`, the server returns a `403 Forbidden` response.
- Only the local server-side script (`api.php`) has permission to read/write this file.

### 2. Password Access Configuration
The access password is set to `CSYS@1998` by default. You can change this securely:
1. Open [config.php](file:///d:/Projects/cs-small-apps/config.php) on the server.
2. Edit the password defined in the `APP_PASSWORD` constant:
   ```php
   define('APP_PASSWORD', 'YourNewSecurePasswordHere');
   ```
3. Save the file. The frontend login screen will immediately require the new password.

---

### 3. Printing & Sharing Reconciliation Statements

To generate statement reports or share reconciliation summaries with your GST Partner:

#### A. Printing / Saving PDFs
1. Open the **Master Order Book** tab.
2. Enter the partner's name in the `GST Partner Name` input box in the toolbar (e.g., `MMAL`).
3. To generate a statement, you can print a single order using the Actions buttons in its row, or select multiple orders and print them in bulk using the toolbar buttons:
   - **Print Selected (Us)**: Generates an internal copy containing all private gross profit margins and reseller profit shares.
   - **Print Selected (Partner)**: Generates a verification statement that hides private reseller gross profits. It focuses on Customer Invoices, Vendor Cost, Partner Commission Margins, and net outstanding due balances.
4. The print preview page opens with **codescreen.in** branding, a totals summary panel, dynamic pending breakdowns, and itemized line-item rollups.
5. Click **Print / Save as PDF** at the top of the preview window to save the PDF report.

#### B. Generating and Copying Email Templates
1. Check the checkboxes for the desired orders in the **Master Order Book** tab.
2. Ensure the partner's name is typed in the `GST Partner Name` field (defaults to "GST Partner").
3. Click the **📧 Email Copy** button in the toolbar.
4. A modal overlay opens showing a beautifully formatted email Subject and Body containing the calculated summaries and itemized breakdowns of selected orders.
5. Click **Copy** next to the subject or **📋 Copy Email Body** to write the contents directly to your clipboard. The copy buttons will display a green `✅ Copied!` success badge for 2 seconds.
6. Paste the subject and body directly into your email client to send along with the printed statement PDF.
