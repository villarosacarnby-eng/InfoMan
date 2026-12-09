# Hope, Inc. ERP: setup guide

A website (HTML, CSS, JavaScript) connected to a **Supabase** database (PostgreSQL).

## What is in this folder

| File | What it does |
|---|---|
| `index.html` | Landing page |
| `login.html`, `register.html`, `forgot-password.html`, `reset-password.html` | Sign in, create account, forgot and reset password |
| `dashboard.html` | One page that shows the Superadmin, Admin or User view automatically |
| `customers.html`, `products.html`, `price-history.html` | Customers, Products, and a product's price history |
| `hr.html`, `hr-jobs.html`, `hr-departments.html`, `job-history.html` | Human Resources |
| `sales.html`, `sale-form.html`, `sale-details.html` | Sales list, New/Edit sale, Sale details |
| `reports.html`, `users.html`, `settings.html` | Reports, User Management, System Settings |
| `style.css` | All the styling |
| `config.js` | **Your Supabase address and key (you edit this)** |
| `core.js` | Connects to Supabase, checks who is signed in, builds the sidebar, and runs the table + add/edit pop-ups |
| `auth.js` | Logic for the sign in / register / forgot / reset pages |
| `pages.js` | Logic for every page after sign-in |
| `supabase-schema.sql` | **The database: tables, rules, security (you run this once)** |

---

## Step 1. Create a Supabase project
1. Go to **supabase.com** and sign up (free plan is fine).
2. Click **New project**. Give it a name (for example `hope-erp`), choose a database password (save it somewhere), and pick a region near you.
3. Wait about a minute until the project is ready.

## Step 2. Create the database
1. In your project, open **SQL Editor** (left menu) and click **New query**.
2. Open `supabase-schema.sql`, copy **everything**, paste it in, and click **Run**.
3. You should see "Success". Open **Table Editor** to see your tables (`customers`, `products`, `sales`, ...).

> The script is for a **new** project. If you need to start over, use the "TO START OVER" commands at the bottom of the file.

## Step 3. Connect the website to the database
1. In Supabase open **Project Settings, then API**. (You can also click the green **Connect** button at the top.)
2. Copy the **Project URL**, and the **anon public** key. (If your dashboard only shows a "publishable" key, use that. If the sign-in then fails with an "Invalid API key" error, tell me and I will update the library version.)
3. Open `config.js` and paste them in:
   ```js
   window.HOPE_CONFIG = {
     SUPABASE_URL: 'https://abcdxyz.supabase.co',
     SUPABASE_ANON_KEY: 'eyJhbGciOi...your key...',
   };
   ```
4. **Never** paste the `service_role` key into the website. It bypasses all security.

## Step 4. Tell Supabase where your website runs
1. Open **Authentication, then URL Configuration**.
2. Set **Site URL** to `http://127.0.0.1:5500` (the Live Server address in VS Code).
3. Under **Redirect URLs** click **Add URL** and add `http://127.0.0.1:5500/**`.
4. For easy testing: **Authentication, then Providers, then Email**, turn **off** "Confirm email". (Turn it back **on** before real use.)

## Step 5. Run the website
Open the folder in **VS Code**, right-click `index.html`, and choose **Open with Live Server**.
Do not double-click the file: sign-in emails and redirects need an `http://` address.

## Step 6. Make your first Superadmin
1. On the website, click **Register** and create your account (password: 12+ characters, with a number and a symbol).
2. In Supabase **SQL Editor**, run (with your own email):
   ```sql
   update public.profiles set role = 'superadmin' where email = 'you@example.com';
   ```
3. Sign out and sign in again. You now see the **Superadmin** workspace.

## Step 7. Create Admins and Users
* Everyone who registers starts as a **User**.
* **Superadmin** opens **User Management, then Edit** to change someone to **Admin** (or Superadmin).
* **Manage rights** (Superadmin and Admin) controls what each person may do:
  * **Users:** add / edit / delete customers, add / edit / delete sales and sale details, view reports.
  * **Admins:** have the everyday module rights automatically. A Superadmin separately grants: job history (view, add, edit, delete), delete product prices, restore inactive records.
* **Block** stops an account from signing in without deleting anything.

---

## How the connection works (the short version)
1. `config.js` holds your project address and public key.
2. `core.js` creates one connection: `sb = supabase.createClient(url, key)`.
3. The pages talk to the database through that connection, for example:
   ```js
   // read customers
   const { data } = await sb.from('customers').select('*').eq('status', 'active');
   // add a customer
   await sb.from('customers').insert({ customer_name: 'Acme', address: '1 Main St', payment_terms: 'Net 30' });
   // change one
   await sb.from('customers').update({ address: 'New address' }).eq('id', someId);
   ```
4. **Security lives in the database**, not in the buttons. `supabase-schema.sql` turns on *Row Level Security*, so even if someone edits the website code in their browser, Supabase still refuses what their role is not allowed to do. The `anon` key is safe to publish for that reason.
5. "Delete" never removes a row. It sets `status = 'inactive'`, so sales history stays intact. Each change is stamped with who and when.
6. Sale totals and unit prices are calculated **by the database** (triggers), so a total cannot be faked from the browser.

## Troubleshooting
| Problem | Fix |
|---|---|
| Yellow banner: "Supabase is not connected yet" | Fill in `config.js` (Step 3). |
| "Email not confirmed" or no sign-in email arrives | Turn off "Confirm email" while testing (Step 4), or check spam. |
| Free plan: "email rate limit exceeded" | Wait an hour, or turn off "Confirm email" while testing. |
| Sign-in works but lists are empty or "permission" errors | Make sure you ran **all** of `supabase-schema.sql` with no errors, and that your role is set (Step 6). |
| Password reset link opens the wrong page | Recheck the Redirect URL in Step 4. |
| A Job History / Delete Price button is missing for an Admin | These are separate rights. A Superadmin grants them in **Manage rights**. |
| Something else | Press F12, open the **Console** tab, and send me the red message. |

## Putting it online later
Upload the folder to Netlify, Vercel or GitHub Pages. Then add your new web address to **Authentication, then URL Configuration** (Site URL and Redirect URLs).

## Good to know
* Email addresses can only be changed in Supabase **Authentication, then Users**. The Edit User form shows the email read-only.
* Admin User Management opens the Manage User Rights workspace. Superadmin System Settings stores organization and security preferences in the `workspace_settings` table. Run `workspace-settings-migration.sql` in Supabase SQL Editor when upgrading an existing database.
* **Save as PDF** on Reports opens the browser print window. Choose **Save as PDF** as the destination.

## Instructor dataset compatibility update (December 8, 2026)

Business-data screens now read directly from the instructor's original Supabase tables and their `_active` views:

- `customer` / `customer_active`
- `employee` / `employee_active`
- `product` / `product_active`
- `sales` / `sales_active`
- `salesdetail` / `salesdetail_active`
- `pricehist` / `pricehist_active`
- `department` / `department_active`
- `job` / `job_active`
- `jobhistory` / `jobhistory_active`

Sales totals are calculated in the browser by joining `sales` to `salesdetail` and applying the most recent `pricehist.unitprice` whose `effdate` is on or before the sale's `salesdate`. No business data is copied into the newer app-created tables.

**Important limitation:** this compatibility update is read-only for instructor business records. Add/edit/delete actions for business records and sale creation are disabled so the app cannot accidentally write to the website-created tables or mutate instructor records using the wrong key/column structure. Login, profiles, permissions, and workspace settings remain separate app functions. Enable writes only after implementing and testing table-specific natural-key operations and confirming the instructor's intended business rules.
