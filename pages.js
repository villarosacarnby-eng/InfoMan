/* =========================================================
   Hope, Inc. ERP - pages.js
   The logic for each screen after sign-in. Every page has
   <body data-page="..."> and the matching function below runs.
   ========================================================= */
(() => {
  'use strict';
  const H = window.Hope;
  const { $, $$, esc, money, pad, fmtDate, fmtDateTime, todayISO, sb, can, isAdmin, isSuper, toast, openModal, confirmDialog, friendly, pill, stampHtml, tick, createCrud, state, ROLE_LABEL } = H;
  const params = new URLSearchParams(location.search);
  const pages = {};

  /* ---------- shared helpers ---------- */
  async function loadOptions() {
    const [c, e, p] = await Promise.all([
      sb.from('customer_options').select('*').order('customer_number'),
      sb.from('employee_options').select('*').order('employee_number'),
      sb.from('product_options').select('*').order('product_code'),
    ]);
    const customers = c.data || [], employees = e.data || [], products = p.data || [];
    return {
      customers, employees, products,
      cMap: new Map(customers.map((x) => [x.id, x])),
      eMap: new Map(employees.map((x) => [x.id, x])),
      pMap: new Map(products.map((x) => [x.id, x])),
    };
  }
  const custName = (o, id) => (o.cMap.get(id) ? o.cMap.get(id).customer_name : '\u2014');
  const empName = (o, id) => { const e = o.eMap.get(id); return e ? `${e.first_name} ${e.last_name}` : '\u2014'; };
  const prodLabel = (p) => (p ? `${p.product_code} \u00B7 ${p.description}` : '\u2014');

  // current / next price from a list of price rows
  function priceInfo(prices) {
    const t = todayISO();
    const act = (prices || []).filter((p) => p.status === 'active');
    const cur = act.filter((p) => p.effective_date <= t).sort((a, b) => b.effective_date.localeCompare(a.effective_date))[0] || null;
    const next = act.filter((p) => p.effective_date > t).sort((a, b) => a.effective_date.localeCompare(b.effective_date))[0] || null;
    return { cur, next };
  }
  const noAccess = (text) => { const n = $('#noAccess'); if (n) { n.hidden = false; if (text) $('#noAccessText').textContent = text; } const m = $('#mainArea'); if (m) m.hidden = true; };

  /* =========================================================
     DASHBOARD
     ========================================================= */
  pages.dashboard = async () => {
    const admin = isAdmin();
    $('#dashTitle').textContent = admin ? 'Business overview' : 'Your workspace';
    document.querySelector('.crumb').textContent = 'Workspace / ' + (admin ? 'Business overview' : 'Your workspace');
    $('#userNotice').hidden = admin;
    if (!can('sales.add')) $('#newSaleBtn').hidden = true;

    // quick actions
    const quick = [];
    if (can('sales.add')) quick.push('<a class="btn btn-primary" href="sale-form.html">+ New sale</a>');
    if (can('customers.add')) quick.push('<a class="btn btn-outline" href="customers.html?add=1">+ Customer</a>');
    $('#quickButtons').innerHTML = quick.join('') || '<span class="muted">No quick actions are available for your account yet.</span>';
    const links = [];
    if (admin) links.push('<a href="users.html">Manage users \u2192</a>', '<a href="customers.html?filter=inactive">Review inactive records \u2192</a>');
    if (isSuper()) links.push('<a href="settings.html">System settings \u2192</a>');
    $('#quickLinks').innerHTML = links.join('');

    // numbers
    const { data: stats } = await sb.rpc('dashboard_stats');
    if (stats) {
      $('#statCustomers').textContent = stats.customers;
      $('#statProducts').textContent = stats.products;
      $('#statSales').textContent = stats.sales;
      $('#statRevenue').textContent = money(stats.revenue);
    }

    // recent sales
    const opts = await loadOptions();
    const { data: sales } = await sb.from('sales').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(5);
    $('#dashHead').innerHTML = `<tr><th>Transaction</th><th>Sales date</th><th>Customer</th><th>Employee</th><th>Total</th>${admin ? '<th>Status</th><th>Stamp</th>' : ''}<th>Actions</th></tr>`;
    const cols = admin ? 9 : 6;
    $('#dashBody').innerHTML = sales && sales.length
      ? sales.map((s) => `<tr><td>${esc(s.transaction_number)}</td><td>${fmtDate(s.sales_date)}</td><td>${esc(custName(opts, s.customer_id))}</td><td>${esc(empName(opts, s.employee_id))}</td><td>${money(s.total)}</td>${admin ? `<td>${pill(s.status)}</td><td>${stampHtml(s)}</td>` : ''}<td><div class="acts"><a class="act" href="sale-details.html?id=${s.id}">View</a></div></td></tr>`).join('')
      : `<tr><td class="tbl-empty" colspan="${cols}">No records yet. Records will appear after data is added.</td></tr>`;
    $('#dashCount').textContent = sales && sales.length ? `Latest ${sales.length} sale${sales.length > 1 ? 's' : ''}` : 'No records';

    // recent activity (latest changes to sales and customers)
    const [a1, a2] = await Promise.all([
      sb.from('sales').select('transaction_number, updated_at, updated_by_name').order('updated_at', { ascending: false }).limit(5),
      sb.from('customers').select('customer_name, updated_at, updated_by_name').order('updated_at', { ascending: false }).limit(5),
    ]);
    const items = [
      ...(a1.data || []).map((x) => ({ t: x.updated_at, by: x.updated_by_name, text: `Sale ${x.transaction_number}` })),
      ...(a2.data || []).map((x) => ({ t: x.updated_at, by: x.updated_by_name, text: `Customer ${x.customer_name}` })),
    ].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 6);
    $('#activity').innerHTML = items.length
      ? items.map((i) => `<li><span>${esc(i.text)}${admin ? ` <small>by ${esc(i.by || 'System')}</small>` : ''}</span><small>${fmtDateTime(i.t)}</small></li>`).join('')
      : '<li class="empty">No activity yet.</li>';
  };

  /* =========================================================
     CUSTOMERS
     ========================================================= */
  pages.customers = () => {
    createCrud({
      table: 'customers', singular: 'customer', prefix: 'customers',
      columns: [
        { key: 'customer_number', label: 'Customer number' },
        { key: 'customer_name', label: 'Customer name' },
        { key: 'address', label: 'Address' },
        { key: 'payment_terms', label: 'Payment terms' },
        { key: 'status', label: 'Status', type: 'status', adminOnly: true },
        { key: 'stamp', label: 'Stamp', type: 'stamp', adminOnly: true },
      ],
      search: ['customer_number', 'customer_name', 'address'],
      fields: [
        { name: 'customer_number', label: 'Customer number', required: 'edit', placeholder: 'Leave blank to auto-generate' },
        { name: 'customer_name', label: 'Customer name', required: true },
        { name: 'address', label: 'Address', required: true },
        { name: 'payment_terms', label: 'Payment terms', type: 'select', options: ['Net 30', 'COD', 'Prepaid'], required: true, hint: 'Options: Net 30 \u00B7 COD \u00B7 Prepaid' },
      ],
      editSubtitle: (r) => r.customer_number,
      deleteText: 'This makes the customer inactive. Their sales history is kept. Only authorized administrators can restore inactive records.',
    });
  };

  /* =========================================================
     PRODUCTS
     ========================================================= */
  pages.products = () => {
    createCrud({
      table: 'products', singular: 'product', prefix: 'products',
      select: '*, product_prices(effective_date, unit_price, status)',
      columns: [
        { key: 'product_code', label: 'Product code' },
        { key: 'description', label: 'Description' },
        { key: 'unit', label: 'Unit' },
        { key: 'price', label: 'Current price', render: (r) => { const p = priceInfo(r.product_prices).cur; return p ? money(p.unit_price) : '\u2014'; } },
        { key: 'status', label: 'Status', type: 'status' },
        { key: 'stamp', label: 'Stamp', type: 'stamp' },
      ],
      search: ['product_code', 'description'],
      fields: [
        { name: 'product_code', label: 'Product code', required: true, half: true },
        { name: 'unit', label: 'Unit', type: 'select', required: true, half: true, options: ['Piece', 'Box', 'Pack', 'Set', 'Kilogram', 'Liter', 'Hour'] },
        { name: 'description', label: 'Description', required: true },
        { name: 'initial_price', label: 'Initial unit price', type: 'number', required: true, half: true, virtual: true, onlyAdd: true, min: 0.01 },
        { name: 'effective_date', label: 'Effective date', type: 'date', required: true, half: true, virtual: true, onlyAdd: true, default: todayISO() },
        { name: 'current_price', label: 'Current price', readOnly: true, virtual: true, onlyEdit: true, value: (r) => { const p = priceInfo(r.product_prices).cur; return p ? money(p.unit_price) : 'No current price'; } },
      ],
      prepare: async (payload, mode, row, values) => {
        if (mode === 'add' && !(Number(values.initial_price) > 0)) throw new Error('Initial unit price must be greater than zero.');
        return payload;
      },
      afterInsert: async (saved, values) => {
        const { error } = await sb.from('product_prices').insert({ product_id: saved.id, effective_date: values.effective_date, unit_price: values.initial_price });
        if (error) {
          await sb.from('products').update({ status: 'inactive' }).eq('id', saved.id);   // keep things tidy if the first price could not be saved
          throw error;
        }
      },
      rowActions: [{ label: 'Current price', href: (r) => `price-history.html?product=${r.id}` }],
      editSubtitle: (r) => r.product_code,
      deleteText: 'This makes the product inactive. Existing sales keep their product lines and prices.',
    });
  };

  /* =========================================================
     PRICE HISTORY (one product)
     ========================================================= */
  pages['price-history'] = async () => {
    const pid = params.get('product');
    const { data: product } = pid ? await sb.from('products').select('*').eq('id', pid).maybeSingle() : { data: null };
    if (!product) { noAccess('Choose a product from the Products page first, then open its Current price.'); return; }
    $('#phSub').textContent = `Products / Price history \u00B7 ${product.product_code} \u2014 ${product.description}`;

    async function cards() {
      const { data } = await sb.from('product_prices').select('*').eq('product_id', pid).eq('status', 'active');
      const { cur, next } = priceInfo(data);
      $('#curPrice').textContent = cur ? money(cur.unit_price) : '\u2014';
      $('#curNote').textContent = cur ? `Effective ${fmtDate(cur.effective_date)}` : 'No current price yet';
      $('#nextPrice').textContent = next ? money(next.unit_price) : '\u2014';
      $('#nextNote').textContent = next ? `Starts ${fmtDate(next.effective_date)}` : 'Not used in today\u2019s sales';
    }
    cards();

    createCrud({
      table: 'product_prices', singular: 'price', prefix: 'prices', hideTabs: true,
      base: (q) => q.eq('product_id', pid), order: ['effective_date', false],
      columns: [
        { key: 'effective_date', label: 'Effective date', render: (r) => fmtDate(r.effective_date) },
        { key: 'unit_price', label: 'Unit price', render: (r) => money(r.unit_price) },
        { key: 'pstatus', label: 'Status', render: (r) => `<span class="pill pill-${r.pstatus === 'Current' ? 'on' : r.pstatus === 'Scheduled' ? 'warn' : 'off'}">${r.pstatus}</span>` },
        { key: 'status', label: 'Record status', type: 'status' },
        { key: 'stamp', label: 'Stamp', type: 'stamp' },
      ],
      mapRows: async (rows) => {
        const { data } = await sb.from('product_prices').select('effective_date,unit_price,status').eq('product_id', pid);
        const cur = priceInfo(data).cur, t = todayISO();
        return rows.map((r) => ({ ...r, pstatus: r.status === 'inactive' ? 'Inactive' : r.effective_date > t ? 'Scheduled' : cur && r.effective_date === cur.effective_date ? 'Current' : 'Past' }));
      },
      fields: [
        { name: 'product_label', label: 'Product', readOnly: true, virtual: true, value: () => `${product.product_code} \u00B7 ${product.description}` },
        { name: 'effective_date', label: 'Effective date', type: 'date', required: true, half: true },
        { name: 'unit_price', label: 'Unit price', type: 'number', required: true, half: true, min: 0.01 },
      ],
      showStatus: false,
      defaults: () => ({ product_id: pid }),
      prepare: async (payload) => { if (!(Number(payload.unit_price) > 0)) throw new Error('Unit price must be greater than zero.'); return payload; },
      editSubtitle: (r) => `Effective ${fmtDate(r.effective_date)}`,
      deleteTitle: 'Delete price \u00B7 Authorized action',
      deleteText: 'Deleting a price makes it inactive. Current price is derived from the remaining active price history.',
      deleteLabel: 'Delete price',
      afterChange: cards,
    });
  };

  /* =========================================================
     HUMAN RESOURCES: Employees / Jobs / Departments
     ========================================================= */
  pages['hr-employees'] = () => {
    createCrud({
      table: 'employees', singular: 'employee', prefix: 'employees',
      columns: [
        { key: 'employee_number', label: 'Employee number' }, { key: 'first_name', label: 'First name' }, { key: 'last_name', label: 'Last name' },
        { key: 'gender', label: 'Gender' },
        { key: 'birth_date', label: 'Birth date', render: (r) => fmtDate(r.birth_date) },
        { key: 'hire_date', label: 'Hire date', render: (r) => fmtDate(r.hire_date) },
        { key: 'separation_date', label: 'Separation date', render: (r) => fmtDate(r.separation_date) },
        { key: 'status', label: 'Status', type: 'status' }, { key: 'stamp', label: 'Stamp', type: 'stamp' },
      ],
      search: ['employee_number', 'first_name', 'last_name'],
      fields: [
        { name: 'employee_number', label: 'Employee number', required: true },
        { name: 'first_name', label: 'First name', required: true, half: true },
        { name: 'last_name', label: 'Last name', required: true, half: true },
        { name: 'gender', label: 'Gender', type: 'select', options: ['Female', 'Male', 'Other'], half: true },
        { name: 'birth_date', label: 'Birth date', type: 'date', required: true, half: true },
        { name: 'hire_date', label: 'Hire date', type: 'date', required: true, half: true },
        { name: 'separation_date', label: 'Separation date', type: 'date', half: true },
      ],
      prepare: async (payload) => {
        if (payload.separation_date && payload.hire_date && payload.separation_date < payload.hire_date) throw new Error('Separation date cannot precede the hire date.');
        return payload;
      },
      rowActions: [{ label: 'Job history', href: (r) => `job-history.html?employee=${r.id}`, show: () => can('jobhistory.view') }],
      editSubtitle: (r) => `${r.employee_number} \u00B7 ${r.first_name} ${r.last_name}`,
    });
  };

  pages['hr-jobs'] = () => {
    createCrud({
      table: 'jobs', singular: 'job', prefix: 'jobs',
      columns: [
        { key: 'job_code', label: 'Job code' }, { key: 'job_description', label: 'Job description' },
        { key: 'status', label: 'Status', type: 'status' }, { key: 'stamp', label: 'Stamp', type: 'stamp' },
      ],
      search: ['job_code', 'job_description'],
      fields: [
        { name: 'job_code', label: 'Job code', required: true },
        { name: 'job_description', label: 'Job description', required: true },
      ],
      rowActions: [{ label: 'Job history', href: (r) => `job-history.html?job=${r.id}`, show: () => can('jobhistory.view') }],
      editSubtitle: (r) => r.job_code,
      deleteText: 'This makes the job inactive. Existing job histories are kept.',
    });
  };

  pages['hr-departments'] = () => {
    createCrud({
      table: 'departments', singular: 'department', prefix: 'departments',
      columns: [
        { key: 'department_code', label: 'Department code' }, { key: 'department_name', label: 'Department name' },
        { key: 'status', label: 'Status', type: 'status' }, { key: 'stamp', label: 'Stamp', type: 'stamp' },
      ],
      search: ['department_code', 'department_name'],
      fields: [
        { name: 'department_code', label: 'Department code', required: true },
        { name: 'department_name', label: 'Department name', required: true },
      ],
      editSubtitle: (r) => r.department_code,
      deleteText: 'This makes the department inactive. It stays linked to existing job histories but cannot be chosen for new assignments.',
    });
  };

  /* =========================================================
     JOB HISTORY
     Opened from Employees (?employee=ID) or from Jobs (?job=ID)
     ========================================================= */
  pages['job-history'] = async () => {
    if (!can('jobhistory.view')) { noAccess('Job History is a separately granted right. Ask a Superadmin to grant "View job history" to your account.'); return; }
    const employeeId = params.get('employee');
    const jobId = params.get('job');

    const [emps, jobs, depts] = await Promise.all([
      sb.from('employees').select('id, employee_number, first_name, last_name, status').order('employee_number'),
      sb.from('jobs').select('*').order('job_code'),
      sb.from('departments').select('*').order('department_code'),
    ]);
    const empList = emps.data || [], jobList = jobs.data || [], deptList = depts.data || [];
    const empLabel = (e) => (e ? `${e.employee_number} \u00B7 ${e.first_name} ${e.last_name}` : '');
    const jobLabel = (j) => `${j.job_code} \u2014 ${j.job_description}`;
    const deptLabel = (d) => `${d.department_code} \u2014 ${d.department_name}`;
    const chosen = empList.find((e) => e.id === employeeId) || null;
    const chosenJob = jobList.find((j) => j.id === jobId) || null;

    // employee picker
    $('#jhEmployee').innerHTML = `<option value="">Select an employee\u2026</option>${empList.map((e) => `<option value="${e.id}" ${e.id === employeeId ? 'selected' : ''}>${esc(empLabel(e))}</option>`).join('')}`;
    $('#jhEmployee').addEventListener('change', (e) => { location.search = e.target.value ? `?employee=${e.target.value}` : ''; });
    $('#jhTitle').textContent = chosen ? `${chosen.first_name} ${chosen.last_name}` : chosenJob ? `Assignments for ${chosenJob.job_code}` : '\u2014';
    $('#jhSub').textContent = chosen ? 'Human Resources / Employees / Job history' : chosenJob ? `Human Resources / Jobs / ${chosenJob.job_description}` : 'Select an employee to view job history.';

    async function summary() {
      if (!chosen) { $('#jhCurrent').textContent = chosenJob ? 'Showing every employee assigned to this job. Pick an employee above to see one person\u2019s history.' : 'No assignment data yet.'; return; }
      const { data } = await sb.from('job_history').select('*, job:jobs(job_code, job_description), department:departments(department_name)').eq('employee_id', chosen.id).eq('status', 'active');
      const cur = (data || []).filter((h) => h.effective_date <= todayISO()).sort((a, b) => b.effective_date.localeCompare(a.effective_date))[0];
      $('#jhCurrent').innerHTML = cur
        ? `<b>Current assignment:</b> ${esc(cur.job.job_code)} \u00B7 ${esc(cur.job.job_description)} \u2014 ${esc(cur.department.department_name)} \u00B7 ${money(cur.annual_salary)} / year (since ${fmtDate(cur.effective_date)})`
        : 'No assignment data yet.';
    }
    summary();

    const jobOptions = (row) => jobList.filter((j) => j.status === 'active' || (row && row.job_id === j.id)).map((j) => ({ value: j.id, label: jobLabel(j) }));
    const deptOptions = (row) => deptList.filter((d) => d.status === 'active' || (row && row.department_id === d.id)).map((d) => ({ value: d.id, label: deptLabel(d) }));

    const columns = [];
    if (!chosen) columns.push({ key: 'employee', label: 'Employee', render: (r) => (r.employee ? esc(`${r.employee.first_name} ${r.employee.last_name}`) : '\u2014') });
    columns.push(
      { key: 'effective_date', label: 'Effective date', render: (r) => fmtDate(r.effective_date) },
      { key: 'job', label: 'Job', render: (r) => (r.job ? esc(`${r.job.job_code} \u00B7 ${r.job.job_description}`) : '\u2014') },
      { key: 'department', label: 'Department', render: (r) => (r.department ? esc(r.department.department_name) : '\u2014') },
      { key: 'annual_salary', label: 'Salary / year', render: (r) => money(r.annual_salary) },
      { key: 'status', label: 'Status', type: 'status' },
      { key: 'stamp', label: 'Stamp', type: 'stamp' },
    );

    createCrud({
      table: 'job_history', singular: 'job history', prefix: 'jobhistory', hideTabs: true,
      select: '*, employee:employees(employee_number, first_name, last_name), job:jobs(job_code, job_description), department:departments(department_code, department_name)',
      shouldLoad: () => Boolean(chosen || chosenJob),
      promptText: 'Select an employee above to view their job history.',
      base: (q) => (chosen ? q.eq('employee_id', chosen.id) : q.eq('job_id', chosenJob.id)),
      order: ['effective_date', false],
      columns,
      canAdd: () => can('jobhistory.add'),
      fields: [
        {
          name: 'employee_id', label: 'Employee', type: 'select', required: true,
          readOnly: chosen ? true : 'edit',
          options: () => empList.filter((e) => e.status === 'active').map((e) => ({ value: e.id, label: empLabel(e) })),
          value: (row) => (row ? empLabel(empList.find((e) => e.id === row.employee_id)) : chosen ? empLabel(chosen) : ''),
        },
        { name: 'effective_date', label: 'Effective date', type: 'date', required: true },
        { name: 'job_id', label: 'Job', type: 'select', required: true, options: (row) => jobOptions(row), default: chosenJob ? chosenJob.id : '' },
        { name: 'department_id', label: 'Department', type: 'select', required: true, options: (row) => deptOptions(row) },
        { name: 'annual_salary', label: 'Annual salary (PHP)', type: 'number', required: true, min: 0.01 },
      ],
      showStatus: false,
      defaults: () => (chosen ? { employee_id: chosen.id } : {}),
      prepare: async (payload) => { if (!(Number(payload.annual_salary) > 0)) throw new Error('Annual salary must be greater than zero.'); return payload; },
      editSubtitle: (r) => `Effective ${fmtDate(r.effective_date)}`,
      deleteText: 'Delete is a soft deletion. Historical records remain available to authorized administrators with Status and Stamp.',
      afterChange: summary,
    });
  };

  /* =========================================================
     SALES list
     ========================================================= */
  pages.sales = async () => {
    const o = await loadOptions();
    createCrud({
      table: 'sales', singular: 'sale', prefix: 'sales', addHref: 'sale-form.html',
      columns: [
        { key: 'transaction_number', label: 'Transaction number' },
        { key: 'sales_date', label: 'Sales date', render: (r) => fmtDate(r.sales_date) },
        { key: 'customer', label: 'Customer', render: (r) => esc(custName(o, r.customer_id)) },
        { key: 'employee', label: 'Employee', render: (r) => esc(empName(o, r.employee_id)) },
        { key: 'total', label: 'Total', render: (r) => money(r.total) },
        { key: 'status', label: 'Status', type: 'status', adminOnly: true },
        { key: 'stamp', label: 'Stamp', type: 'stamp', adminOnly: true },
      ],
      search: ['transaction_number'],
      applySearch: async (q, s) => {
        const ids = o.customers.filter((c) => c.customer_name.toLowerCase().includes(s.toLowerCase())).map((c) => c.id);
        const parts = [`transaction_number.ilike.%${s}%`];
        if (ids.length) parts.push(`customer_id.in.(${ids.join(',')})`);
        return q.or(parts.join(','));
      },
      rowActions: [
        { label: 'View', href: (r) => `sale-details.html?id=${r.id}` },
        { label: 'Edit', href: (r) => `sale-form.html?id=${r.id}`, show: (r) => r.status !== 'inactive' && can('sales.edit') && can('sales.edit_details') },
      ],
      deleteText: 'This makes the sale inactive. Its transaction number is never reused. Only authorized administrators can restore it.',
    });
  };

  /* =========================================================
     NEW SALE / EDIT SALE
     ========================================================= */
  pages['sale-form'] = async () => {
    const saleId = params.get('id');
    const editing = Boolean(saleId);
    if (editing ? !(can('sales.edit') && can('sales.edit_details')) : !can('sales.add')) {
      noAccess(editing ? 'Editing requires the Edit Sale and Edit Sale Details rights.' : 'You do not have the right to add sales. Ask an administrator to grant "Add sales".');
      return;
    }
    $('#saleTitle').textContent = editing ? 'Edit sale' : 'New sale';
    $('#saleSub').textContent = editing ? 'Update the sale. The transaction number stays the same and totals are recalculated.' : 'Enter sale information and add product lines to begin.';
    document.querySelector('.crumb').textContent = 'Workspace / ' + (editing ? 'Edit sale' : 'New sale');
    if (isAdmin()) $('#backLink').hidden = false; else if (!editing) $('#backLink').hidden = false;

    const o = await loadOptions();
    const { data: priceRows } = await sb.from('product_prices').select('product_id, effective_date, unit_price').eq('status', 'active');
    const priceOn = (pid, date) => {
      const list = (priceRows || []).filter((p) => p.product_id === pid && p.effective_date <= date).sort((a, b) => b.effective_date.localeCompare(a.effective_date));
      return list.length ? Number(list[0].unit_price) : null;
    };

    let sale = null;
    let lines = [{ id: null, product_id: '', quantity: '' }];
    if (editing) {
      const [s, l] = await Promise.all([
        sb.from('sales').select('*').eq('id', saleId).maybeSingle(),
        sb.from('sale_details').select('*').eq('sale_id', saleId).order('created_at'),
      ]);
      sale = s.data;
      if (!sale) { noAccess('This sale could not be found.'); return; }
      lines = (l.data || []).map((x) => ({ id: x.id, product_id: x.product_id, quantity: x.quantity }));
      if (!lines.length) lines = [{ id: null, product_id: '', quantity: '' }];
    }
    $('#saleTxn').value = sale ? sale.transaction_number : 'Auto-generated';
    $('#saleDate').value = sale ? sale.sales_date : todayISO();

    const usedCust = sale ? sale.customer_id : null, usedEmp = sale ? sale.employee_id : null;
    $('#saleCustomer').innerHTML = `<option value=""></option>${o.customers.filter((c) => c.status === 'active' || c.id === usedCust).map((c) => `<option value="${c.id}" ${c.id === usedCust ? 'selected' : ''}>${esc(c.customer_number)} \u00B7 ${esc(c.customer_name)}</option>`).join('')}`;
    $('#saleEmployee').innerHTML = `<option value=""></option>${o.employees.filter((e) => e.status === 'active' || e.id === usedEmp).map((e) => `<option value="${e.id}" ${e.id === usedEmp ? 'selected' : ''}>${esc(e.employee_number)} \u00B7 ${esc(e.first_name)} ${esc(e.last_name)}</option>`).join('')}`;

    const usedProducts = new Set(lines.map((l) => l.product_id));
    const prodOptions = o.products.filter((p) => p.status === 'active' || usedProducts.has(p.id));
    const box = $('#lines');

    function lineHtml(l, i) {
      return `<div class="line" data-i="${i}">
        <div class="field"><label>Product *</label><select class="inp" data-k="product_id"><option value=""></option>${prodOptions.map((p) => `<option value="${p.id}" ${p.id === l.product_id ? 'selected' : ''}>${esc(prodLabel(p))}</option>`).join('')}</select></div>
        <div class="field"><label>Quantity *</label><input class="inp" data-k="quantity" type="number" min="1" step="1" value="${esc(l.quantity)}"></div>
        <div class="field"><label>Unit price \u00B7 Read only</label><input class="inp" data-k="price" readonly tabindex="-1"></div>
        <div class="field"><label>Line total \u00B7 Computed \u00B7 Read only</label><input class="inp" data-k="total" readonly tabindex="-1"></div>
        <button type="button" class="btn btn-outline" data-remove>Remove line</button>
      </div>`;
    }
    function recompute() {
      const date = $('#saleDate').value || todayISO();
      let grand = 0, any = false;
      $$('.line', box).forEach((row) => {
        const l = lines[Number(row.dataset.i)];
        const price = l.product_id ? priceOn(l.product_id, date) : null;
        const qty = Number(l.quantity);
        $('[data-k=price]', row).value = price === null ? (l.product_id ? 'No active price' : '') : money(price);
        const total = price !== null && qty > 0 ? price * qty : null;
        $('[data-k=total]', row).value = total === null ? '' : money(total);
        if (total !== null) { grand += total; any = true; }
      });
      $('#grandTotal').textContent = any ? money(grand) : '\u2014';
      $('#totalNote').textContent = any ? 'Totals are saved from the product lines when you press Save sale.' : 'Totals will be calculated after product lines are entered.';
    }
    function drawLines() { box.innerHTML = lines.map(lineHtml).join(''); recompute(); }
    drawLines();

    box.addEventListener('input', (e) => {
      const row = e.target.closest('.line'); if (!row || !e.target.dataset.k) return;
      lines[Number(row.dataset.i)][e.target.dataset.k] = e.target.value;
      recompute();
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove]'); if (!b) return;
      const i = Number(b.closest('.line').dataset.i);
      if (lines[i].id && !can('sales.delete_details')) { toast('Removing a saved line requires the Delete Sale Details right.', 'error'); return; }
      if (lines.length === 1) lines = [{ id: null, product_id: '', quantity: '' }]; else lines.splice(i, 1);
      drawLines();
    });
    $('#addLine').addEventListener('click', () => { lines.push({ id: null, product_id: '', quantity: '' }); drawLines(); });
    $('#saleDate').addEventListener('input', recompute);
    $('#cancelSale').href = editing ? `sale-details.html?id=${saleId}` : (isAdmin() ? 'sales.html' : 'dashboard.html');

    $('#saleForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#formError'); err.textContent = '';
      const date = $('#saleDate').value, cust = $('#saleCustomer').value, emp = $('#saleEmployee').value;
      if (!date) { err.textContent = 'Choose a sales date.'; return; }
      if (!cust) { err.textContent = 'Choose a customer.'; return; }
      if (!emp) { err.textContent = 'Choose an employee.'; return; }
      for (const l of lines) {
        if (!l.product_id) { err.textContent = 'Every product line needs a product.'; return; }
        if (!(Number(l.quantity) >= 1) || !Number.isInteger(Number(l.quantity))) { err.textContent = 'Quantity must be a whole number of 1 or more.'; return; }
        if (priceOn(l.product_id, date) === null) { err.textContent = `${prodLabel(o.pMap.get(l.product_id))} has no active price on ${fmtDate(date)}.`; return; }
      }
      const btn = $('#saveSale'); btn.disabled = true;
      const { data, error } = await sb.rpc('save_sale', {
        p_id: saleId || null, p_customer: cust, p_employee: emp, p_date: date,
        p_lines: lines.map((l) => ({ id: l.id, product_id: l.product_id, quantity: Number(l.quantity) })),
      });
      if (error) { err.textContent = friendly(error); btn.disabled = false; return; }
      location.href = `sale-details.html?id=${data}`;
    });
  };

  /* =========================================================
     SALE DETAILS
     ========================================================= */
  pages['sale-details'] = async () => {
    const id = params.get('id');
    const backTo = 'sales.html';
    $('#sdBack').href = backTo;
    if (!id) { $('#sdState').textContent = 'No sale selected. Details will appear after a transaction is saved.'; return; }
    const o = await loadOptions();
    const [s, l] = await Promise.all([
      sb.from('sales').select('*').eq('id', id).maybeSingle(),
      sb.from('sale_details').select('*').eq('sale_id', id).order('created_at'),
    ]);
    const sale = s.data;
    if (!sale) { $('#sdState').textContent = 'This sale could not be found, or you do not have access to it.'; return; }
    $('#sdState').textContent = sale.status === 'inactive' ? 'This sale is inactive (deleted). Only authorized administrators can restore it.' : `Transaction ${sale.transaction_number}`;
    $('#sdTxn').value = sale.transaction_number;
    $('#sdDate').value = fmtDate(sale.sales_date);
    $('#sdCustomer').value = custName(o, sale.customer_id);
    $('#sdEmployee').value = empName(o, sale.employee_id);
    const lines = l.data || [];
    $('#sdLines').innerHTML = lines.length
      ? lines.map((x) => `<tr><td>${esc(prodLabel(o.pMap.get(x.product_id)))}</td><td>${x.quantity}</td><td>${money(x.unit_price)}</td><td>${money(x.line_total)}</td></tr>`).join('')
      : '<tr><td class="tbl-empty" colspan="4">No records yet. Records will appear after data is added.</td></tr>';
    $('#sdTotal').textContent = lines.length ? money(sale.total) : '\u2014';
    const canEdit = sale.status === 'active' && can('sales.edit') && can('sales.edit_details');
    $('#sdEdit').hidden = !canEdit;
    $('#sdEdit').href = `sale-form.html?id=${id}`;
  };

  /* =========================================================
     REPORTS
     ========================================================= */
  pages.reports = async () => {
    if (!can('reports.view')) { noAccess('Reports become available according to the signed-in account\u2019s permissions. Ask an administrator to grant "View reports".'); return; }
    const o = await loadOptions();
    let generated = false;
    const fmtMoney = money;

    async function run() {
      const type = $('#reportType').value;
      const from = $('#fromDate').value, to = $('#toDate').value;
      const n = Math.max(1, Math.min(1000, Number($('#topN').value) || 10));
      const err = $('#reportError'); err.textContent = '';
      if (from && to && from > to) { err.textContent = 'The "From date" cannot be after the "To date".'; return; }
      let q = sb.from('sales').select('*').eq('status', 'active').limit(5000);
      if (from) q = q.gte('sales_date', from);
      if (to) q = q.lte('sales_date', to);
      const { data, error } = await q;
      if (error) { err.textContent = friendly(error); return; }
      const sales = data || [];
      const grand = sales.reduce((a, s) => a + Number(s.total), 0);
      const share = (v) => (grand ? `${((v / grand) * 100).toFixed(1)}%` : '0.0%');
      let head, body, shownTotal;

      if (type === 'top-sales') {
        const top = [...sales].sort((a, b) => Number(b.total) - Number(a.total)).slice(0, n);
        head = ['Rank', 'Transaction', 'Sales date', 'Customer', 'Employee', 'Total', 'Share of total'];
        body = top.map((s, i) => [i + 1, s.transaction_number, fmtDate(s.sales_date), custName(o, s.customer_id), empName(o, s.employee_id), fmtMoney(s.total), share(Number(s.total))]);
        shownTotal = top.reduce((a, s) => a + Number(s.total), 0);
        $('#rpTitle').textContent = 'Top Sales';
      } else {
        const by = new Map();
        sales.forEach((s) => { const r = by.get(s.customer_id) || { id: s.customer_id, count: 0, revenue: 0 }; r.count++; r.revenue += Number(s.total); by.set(s.customer_id, r); });
        const top = [...by.values()].sort((a, b) => b.revenue - a.revenue).slice(0, n);
        head = ['Rank', 'Customer number', 'Customer name', 'Transactions', 'Revenue', 'Share of total'];
        body = top.map((r, i) => { const c = o.cMap.get(r.id); return [i + 1, c ? c.customer_number : '\u2014', c ? c.customer_name : '\u2014', r.count, fmtMoney(r.revenue), share(r.revenue)]; });
        shownTotal = top.reduce((a, r) => a + r.revenue, 0);
        $('#rpTitle').textContent = 'Top Customers';
      }
      generated = true;
      $('#rpHead').innerHTML = `<tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>`;
      $('#rpBody').innerHTML = body.length
        ? body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')
        : `<tr><td class="tbl-empty" colspan="${head.length}">No records yet. Records will appear after data is added.</td></tr>`;
      $('#rpTotal').textContent = body.length ? fmtMoney(shownTotal) : '\u2014';
      $('#rpMeta').textContent = `${from ? 'From ' + fmtDate(from) : 'From the beginning'} \u00B7 ${to ? 'To ' + fmtDate(to) : 'To today'} \u00B7 Top ${n}`;
      $('#rpStatus').textContent = `Generated ${fmtDateTime(new Date().toISOString())}`;
      $('#rpNote').textContent = 'Reports are read only. Totals are calculated from active transactions.';
    }

    $('#viewBtn').addEventListener('click', run);
    const printIt = () => { if (!generated) { toast('Press "View Report" first.', 'error'); return; } window.print(); };
    ['printBtn', 'printBtn2'].forEach((id) => $('#' + id).addEventListener('click', printIt));
    ['pdfBtn', 'pdfBtn2'].forEach((id) => $('#' + id).addEventListener('click', () => { toast('In the print window, choose "Save as PDF" as the destination.'); printIt(); }));
  };

  /* =========================================================
     USER MANAGEMENT
     ========================================================= */
  const USER_RIGHTS = [
    ['customers.add', 'Add customers'], ['customers.edit', 'Edit customers'], ['customers.delete', 'Delete customers'],
    ['sales.add', 'Add sales'], ['sales.edit', 'Edit sales'], ['sales.edit_details', 'Edit sale details'], ['sales.delete', 'Delete sales'], ['sales.delete_details', 'Delete sale details'],
    ['reports.view', 'View reports'],
  ];
  const ADMIN_RIGHTS = [
    ['jobhistory.view', 'View job history'], ['jobhistory.add', 'Add job history'], ['jobhistory.edit', 'Edit job history'], ['jobhistory.delete', 'Delete job history'],
    ['prices.delete', 'Delete product prices'], ['records.restore', 'Restore inactive records'],
  ];

  pages.users = async () => {
    const sup = isSuper();
    const select = $('#rightsAccount');
    const content = $('#rightsContent');
    const empty = $('#rightsEmpty');
    const save = $('#rightsSave');
    const errorBox = $('#rightsError');
    const employeeSelect = $('#employeeLinkSelect');
    const employeeSave = $('#employeeLinkSave');
    const employeeStatus = $('#employeeLinkStatus');
    const me = state.profile.id;
    let selected = null;
    let initial = new Set();
    const accountById = new Map();
    const allInputs = () => $$('[data-right], [data-module]', content);
    const actionInputs = () => $$('[data-right]', content);
    const moduleInputs = () => $$('[data-module]', content);
    const moduleCodes = { customers: 'module.customers', products: 'module.products', hr: 'module.hr', sales: 'module.sales', reports: 'module.reports' };
    const moduleForRight = {
      'customers.add':'customers','customers.edit':'customers','customers.delete':'customers',
      'products.add':'products','products.edit':'products','products.delete':'products','prices.add':'products','prices.edit':'products','prices.delete':'products',
      'jobs.add':'hr','jobs.edit':'hr','jobs.delete':'hr','departments.add':'hr','departments.edit':'hr','departments.delete':'hr',
      'employees.add':'hr','employees.edit':'hr','employees.delete':'hr','jobhistory.view':'hr','jobhistory.add':'hr','jobhistory.edit':'hr','jobhistory.delete':'hr',
      'sales.add':'sales','sales.edit':'sales','sales.delete':'sales','sales.view_details':'sales','sales.add_details':'sales','sales.edit_details':'sales','sales.delete_details':'sales',
      'reports.top_customers':'reports','reports.product_master':'reports','reports.top_products':'reports','reports.active_employees':'reports','reports.all_employees':'reports','reports.employee_job_history':'reports','reports.top_sales':'reports'
    };
    const syncModules = () => {
      moduleInputs().forEach((m) => {
        const actions = actionInputs().filter((a) => moduleForRight[a.dataset.right] === m.dataset.module);
        m.checked = actions.some((a) => a.checked);
        m.indeterminate = actions.some((a) => a.checked) && actions.some((a) => !a.checked);
      });
      save.disabled = !selected;
    };
    const applyRights = (rights) => {
      const set = new Set(rights || []);
      allInputs().forEach((i) => {
        const code = i.dataset.right || moduleCodes[i.dataset.module];
        i.checked = set.has(code);
        i.indeterminate = false;
      });
      syncModules();
    };
    const loadRights = async (id) => {
      selected = id || null;
      const account = accountById.get(selected);
      const adminOnlyRights = new Set(['prices.delete','jobhistory.view','jobhistory.add','jobhistory.edit','jobhistory.delete','records.restore']);
      content.querySelectorAll('[data-right]').forEach((input) => {
        const label = input.closest('label');
        if (label) label.hidden = account && account.role === 'admin' && !adminOnlyRights.has(input.dataset.right);
      });
      content.querySelectorAll('[data-module]').forEach((input) => {
        const label = input.closest('label');
        if (label) label.hidden = Boolean(account && account.role === 'admin');
      });
      content.querySelectorAll('.rights-group').forEach((group) => {
        group.hidden = ![...group.querySelectorAll('[data-right]')].some((i) => !i.closest('label').hidden);
      });
      errorBox.textContent = '';
      content.hidden = !selected;
      empty.hidden = Boolean(selected);
      save.disabled = !selected;
      if (!selected) return;
      const { data, error } = await sb.from('user_rights').select('right_code').eq('user_id', selected);
      if (error) { errorBox.textContent = friendly(error); return; }
      initial = new Set((data || []).map((r) => r.right_code));
      applyRights(initial);
    };
    const { data: accounts, error } = await sb.from('profiles')
      .select('id, first_name, last_name, email, role, account_status, employee_id')
      .in('role', sup ? ['admin','user'] : ['user'])
      .order('first_name', { ascending: true });
    if (error) { select.innerHTML = '<option value="">Could not load accounts</option>'; errorBox.textContent = friendly(error); return; }
    (accounts || []).forEach((a) => accountById.set(a.id, a));
    select.innerHTML = '<option value="">Select an account…</option>' + (accounts || []).map((a) =>
      `<option value="${a.id}">${esc(`${a.first_name} ${a.last_name}`.trim() || a.email)} · ${ROLE_LABEL[a.role]} · ${esc(a.email)}</option>`
    ).join('');
    if (!(accounts || []).length) { select.innerHTML = '<option value="">No eligible accounts found</option>'; }
    const { data: employeeRows, error: employeeError } = await sb.from('employee_options')
      .select('id, employee_number, first_name, last_name, status').order('employee_number');
    const employees = employeeRows || [];
    const linkedEmployeeIds = new Set((accounts || []).map((a) => a.employee_id).filter(Boolean));
    const renderEmployeeChoices = (account) => {
      if (!account) { employeeSelect.innerHTML = '<option value="">Select an account first</option>'; employeeSelect.disabled = true; employeeSave.disabled = true; employeeStatus.textContent = 'Select an account to view its employee link.'; return; }
      const currentId = account.employee_id || '';
      employeeSelect.innerHTML = '<option value="">Not linked</option>' + employees
        .filter((e) => e.status === 'active' || e.id === currentId)
        .filter((e) => !linkedEmployeeIds.has(e.id) || e.id === currentId)
        .map((e) => `<option value="${e.id}">${esc(e.employee_number)} · ${esc(e.first_name)} ${esc(e.last_name)}${e.status === 'inactive' ? ' (Inactive)' : ''}</option>`).join('');
      employeeSelect.value = currentId; employeeSelect.disabled = Boolean(employeeError); employeeSave.disabled = Boolean(employeeError);
      employeeStatus.textContent = employeeError ? `Could not load employees: ${friendly(employeeError)}` : currentId ? 'This account is linked to an employee.' : 'This account is not linked to an employee yet.';
    };
    renderEmployeeChoices(null);
    select.addEventListener('change', () => { loadRights(select.value); renderEmployeeChoices(accountById.get(select.value)); });
    employeeSave.addEventListener('click', async () => {
      const account = accountById.get(select.value);
      if (!account) return;
      const nextEmployeeId = employeeSelect.value || null;
      if (nextEmployeeId === (account.employee_id || null)) { employeeStatus.textContent = 'No changes to save.'; return; }
      employeeSave.disabled = true; employeeStatus.textContent = 'Saving employee link…';
      const { error: linkError } = await sb.from('profiles').update({ employee_id: nextEmployeeId }).eq('id', account.id);
      if (linkError) { employeeStatus.textContent = friendly(linkError); employeeSave.disabled = false; return; }
      if (account.employee_id) linkedEmployeeIds.delete(account.employee_id);
      if (nextEmployeeId) linkedEmployeeIds.add(nextEmployeeId);
      account.employee_id = nextEmployeeId;
      renderEmployeeChoices(account);
      employeeStatus.textContent = nextEmployeeId ? 'Employee account link saved.' : 'Employee link removed.';
      toast('Employee account link saved.');
    });
    moduleInputs().forEach((m) => m.addEventListener('change', () => {
      actionInputs().filter((a) => moduleForRight[a.dataset.right] === m.dataset.module).forEach((a) => { a.checked = m.checked; });
      syncModules();
    }));
    actionInputs().forEach((a) => a.addEventListener('change', syncModules));
    $('#rightsSelectAll').addEventListener('click', () => { actionInputs().forEach((a) => a.checked = true); syncModules(); });
    $('#rightsSelectNone').addEventListener('click', () => { actionInputs().forEach((a) => a.checked = false); syncModules(); });
    $('#rightsCancel').addEventListener('click', () => { if (select.value) loadRights(select.value); else location.href = 'dashboard.html'; });
    save.addEventListener('click', async () => {
      if (!selected) return;
      save.disabled = true; errorBox.textContent = '';
      const want = new Set();
      moduleInputs().forEach((m) => { if (m.checked || m.indeterminate) want.add(moduleCodes[m.dataset.module]); });
      actionInputs().forEach((a) => { if (a.checked) want.add(a.dataset.right); });
      const add = [...want].filter((c) => !initial.has(c)).map((right_code) => ({ user_id: selected, right_code, granted_by: me }));
      const remove = [...initial].filter((c) => !want.has(c));
      if (remove.length) {
        const r = await sb.from('user_rights').delete().eq('user_id', selected).in('right_code', remove);
        if (r.error) { errorBox.textContent = friendly(r.error); save.disabled = false; return; }
      }
      if (add.length) {
        const r = await sb.from('user_rights').upsert(add, { onConflict: 'user_id,right_code' });
        if (r.error) { errorBox.textContent = friendly(r.error); save.disabled = false; return; }
      }
      initial = want;
      toast('User rights saved successfully.');
      syncModules();
    });
    $('#rightsCancel').addEventListener('click', () => { if (!select.value) location.href = 'dashboard.html'; });
  };

  pages.settings = async () => {
    const form = $('#settingsForm');
    const fields = {
      org_name: $('#orgName'), business_address: $('#businessAddress'), contact_email: $('#contactEmail'),
      currency: $('#currency'), date_display: $('#dateDisplay'), timezone: $('#timezone'),
      min_password_length: $('#passwordLength'), session_timeout: $('#sessionTimeout'),
      require_complex_password: $('#requireComplex'), prevent_blocked_signin: $('#preventBlocked')
    };
    const defaults = {
      org_name: 'Hope, Inc. ERP', business_address: '', contact_email: '', currency: 'PHP',
      date_display: 'DD MMM YYYY', timezone: 'Asia/Manila', min_password_length: 8,
      session_timeout: 30, require_complex_password: true, prevent_blocked_signin: true
    };
    const { data, error } = await sb.from('workspace_settings').select('*').eq('id', 1).maybeSingle();
    const values = data || defaults;
    Object.entries(fields).forEach(([key, el]) => { if (el.type === 'checkbox') el.checked = Boolean(values[key]); else el.value = String(values[key] ?? defaults[key]); });
    $('#settingsChangedBy').textContent = data ? (data.updated_by_name || 'Superadmin') : '—';
    $('#settingsChangedAt').textContent = data && data.updated_at ? fmtDateTime(data.updated_at) : 'No settings saved yet';
    $('#discardSettings').addEventListener('click', (e) => {
      e.preventDefault();
      Object.entries(fields).forEach(([key, el]) => { if (el.type === 'checkbox') el.checked = Boolean(values[key]); else el.value = String(values[key] ?? defaults[key]); });
      $('#settingsError').textContent = '';
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = { id: 1 };
      Object.entries(fields).forEach(([key, el]) => { payload[key] = el.type === 'checkbox' ? el.checked : (['min_password_length','session_timeout'].includes(key) ? Number(el.value) : el.value.trim()); });
      $('#settingsError').textContent = '';
      $('#saveSettings').disabled = true;
      const { data: saved, error: saveError } = await sb.from('workspace_settings').upsert(payload, { onConflict: 'id' }).select().single();
      $('#saveSettings').disabled = false;
      if (saveError) { $('#settingsError').textContent = friendly(saveError); return; }
      Object.assign(values, saved);
      $('#settingsChangedBy').textContent = saved.updated_by_name || 'Superadmin';
      $('#settingsChangedAt').textContent = fmtDateTime(saved.updated_at);
      toast('System settings saved.');
    });
    if (error && error.code !== 'PGRST116') $('#settingsError').textContent = friendly(error);
  };

  /* ---------- start ---------- */

  /* =========================================================
     INSTRUCTOR DATA ADAPTER
     Business data is read from the instructor's original
     tables. No records are copied into the newer app tables.
     ========================================================= */
  const I = {
    async rows(table, order, ascending=true) {
      let q = sb.from(table).select('*');
      if (order) q = q.order(order, { ascending });
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    async active(table, order) { return this.rows(table + '_active', order); },
    async all() {
      const names = ['customer','employee','product','sales','salesdetail','pricehist','department','job','jobhistory'];
      const out = {};
      await Promise.all(names.map(async n => { out[n] = await this.active(n, ({customer:'custno',employee:'empno',product:'prodcode',sales:'salesdate',salesdetail:'transno',pricehist:'effdate',department:'deptcode',job:'jobcode',jobhistory:'effdate'})[n]); }));
      return out;
    },
    price(productCode, date, prices) {
      const rows = prices.filter(x => x.prodcode === productCode && x.effdate <= date).sort((a,b)=>b.effdate.localeCompare(a.effdate));
      return rows.length ? Number(rows[0].unitprice) : 0;
    },
    total(sale, details, prices) {
      return details.filter(d => d.transno === sale.transno).reduce((sum,d)=>sum + Number(d.quantity||0)*this.price(d.prodcode,sale.salesdate,prices),0);
    }
  };
  const readOnlyTable = (head, body, count, cols, rows, actions=[]) => {
    if (!head || !body) return;
    head.innerHTML = `<tr>${cols.map(c=>`<th>${c.label}</th>`).join('')}${actions.length?'<th>Actions</th>':''}</tr>`;
    body.innerHTML = rows.length ? rows.map(r=>`<tr>${cols.map(c=>`<td>${c.render?c.render(r):esc(r[c.key] ?? '—')}</td>`).join('')}${actions.length?`<td><div class="acts">${actions.map(a=>a(r)).join('')}</div></td>`:''}</tr>`).join('') : `<tr><td class="tbl-empty" colspan="${cols.length+(actions.length?1:0)}">No instructor records found.</td></tr>`;
    if(count) count.textContent = `${rows.length} instructor record${rows.length===1?'':'s'}`;
  };
  const disableCrudWrites = () => {
    const add=$('#crudAdd'); if(add){add.disabled=true;add.hidden=true;}
    const tabs=$('#crudTabs'); if(tabs) tabs.hidden=true;
    const search=$('#crudSearch'); if(search) search.placeholder='Search is available in the source data';
    ['crudPrev','crudNext'].forEach(id=>{const x=$('#'+id);if(x)x.hidden=true;});
  };
  const safeRun = async fn => { try { await fn(); } catch(e) { const b=$('#crudBody'); if(b)b.innerHTML=`<tr><td class="tbl-empty" colspan="10">Could not load instructor data: ${esc(friendly(e))}</td></tr>`; const st=$('#sdState'); if(st)st.textContent=friendly(e); const er=$('#reportError');if(er)er.textContent=friendly(e); } };

  pages.customers = async () => safeRun(async()=>{
    disableCrudWrites(); const rows=await I.active('customer','custno');
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[
      {key:'custno',label:'Customer number'},{key:'custname',label:'Customer name'},{key:'address',label:'Address'},{key:'payterm',label:'Payment terms'}
    ],rows);
  });
  pages.products = async () => safeRun(async()=>{
    disableCrudWrites(); const [rows,prices]=await Promise.all([I.active('product','prodcode'),I.active('pricehist','effdate')]);
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[
      {key:'prodcode',label:'Product code'}, {key:'description',label:'Description'}, {key:'unit',label:'Unit'},
      {key:'price',label:'Current price',render:r=>{const p=prices.filter(x=>x.prodcode===r.prodcode&&x.effdate<=todayISO()).sort((a,b)=>b.effdate.localeCompare(a.effdate))[0];return p?money(p.unitprice):'—';}}
    ],rows,[r=>`<a class="act" href="price-history.html?product=${encodeURIComponent(r.prodcode)}">Price history</a>`]);
  });
  pages['price-history'] = async () => safeRun(async()=>{
    const code=params.get('product'); const [products,prices]=await Promise.all([I.active('product','prodcode'),I.active('pricehist','effdate')]);
    const product=products.find(x=>x.prodcode===code); if(!product){noAccess('Select a product from Products to view its price history.');return;}
    if($('#phSub'))$('#phSub').textContent=`Products / Price history · ${product.prodcode} — ${product.description}`;
    const list=prices.filter(x=>x.prodcode===code).sort((a,b)=>b.effdate.localeCompare(a.effdate));
    const current=list.filter(x=>x.effdate<=todayISO())[0]; const next=list.filter(x=>x.effdate>todayISO()).slice(-1)[0];
    if($('#curPrice'))$('#curPrice').textContent=current?money(current.unitprice):'—';
    if($('#curNote'))$('#curNote').textContent=current?`Effective ${fmtDate(current.effdate)}`:'No current price';
    if($('#nextPrice'))$('#nextPrice').textContent=next?money(next.unitprice):'—';
    if($('#nextNote'))$('#nextNote').textContent=next?`Starts ${fmtDate(next.effdate)}`:'No scheduled price';
    disableCrudWrites();
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[
      {key:'effdate',label:'Effective date',render:r=>fmtDate(r.effdate)},{key:'unitprice',label:'Unit price',render:r=>money(r.unitprice)}
    ],list);
  });
  pages['hr-employees'] = async () => safeRun(async()=>{
    disableCrudWrites(); const rows=await I.active('employee','empno');
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[
      {key:'empno',label:'Employee number'},{key:'firstname',label:'First name'},{key:'lastname',label:'Last name'},{key:'gender',label:'Gender'},
      {key:'birthdate',label:'Birth date',render:r=>fmtDate(r.birthdate)},{key:'hiredate',label:'Hire date',render:r=>fmtDate(r.hiredate)},
      {key:'sepdate',label:'Separation date',render:r=>r.sepdate?fmtDate(r.sepdate):'—'}
    ],rows,[r=>`<a class="act" href="job-history.html?employee=${encodeURIComponent(r.empno)}">Job history</a>`]);
  });
  pages['hr-jobs'] = async () => safeRun(async()=>{
    disableCrudWrites(); const rows=await I.active('job','jobcode');
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[{key:'jobcode',label:'Job code'},{key:'jobdesc',label:'Job description'}],rows);
  });
  pages['hr-departments'] = async () => safeRun(async()=>{
    disableCrudWrites(); const rows=await I.active('department','deptcode');
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[{key:'deptcode',label:'Department code'},{key:'deptname',label:'Department name'}],rows);
  });
  pages['job-history'] = async () => safeRun(async()=>{
    if(!can('jobhistory.view')){noAccess('Job History requires the View job history permission.');return;}
    const [emps,jobs,depts,hist]=await Promise.all([I.active('employee','empno'),I.active('job','jobcode'),I.active('department','deptcode'),I.active('jobhistory','effdate')]);
    const empNo=params.get('employee'), jobCode=params.get('job');
    const emp=emps.find(e=>e.empno===empNo); const job=jobs.find(j=>j.jobcode===jobCode);
    const picker=$('#jhEmployee'); if(picker){picker.innerHTML=`<option value="">Select an employee…</option>`+emps.map(e=>`<option value="${esc(e.empno)}" ${e.empno===empNo?'selected':''}>${esc(e.empno)} · ${esc(e.firstname)} ${esc(e.lastname)}</option>`).join('');picker.addEventListener('change',e=>location.search=e.target.value?`?employee=${encodeURIComponent(e.target.value)}`:'');}
    if($('#jhTitle'))$('#jhTitle').textContent=emp?`${emp.firstname} ${emp.lastname}`:job?`Assignments for ${job.jobcode}`:'All job history';
    const rows=hist.filter(h=>(!empNo||h.empno===empNo)&&(!jobCode||h.jobcode===jobCode)).sort((a,b)=>b.effdate.localeCompare(a.effdate));
    const current=rows.find(h=>h.effdate<=todayISO()); const j=jobs.find(x=>x.jobcode===current?.jobcode),d=depts.find(x=>x.deptcode===current?.deptcode);
    if($('#jhCurrent'))$('#jhCurrent').textContent=current?`Current assignment: ${j?.jobdesc||current.jobcode} — ${d?.deptname||current.deptcode} · ${money(current.salary)} / year (since ${fmtDate(current.effdate)})`:'No current assignment data.';
    disableCrudWrites();
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[
      ...(!empNo?[{key:'employee',label:'Employee',render:r=>{const e=emps.find(x=>x.empno===r.empno);return e?`${e.empno} · ${e.firstname} ${e.lastname}`:r.empno;}}]:[]),
      {key:'effdate',label:'Effective date',render:r=>fmtDate(r.effdate)},
      {key:'jobcode',label:'Job',render:r=>{const x=jobs.find(j=>j.jobcode===r.jobcode);return x?`${x.jobcode} · ${x.jobdesc}`:r.jobcode;}},
      {key:'deptcode',label:'Department',render:r=>{const x=depts.find(d=>d.deptcode===r.deptcode);return x?`${x.deptcode} · ${x.deptname}`:r.deptcode;}},
      {key:'salary',label:'Salary / year',render:r=>money(r.salary)}
    ],rows);
  });
  pages.sales = async () => safeRun(async()=>{
    disableCrudWrites(); const [sales,customers,employees,details,prices]=await Promise.all([I.active('sales','salesdate',false),I.active('customer','custno'),I.active('employee','empno'),I.active('salesdetail','transno'),I.active('pricehist','effdate')]);
    const rows=sales.map(s=>({...s,total:I.total(s,details,prices),customer:customers.find(c=>c.custno===s.custno)?.custname||s.custno,employee:(()=>{const e=employees.find(e=>e.empno===s.empno);return e?`${e.firstname} ${e.lastname}`:s.empno;})()}));
    readOnlyTable($('#crudHead'),$('#crudBody'),$('#crudCount'),[
      {key:'transno',label:'Transaction number'},{key:'salesdate',label:'Sales date',render:r=>fmtDate(r.salesdate)},
      {key:'customer',label:'Customer'},{key:'employee',label:'Employee'},{key:'total',label:'Total',render:r=>money(r.total)}
    ],rows,[r=>`<a class="act" href="sale-details.html?id=${encodeURIComponent(r.transno)}">View</a>`]);
  });
  pages['sale-form'] = () => noAccess('The instructor dataset uses its original sales, salesdetail, and pricehist structures. Sale creation/editing is temporarily disabled in this compatibility version to prevent writing to the website-created tables or changing historical records.');
  pages['sale-details'] = async () => safeRun(async()=>{
    const transno=params.get('id'); $('#sdBack').href='sales.html';
    if(!transno){$('#sdState').textContent='No transaction selected.';return;}
    const [sales,customers,employees,products,details,prices]=await Promise.all([I.active('sales','salesdate'),I.active('customer','custno'),I.active('employee','empno'),I.active('product','prodcode'),I.active('salesdetail','transno'),I.active('pricehist','effdate')]);
    const sale=sales.find(s=>s.transno===transno); if(!sale){$('#sdState').textContent='Transaction not found in instructor sales table.';return;}
    const c=customers.find(x=>x.custno===sale.custno),e=employees.find(x=>x.empno===sale.empno);
    $('#sdState').textContent=`Instructor transaction ${sale.transno}`;$('#sdTxn').value=sale.transno;$('#sdDate').value=fmtDate(sale.salesdate);$('#sdCustomer').value=c?.custname||sale.custno;$('#sdEmployee').value=e?`${e.firstname} ${e.lastname}`:sale.empno;
    const lines=details.filter(d=>d.transno===transno);$('#sdLines').innerHTML=lines.length?lines.map(d=>{const p=products.find(x=>x.prodcode===d.prodcode);const price=I.price(d.prodcode,sale.salesdate,prices);return `<tr><td>${esc(p?`${p.prodcode} · ${p.description}`:d.prodcode)}</td><td>${esc(d.quantity)}</td><td>${money(price)}</td><td>${money(Number(d.quantity)*price)}</td></tr>`;}).join(''):'<tr><td class="tbl-empty" colspan="4">No detail rows found.</td></tr>';
    $('#sdTotal').textContent=money(I.total(sale,details,prices)); if($('#sdEdit'))$('#sdEdit').hidden=true;
  });
  pages.dashboard = async () => safeRun(async()=>{
    const [customers,products,sales,details,prices,employees]=await Promise.all([I.active('customer','custno'),I.active('product','prodcode'),I.active('sales','salesdate',false),I.active('salesdetail','transno'),I.active('pricehist','effdate'),I.active('employee','empno')]);
    const total=sales.reduce((a,s)=>a+I.total(s,details,prices),0);
    $('#statCustomers').textContent=customers.length;$('#statProducts').textContent=products.length;$('#statSales').textContent=sales.length;$('#statRevenue').textContent=money(total);
    $('#dashTitle').textContent=isAdmin()?'Business overview':'Your workspace';$('#userNotice').hidden=isAdmin();
    $('#newSaleBtn').hidden=true;$('#quickButtons').innerHTML='';$('#quickLinks').innerHTML=isAdmin()?'<a href="users.html">Manage users →</a>':'';
    const recent=sales.slice(0,5);$('#dashHead').innerHTML='<tr><th>Transaction</th><th>Sales date</th><th>Customer</th><th>Employee</th><th>Total</th><th>Actions</th></tr>';
    $('#dashBody').innerHTML=recent.length?recent.map(s=>{const c=customers.find(x=>x.custno===s.custno),e=employees.find(x=>x.empno===s.empno);return `<tr><td>${esc(s.transno)}</td><td>${fmtDate(s.salesdate)}</td><td>${esc(c?.custname||s.custno)}</td><td>${esc(e?`${e.firstname} ${e.lastname}`:s.empno)}</td><td>${money(I.total(s,details,prices))}</td><td><a class="act" href="sale-details.html?id=${encodeURIComponent(s.transno)}">View</a></td></tr>`;}).join(''):'<tr><td class="tbl-empty" colspan="6">No active sales found.</td></tr>';
    $('#dashCount').textContent=`Latest ${recent.length} sales`;
    $('#activity').innerHTML='<li class="empty">Instructor tables do not include the website activity-feed fields.</li>';
  });
  pages.reports = async () => safeRun(async()=>{
    if(!can('reports.view')){noAccess('Reports require the View reports permission.');return;}
    const [sales,customers,employees,details,prices]=await Promise.all([I.active('sales','salesdate',false),I.active('customer','custno'),I.active('employee','empno'),I.active('salesdetail','transno'),I.active('pricehist','effdate')]);
    let generated=false;
    const run=()=>{const type=$('#reportType').value,from=$('#fromDate').value,to=$('#toDate').value,n=Math.max(1,Math.min(1000,Number($('#topN').value)||10));if(from&&to&&from>to){$('#reportError').textContent='From date cannot be after To date.';return;}
      const filtered=sales.filter(s=>(!from||s.salesdate>=from)&&(!to||s.salesdate<=to)).map(s=>({...s,total:I.total(s,details,prices)}));const grand=filtered.reduce((a,s)=>a+s.total,0);let heads,rows,shown;
      if(type==='top-sales'){const top=[...filtered].sort((a,b)=>b.total-a.total).slice(0,n);heads=['Rank','Transaction','Sales date','Customer','Employee','Total','Share'];rows=top.map((s,i)=>{const c=customers.find(x=>x.custno===s.custno),e=employees.find(x=>x.empno===s.empno);return [i+1,s.transno,fmtDate(s.salesdate),c?.custname||s.custno,e?`${e.firstname} ${e.lastname}`:s.empno,money(s.total),grand?`${(s.total/grand*100).toFixed(1)}%`:'0.0%'];});shown=top.reduce((a,s)=>a+s.total,0);$('#rpTitle').textContent='Top Sales';}
      else {const map=new Map();filtered.forEach(s=>{const x=map.get(s.custno)||{code:s.custno,count:0,revenue:0};x.count++;x.revenue+=s.total;map.set(s.custno,x);});const top=[...map.values()].sort((a,b)=>b.revenue-a.revenue).slice(0,n);heads=['Rank','Customer number','Customer name','Transactions','Revenue','Share'];rows=top.map((x,i)=>[i+1,x.code,customers.find(c=>c.custno===x.code)?.custname||x.code,x.count,money(x.revenue),grand?`${(x.revenue/grand*100).toFixed(1)}%`:'0.0%']);shown=top.reduce((a,x)=>a+x.revenue,0);$('#rpTitle').textContent='Top Customers';}
      $('#rpHead').innerHTML=`<tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr>`;$('#rpBody').innerHTML=rows.length?rows.map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join(''):`<tr><td class="tbl-empty" colspan="${heads.length}">No matching instructor records.</td></tr>`;$('#rpTotal').textContent=money(shown);$('#rpMeta').textContent=`${from?`From ${fmtDate(from)}`:'From the beginning'} · ${to?`To ${fmtDate(to)}`:'To latest'} · Top ${n}`;$('#rpStatus').textContent=`Generated ${fmtDateTime(new Date().toISOString())}`;$('#rpNote').textContent='Read-only report. Sales totals are calculated using salesdetail quantities and the latest pricehist effective on or before each sales date.';generated=true;};
    $('#viewBtn').addEventListener('click',run);const print=()=>{if(!generated){toast('Press View Report first.','error');return;}window.print();};['printBtn','printBtn2'].forEach(id=>$('#'+id)?.addEventListener('click',print));['pdfBtn','pdfBtn2'].forEach(id=>$('#'+id)?.addEventListener('click',()=>{toast('Choose Save as PDF in the print window.');print();}));run();
  });

  const init = pages[document.body.dataset.page];
  if (init) H.boot(init);
})();
