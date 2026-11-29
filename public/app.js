'use strict';

const views = {
    overview: ['Your money at a glance', 'See what came in, what went out, and what’s left.'],
    categories: ['Spending', 'See what you spent and how much is left in each budget.'],
    transactions: ['Activity', 'Review your transactions and proof of payment.'],
    receipts: ['Activity', 'Review your transactions and proof of payment.'],
    history: ['History', 'Revisit previous months and see how your spending changed.'],
    settings: ['Settings', 'Set your recurring income and the cash you started with.'],
    future: ['Savings', 'Explore what your balance could look like over time.'],
};
const originalCategoryNames = {
    food: 'Food',
    shopping: 'Shopping',
    home: 'Home',
    transport: 'Transport',
    bills: 'Bills',
    other: 'Other',
};

let dashboard;
let pending = false;
let activeView = 'overview';
let formats;
let activeAccount;
let sessionGeneration = 0;
const hosted = document.body.dataset.hosted === 'true';
const observer = hosted && /^\/observer\/?$/.test(location.pathname);

function t(key, values = {}) {
    if (window.moneyLocale) return window.moneyLocale.t(key, values);
    return key.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
}

function labelForCategory(category) {
    return originalCategoryNames[category.id] === category.name ? t(category.name) : category.name;
}

window.moneyCategoryName = labelForCategory;

function recordLabel(record, key) {
    return record.sample === true ? t(record[key]) : record[key];
}

function updateFormats() {
    const code = window.moneyLocale?.code();
    const locale = { en: 'en-US', fr: 'fr-FR', ar: 'ar' }[code] || code || 'en-US';
    const currency = { style: 'currency', currency: 'USD' };
    formats = {
        currency: new Intl.NumberFormat(locale, currency),
        wholeCurrency: new Intl.NumberFormat(locale, { ...currency, maximumFractionDigits: 0 }),
        signedCurrency: new Intl.NumberFormat(locale, { ...currency, signDisplay: 'exceptZero' }),
        signedWholeCurrency: new Intl.NumberFormat(locale, { ...currency, maximumFractionDigits: 0, signDisplay: 'exceptZero' }),
        decimal: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
        percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }),
        shortDate: new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }),
        fullDate: new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', year: 'numeric' }),
        fullMonth: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }),
        monthOnly: new Intl.DateTimeFormat(locale, { month: 'long' }),
    };
}

function byId(id) {
    return document.getElementById(id);
}

function makeElement(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
}

function setText(id, content) {
    byId(id).textContent = content;
}

function money(cents, signed = false) {
    if (!Number.isFinite(cents)) return '—';
    const whole = cents % 100 === 0;
    const format = signed ? (whole ? formats.signedWholeCurrency : formats.signedCurrency)
        : (whole ? formats.wholeCurrency : formats.currency);
    return window.moneyLocale.formatMoney(format, cents / 100);
}

function signedMoney(cents) {
    return money(cents, true);
}

function cents(value) {
    const match = String(value).trim().match(/^(-?)(\d*)(?:\.(\d{1,2}))?$/);
    if (!match || (!match[2] && !match[3])) throw new Error(t('Enter an amount with up to two decimal places.'));
    const total = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(total)) throw new Error(t('Enter a smaller amount.'));
    return match[1] ? -total : total;
}

function inputAmount(value) {
    return (value / 100).toFixed(2).replace(/\.00$/, '');
}

function localDate(value) {
    const [year, month, day = 1] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
}

function monthOffset(month, delta) {
    const [year, number] = month.split('-').map(Number);
    const date = new Date(year, number - 1 + delta, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function showText(container, message) {
    container.replaceChildren(makeElement('p', 'empty-state', message));
}

function monthInAddress() {
    return new URLSearchParams(location.search).get('month');
}

function todayLocal() {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${today.getFullYear()}-${month}-${day}`;
}

async function readApi(action, body, month) {
    if (observer && body !== undefined) throw new Error(t('The Observer view is read-only.'));
    const parameters = new URLSearchParams({ action, today: todayLocal() });
    if (month) parameters.set('month', month);

    const options = { headers: { Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin' };
    if (body !== undefined) {
        options.method = 'POST';
        options.headers['X-Money-Dashboard-Request'] = '1';
        if (body instanceof FormData) {
            options.body = body;
        } else {
            options.headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(body);
        }
    }

    const endpoint = hosted ? (observer ? '/api/money/observer' : '/api/money/user') : 'api.php';
    const requestGeneration = sessionGeneration;
    const response = await fetch(`${endpoint}?${parameters}`, options).catch(() => {
        throw new Error(t('The dashboard could not connect. Please try again.'));
    });
    if (hosted && response.status === 401 && requestGeneration === sessionGeneration) {
        window.moneySession?.expired();
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.report) {
        const message = result?.error?.message || result?.error || 'The dashboard could not connect. Please try again.';
        throw new Error(t(message));
    }
    return result;
}

function setMonthInAddress(month, today) {
    const url = new URL(location.href);
    if (month === today.slice(0, 7)) url.searchParams.delete('month');
    else url.searchParams.set('month', month);
    history.replaceState(null, '', url);
}

function icon(name) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    const use = document.createElementNS(namespace, 'use');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    use.setAttribute('href', `#ico-${name}`);
    svg.append(use);
    return svg;
}

function dot(color) {
    const element = makeElement('span', 'category-dot');
    element.style.backgroundColor = /^#[A-Fa-f\d]{6}$/.test(color) ? color : '#6c67d5';
    element.setAttribute('aria-hidden', 'true');
    return element;
}

function lineItem({ title, subtitle, amount, amountClass, symbol, actions }) {
    const row = makeElement('div', 'line-item');
    const main = makeElement('div', 'line-item-main');
    const text = makeElement('div', 'line-item-text');
    const side = makeElement('div', 'line-item-side');

    if (symbol) {
        const badge = makeElement('span', 'line-item-icon');
        badge.append(symbol);
        main.append(badge);
    }
    text.append(makeElement('strong', 'line-item-title', title));
    if (subtitle) text.append(makeElement('span', 'line-item-meta muted', subtitle));
    main.append(text);
    if (amount !== undefined) side.append(makeElement('strong', amountClass, amount));
    if (actions?.length) {
        const actionGroup = makeElement('div', 'line-item-actions');
        actionGroup.append(...actions);
        side.append(actionGroup);
    }
    row.append(main, side);
    return row;
}

function textButton(label, properties) {
    const button = makeElement('button', 'text-button', label);
    button.type = 'button';
    Object.assign(button.dataset, properties);
    return button;
}

function renderList(id, items, emptyMessage) {
    const container = byId(id);
    if (items.length) container.replaceChildren(...items);
    else showText(container, emptyMessage);
}

function switchView(view) {
    if (!Object.hasOwn(views, view) || (observer && ['future', 'settings'].includes(view))) return;
    activeView = view;
    updatePageHeading();

    document.querySelectorAll('[data-panel]').forEach(panel => {
        panel.hidden = panel.dataset.panel !== view;
    });
    document.querySelectorAll('[data-view]').forEach(button => {
        const active = button.dataset.view === view || (view === 'receipts' && button.hasAttribute('data-activity-home'));
        button.classList.toggle('is-active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    });
    byId('period-controls').hidden = view === 'history' || view === 'future';
    if (view === 'settings' && dashboard) renderSettings();
    closeMenu();
}

function updatePageHeading() {
    const [title, description] = observer && activeView === 'overview'
        ? ['Observer overview', 'Review your spending, cash flow, and account balances.']
        : views[activeView];
    setText('page-title', t(title));
    setText('page-description', t(description));
}

function renderPeriods() {
    const { report, today } = dashboard;
    const monthSelect = byId('month-select');
    monthSelect.replaceChildren(...report.months.map(month => new Option(formats.fullMonth.format(localDate(month)), month)));
    monthSelect.value = report.month;
    byId('previous-month').disabled = !report.months.includes(monthOffset(report.month, -1));
    byId('next-month').disabled = report.month >= today.slice(0, 7);
}

function renderMetrics() {
    const { report, today } = dashboard;
    const { cash, spent, income, cashFlow, netWorth, availableAfterBills, due } = report;
    setText('cash-value', money(cash));
    setText('cash-caption', due > 0
        ? t('{amount} after bills due by month end', { amount: money(availableAfterBills) })
        : t('Your cash across tracked months'));
    setText('spent-value', money(spent));
    setText('spent-caption', t('{month} spending', { month: formats.monthOnly.format(localDate(report.month)) }));
    setText('flow-value', signedMoney(cashFlow));
    setText('flow-caption', t('{income} in · {spent} out', { income: money(income), spent: money(spent) }));
    setText('worth-value', money(netWorth));
    setText('worth-caption', t('Cash and assets, minus what you owe'));
    if (report.month !== today.slice(0, 7)) {
        setText('cash-caption', due > 0
            ? t('Month-end cash · {amount} after bills', { amount: money(availableAfterBills) })
            : t('Closing balance for the month'));
    }
    const flowValue = byId('flow-value');
    flowValue.classList.toggle('money-negative', cashFlow < 0);
    flowValue.classList.toggle('money-positive', cashFlow > 0);
}

function renderSpendingChart() {
    const { report } = dashboard;
    const spending = report.categories.filter(category => category.spent > 0)
        .sort((first, second) => second.spent - first.spent);
    const ring = byId('spending-ring');
    const legend = [];
    const segments = [];
    let position = 0;

    for (const category of spending) {
        const portion = 100 * category.spent / report.spent;
        const color = dot(category.color);
        const end = Math.min(100, position + portion);
        segments.push(`${color.style.backgroundColor} ${position}% ${end}%`);
        position = end;

        const row = makeElement('div', 'legend-row');
        const name = labelForCategory(category);
        const label = makeElement('span', 'legend-name', name);
        const amount = makeElement('strong', 'legend-amount', money(category.spent));
        row.append(color, label, amount);
        row.title = t('{name} accounted for {share} of spending', { name, share: formats.percent.format(portion / 100) });
        legend.push(row);
    }

    if (segments.length) ring.style.setProperty('--ring', `conic-gradient(${segments.join(', ')})`);
    else ring.style.removeProperty('--ring');
    ring.setAttribute('aria-label', t('Total spent {amount}', { amount: money(report.spent) }));
    setText('ring-total', money(report.spent));
    renderList('chart-legend', legend, t(observer ? 'No spending recorded this month.' : 'Add an expense to see spending by category.'));
}

function renderWeeks() {
    const { weeks, topWeek, lastDate } = dashboard.report;
    const peak = topWeek?.spent || 0;
    const bars = weeks.filter(week => peak > 0 && week.start <= lastDate).map((week, index) => {
        const group = makeElement('div', 'week-bar-group');
        const track = makeElement('div', 'week-bar-track');
        const fill = makeElement('span', 'week-bar-fill');
        fill.style.height = `${peak ? 100 * week.spent / peak : 0}%`;
        group.classList.toggle('is-peak', week.start === topWeek?.start);
        group.title = `${formats.shortDate.format(localDate(week.start))}–${formats.shortDate.format(localDate(week.end))} · ${money(week.spent)}`;
        track.append(fill);
        group.append(
            makeElement('strong', 'week-bar-amount', money(week.spent)),
            track,
            makeElement('span', 'week-bar-label', t('Week {number}', { number: formats.decimal.format(index + 1) })),
        );
        return group;
    });
    byId('weekly-bars').replaceChildren(...bars);
    const topLabel = byId('top-week');
    if (topWeek) {
        const dates = `${formats.shortDate.format(localDate(topWeek.start))}–${formats.shortDate.format(localDate(topWeek.end))}`;
        topLabel.textContent = t('{dates} was your most expensive week at {amount}.', { dates, amount: money(peak) });
    } else {
        topLabel.textContent = t('No spending recorded this month.');
    }
}

function renderInsights() {
    const { averages, categories, insights } = dashboard.report;
    setText('average-day', money(averages.day));
    setText('average-week', money(averages.week));
    setText('average-month', money(averages.month));
    const destination = byId('insight-spotlight');
    const category = categories.find(item => item.id === insights.topCategoryId);
    if (category) {
        destination.textContent = t('{name} took the biggest share of your spending at {amount} ({share}).', {
            name: labelForCategory(category),
            amount: money(insights.topCategorySpent),
            share: formats.percent.format(insights.topCategoryShare / 100),
        });
    } else {
        destination.textContent = t('Your biggest spending category will appear here after your first expense.');
    }
}

function renderBudget(category, withActions) {
    const row = makeElement('div', 'budget-row');
    const heading = makeElement('div', 'budget-heading');
    const title = makeElement('strong', 'budget-title', labelForCategory(category));
    title.prepend(dot(category.color));
    heading.append(title);
    const amountLabel = category.budget ? `${money(category.spent)} / ${money(category.budget)}` : money(category.spent);
    heading.append(makeElement('strong', 'budget-amounts', amountLabel));
    row.append(heading);

    const committed = category.spent + category.owed;
    if (category.budget > 0) {
        const meter = makeElement('div', 'budget-meter');
        const fill = makeElement('span', 'budget-fill');
        const percent = Math.min(committed / category.budget * 100, 100);
        fill.style.width = `${percent}%`;
        fill.style.backgroundColor = dot(category.color).style.backgroundColor;
        row.classList.toggle('is-over-budget', committed > category.budget);
        meter.append(fill);
        row.append(meter);
    }

    const footer = makeElement('div', 'budget-footer');
    const labels = [];
    if (category.budget > 0) {
        if (category.remaining < 0) labels.push(t('{amount} over budget', { amount: money(-category.remaining) }));
        else labels.push(t('{amount} left', { amount: money(category.remaining) }));
    } else {
        labels.push(t('No budget set'));
    }
    const totalOwed = category.totalOwed ?? category.owed;
    if (totalOwed > 0) labels.push(t('{amount} owed', { amount: money(totalOwed) }));
    if (category.owed > 0 && category.owed < totalOwed) {
        labels.push(t('{amount} due by month end', { amount: money(category.owed) }));
    }
    footer.append(makeElement('span', 'muted', labels.join(' · ')));

    if (withActions) {
        const actions = makeElement('div', 'budget-actions');
        actions.append(
            textButton(t('Edit budget'), { open: 'category', categoryId: category.id }),
            textButton(t('Add expense'), { open: 'transaction', categoryId: category.id }),
        );
        footer.append(actions);
    }
    row.append(footer);
    return row;
}

function renderCategories() {
    const { categories } = dashboard.report;
    const top = [...categories].sort((first, second) => (second.spent + second.owed) - (first.spent + first.owed)).slice(0, 4);
    renderList('overview-categories', top.map(category => renderBudget(category, false)), t('Add a category to set a spending budget.'));
    renderList('category-list', categories.map(category => renderBudget(category, !observer)), t(observer ? 'No categories yet.' : 'Add your first category to start grouping expenses.'));
}

function monthTransactions() {
    const { report, state } = dashboard;
    return state.transactions.filter(item => item.date.startsWith(`${report.month}-`) && item.date <= report.lastDate)
        .sort((first, second) => second.date.localeCompare(first.date));
}

function transactionTitle(transaction) {
    if (transaction.note) return recordLabel(transaction, 'note');
    const debt = dashboard.state.debts.find(item => item.id === transaction.debtId);
    if (debt) return t('Payment for {name}', { name: recordLabel(debt, 'name') });
    return transaction.type === 'income' ? t('Extra income') : t('Expense');
}

function transactionRow(transaction, withActions) {
    const kind = transaction.type;
    const category = dashboard.state.categories.find(item => item.id === transaction.categoryId);
    const categoryName = category ? labelForCategory(category) : t('Money in');
    const date = formats.shortDate.format(localDate(transaction.date));
    const actions = [];
    if (withActions) {
        actions.push(
            textButton(t('Edit'), { open: 'transaction', transactionId: transaction.id }),
            textButton(t('Attach receipt'), { open: 'receipt', transactionId: transaction.id }),
            textButton(t('Delete'), { deleteTransaction: transaction.id }),
        );
    }
    return lineItem({
        title: transactionTitle(transaction),
        subtitle: `${categoryName} · ${date}`,
        amount: signedMoney(kind === 'expense' ? -transaction.amount : transaction.amount),
        amountClass: kind === 'expense' ? 'money-negative' : 'money-positive',
        symbol: icon(kind === 'expense' ? 'out' : 'in'),
        actions,
    });
}

function recurringRow() {
    return lineItem({
        title: t('Recurring monthly income'),
        subtitle: formats.shortDate.format(localDate(`${dashboard.report.month}-01`)),
        amount: signedMoney(dashboard.report.monthlyIncome),
        amountClass: 'money-positive',
        symbol: icon('in'),
    });
}

function renderTransactions() {
    const transactions = monthTransactions();
    const compact = transactions.slice(0, 4).map(item => transactionRow(item, false));
    const full = transactions.map(item => transactionRow(item, !observer));
    if (dashboard.report.monthlyIncome > 0) {
        if (compact.length < 4) compact.push(recurringRow());
        full.push(recurringRow());
    }
    renderList('recent-transactions', compact, t('Your recent transactions will appear here.'));
    renderList('transaction-list', full, t('No transactions recorded for this month.'));
}

function renderReceipts() {
    const transactionById = new Map(monthTransactions().map(transaction => [transaction.id, transaction]));
    const receipts = dashboard.state.receipts.filter(receipt => transactionById.has(receipt.transactionId))
        .sort((first, second) => second.date.localeCompare(first.date));
    const rows = receipts.map(receipt => {
        const transaction = transactionById.get(receipt.transactionId);
        const receiptAction = makeElement('a', 'text-button', t(hosted ? 'Download receipt' : 'Open receipt'));
        const downloadPath = hosted ? '/api/money/receipt' : 'receipt.php';
        receiptAction.href = `${downloadPath}?id=${encodeURIComponent(receipt.id)}`;
        if (!hosted) {
            receiptAction.target = '_blank';
            receiptAction.rel = 'noopener';
        }
        const actions = [receiptAction];
        if (!observer) actions.push(textButton(t('Delete'), { deleteReceipt: receipt.id }));
        return lineItem({
            title: receipt.name,
            subtitle: `${transactionTitle(transaction)} · ${formats.fullDate.format(localDate(transaction.date))}`,
            amount: money(transaction.amount),
            symbol: icon('file'),
            actions,
        });
    });
    renderList('receipt-list', rows, t(observer ? 'No receipts for this month.' : 'No receipts for this month. Attach one to a transaction to keep proof of payment.'));
}

function renderBalances() {
    const { report, state } = dashboard;
    const debts = state.debts.filter(debt => debt.date <= report.lastDate).map(debt => {
        const balance = report.debtBalances[debt.id] || 0;
        const category = state.categories.find(item => item.id === debt.categoryId);
        const details = [category && labelForCategory(category)];
        if (balance === 0) details.push(t('Paid off'));
        else if (debt.dueDate) details.push(t('Due {date}', { date: formats.fullDate.format(localDate(debt.dueDate)) }));
        else details.push(t('No due date'));
        return lineItem({
            title: recordLabel(debt, 'name'),
            subtitle: details.filter(Boolean).join(' · '),
            amount: money(balance),
            amountClass: balance > 0 ? 'money-negative' : '',
            symbol: icon('receipt'),
            actions: balance > 0 ? [textButton(t('Record payment'), { open: 'transaction', debtId: debt.id })] : [],
        });
    });
    const assets = state.assets.filter(asset => asset.date <= report.lastDate).map(asset => lineItem({
        title: recordLabel(asset, 'name'),
        subtitle: formats.fullDate.format(localDate(asset.date)),
        amount: money(asset.amount),
        symbol: icon('wallet'),
    }));
    renderList('debts-list', debts, t('Add a bill or balance you still owe.'));
    renderList('assets-list', assets, t('Add things you own outside your cash balance.'));
}

function renderHistory() {
    const { history: monthlyTotals } = dashboard.report;
    const rows = monthlyTotals.map(period => lineItem({
        title: formats.fullMonth.format(localDate(period.month)),
        subtitle: t('{income} in · {spent} out', { income: money(period.income), spent: money(period.spent) }),
        amount: signedMoney(period.cashFlow),
        amountClass: period.cashFlow < 0 ? 'money-negative' : 'money-positive',
        symbol: icon('calendar'),
        actions: [textButton(t('View month'), { showMonth: period.month })],
    }));
    renderList('history-list', rows, t('Your monthly history will appear here.'));
}

function field(form, name) {
    return form.elements.namedItem(name);
}

function renderSettings() {
    const { state, report } = dashboard;
    const form = byId('settings-form');
    field(form, 'openingCash').value = inputAmount(state.settings.openingCash);
    field(form, 'monthlyIncome').value = inputAmount(report.monthlyIncome);
    const monthField = field(form, 'month');
    monthField.min = state.settings.startMonth;
    monthField.max = dashboard.today.slice(0, 7);
    monthField.value = report.month;
}

function renderDashboard({ keepSettings = false } = {}) {
    const { settings, transactions, assets, debts } = dashboard.state;
    const hasRecords = Boolean(settings.openingCash || settings.monthlyIncome.some(period => period.amount)
        || transactions.length || assets.length || debts.length);
    byId('getting-started').hidden = observer || hasRecords;
    renderPeriods();
    renderMetrics();
    renderSpendingChart();
    renderWeeks();
    renderInsights();
    renderCategories();
    renderTransactions();
    renderReceipts();
    renderHistory();
    if (!observer) {
        renderBalances();
        if (!keepSettings) renderSettings();
    }
}

function applyDashboard(payload) {
    dashboard = payload;
    renderDashboard();
    setMonthInAddress(payload.report.month, payload.today);
    document.dispatchEvent(new CustomEvent('money:data', { detail: payload }));
}

function addOptions(select, rows, placeholder, value = '') {
    select.replaceChildren(new Option(placeholder, ''), ...rows.map(row => new Option(row.label, row.id)));
    select.value = value;
    if (select.selectedIndex < 0) select.value = '';
}

function optionsForCategories() {
    return dashboard.state.categories.map(item => ({ id: item.id, label: labelForCategory(item) }));
}

function updateTransactionFields() {
    const form = byId('transaction-form');
    const expense = field(form, 'type').value === 'expense';
    const category = field(form, 'categoryId');
    const debt = field(form, 'debtId');
    const chosenDebt = dashboard.state.debts.find(item => item.id === debt.value);
    byId('expense-fields').hidden = !expense;
    byId('debt-field').hidden = !expense || form.dataset.linkedDebt !== 'true';
    category.disabled = !expense || Boolean(chosenDebt);
    category.required = expense && !chosenDebt;
    if (expense && chosenDebt) category.value = chosenDebt.categoryId;
}

function setDateDefaults(form, date = dashboard.report.lastDate) {
    const dateField = field(form, 'date');
    dateField.min = `${dashboard.state.settings.startMonth}-01`;
    dateField.max = dashboard.today;
    dateField.value = date;
}

function prepareTransaction(form, button) {
    const transaction = dashboard.state.transactions.find(item => item.id === button.dataset.transactionId);
    const debtId = transaction?.debtId || button.dataset.debtId || '';
    form.dataset.linkedDebt = String(Boolean(debtId));
    const debt = dashboard.state.debts.find(item => item.id === debtId);
    const debtOptions = dashboard.state.debts.filter(item => (
        item.id === debtId || (dashboard.report.debtBalances[item.id] > 0 && item.date <= dashboard.report.lastDate)
    )).map(item => ({ id: item.id, label: recordLabel(item, 'name') }));
    const amount = transaction?.amount ?? dashboard.report.debtBalances[debtId];
    field(form, 'id').value = transaction?.id || '';
    field(form, 'type').value = transaction?.type || button.dataset.transactionType || 'expense';
    field(form, 'amount').value = amount === undefined ? '' : inputAmount(amount);
    field(form, 'note').value = transaction?.note ?? '';
    addOptions(field(form, 'categoryId'), optionsForCategories(), t('Choose a category'), transaction?.categoryId || button.dataset.categoryId || debt?.categoryId);
    addOptions(field(form, 'debtId'), debtOptions, t('No linked bill'), debtId);
    setDateDefaults(form, transaction?.date);
    const title = transaction ? 'Edit transaction' : (debt ? 'Record payment' : 'Add transaction');
    setText('transaction-dialog-title', t(title));
    updateTransactionFields();
}

function prepareCategory(form, button) {
    const category = dashboard.report.categories.find(item => item.id === button.dataset.categoryId);
    const title = byId('category-dialog-title') || byId('category-dialog').querySelector('h2');
    field(form, 'id').value = category?.id || '';
    field(form, 'name').value = category?.name || '';
    if (category) {
        field(form, 'budget').value = inputAmount(category.budget);
        field(form, 'color').value = category.color;
    }
    if (title) title.textContent = t(category ? 'Edit category' : 'Add category');
}

function prepareReceipt(form, button) {
    const options = monthTransactions().map(item => ({
        id: item.id,
        label: `${transactionTitle(item)} · ${formats.shortDate.format(localDate(item.date))} · ${money(item.amount)}`,
    }));
    addOptions(field(form, 'transactionId'), options, t('Choose a transaction'), button.dataset.transactionId);
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = !options.length;
    if (!options.length) formError(form, t('Add a transaction before attaching a receipt.'));
}

function openDialog(button) {
    if (!dashboard || observer) return;
    const kind = button.dataset.open;
    const dialog = byId(`${kind}-dialog`);
    const form = byId(`${kind}-form`);
    if (!dialog || !form) return;
    form.reset();
    formError(form, '');

    if (kind === 'transaction') prepareTransaction(form, button);
    if (kind === 'category') prepareCategory(form, button);
    if (kind === 'debt') {
        setDateDefaults(form);
        addOptions(field(form, 'categoryId'), optionsForCategories(), t('Choose a category'));
    }
    if (kind === 'asset') setDateDefaults(form);
    if (kind === 'receipt') prepareReceipt(form, button);

    dialog.showModal();
}

function formError(form, message) {
    const error = form.querySelector('[data-form-error]');
    error.textContent = message;
    error.hidden = !message;
}

let noticeTimeout;

function setNotice(message, isError = false) {
    const notice = byId('notice');
    notice.textContent = message;
    notice.hidden = !message;
    notice.classList.toggle('is-error', isError);
    clearTimeout(noticeTimeout);
    if (message && !isError) noticeTimeout = setTimeout(() => setNotice(''), 6000);
}

function closeMenu() {
    document.body.classList.remove('menu-open');
    byId('mobile-menu').setAttribute('aria-expanded', 'false');
}

async function chooseMonth(month, switchToOverview = false) {
    if (pending || !month || (hosted && !activeAccount)) return;
    const generation = sessionGeneration;
    pending = true;
    byId('month-select').disabled = true;
    setNotice('');
    try {
        const payload = await readApi('read', undefined, month);
        if (generation !== sessionGeneration) return;
        applyDashboard(payload);
        if (switchToOverview) switchView('overview');
    } catch (error) {
        if (generation === sessionGeneration) {
            setNotice(error.message, true);
            if (dashboard) byId('month-select').value = dashboard.report.month;
        }
    } finally {
        if (generation === sessionGeneration) {
            pending = false;
            byId('month-select').disabled = false;
        }
    }
}

function formRequest(form) {
    const value = name => field(form, name).value;
    switch (form.getAttribute('id')) {
        case 'transaction-form': {
            const id = value('id');
            const expense = value('type') === 'expense';
            const body = {
                type: value('type'),
                amount: cents(value('amount')),
                date: value('date'),
                categoryId: expense ? value('categoryId') || null : null,
                note: value('note'),
                debtId: expense ? value('debtId') || null : null,
            };
            if (id) body.id = id;
            return [id ? 'transaction/edit' : 'transaction/add', body, 'Transaction saved.'];
        }
        case 'category-form': {
            const id = value('id');
            const body = {
                name: value('name'),
                budget: cents(value('budget') || '0'),
                color: value('color'),
                month: dashboard.report.month,
            };
            if (id) body.id = id;
            return ['category/save', body, 'Category saved.'];
        }
        case 'debt-form':
            return ['debt/add', {
                name: value('name'),
                amount: cents(value('amount')),
                categoryId: value('categoryId'),
                date: value('date'),
                dueDate: value('dueDate') || null,
            }, 'Bill or debt saved.'];
        case 'asset-form':
            return ['asset/add', {
                name: value('name'),
                amount: cents(value('amount')),
                date: value('date'),
            }, 'Asset saved.'];
        case 'receipt-form':
            return ['receipt/add', new FormData(form), 'Receipt attached.'];
        case 'settings-form':
            return ['settings/save', {
                month: value('month') || dashboard.report.month,
                monthlyIncome: cents(value('monthlyIncome')),
                openingCash: cents(value('openingCash')),
            }, 'Settings saved.'];
        default:
            throw new Error(t('The form could not be saved.'));
    }
}

async function submitForm(event) {
    event.preventDefault();
    if (pending || !dashboard || observer) return;
    const generation = sessionGeneration;
    const form = event.currentTarget;
    const button = event.submitter || form.querySelector('[type="submit"]');
    button.disabled = true;
    formError(form, '');
    pending = true;

    try {
        const [action, body, success] = formRequest(form);
        const payload = await readApi(action, body, dashboard.report.month);
        if (generation !== sessionGeneration) return;
        applyDashboard(payload);
        form.closest('dialog')?.close();
        setNotice(t(success));
    } catch (error) {
        if (generation === sessionGeneration) formError(form, error.message);
    } finally {
        button.disabled = false;
        if (generation === sessionGeneration) pending = false;
    }
}

async function discardRecord(action, body, confirmation, success) {
    if (pending || !dashboard || observer || !window.confirm(t(confirmation))) return;
    const generation = sessionGeneration;
    pending = true;
    try {
        const payload = await readApi(action, body, dashboard.report.month);
        if (generation !== sessionGeneration) return;
        applyDashboard(payload);
        setNotice(t(success));
    } catch (error) {
        if (generation === sessionGeneration) setNotice(error.message, true);
    } finally {
        if (generation === sessionGeneration) pending = false;
    }
}

function handleClick(event) {
    const viewLink = event.target.closest('[data-view-link]');
    if (viewLink) {
        event.preventDefault();
        switchView(viewLink.dataset.viewLink);
        return;
    }
    const trigger = event.target.closest('button');
    if (!trigger) return;

    if (trigger.id === 'mobile-menu') {
        const open = document.body.classList.toggle('menu-open');
        trigger.setAttribute('aria-expanded', String(open));
        return;
    }
    if (trigger.matches('[data-menu-dismiss]')) closeMenu();
    if (trigger.dataset.view) switchView(trigger.dataset.view);
    if (trigger.dataset.open) openDialog(trigger);
    if (trigger.matches('[data-close]')) trigger.closest('dialog')?.close();
    if (!dashboard) return;

    if (trigger.id === 'previous-month') chooseMonth(monthOffset(dashboard.report.month, -1));
    if (trigger.id === 'next-month') chooseMonth(monthOffset(dashboard.report.month, 1));
    if (trigger.dataset.showMonth) chooseMonth(trigger.dataset.showMonth, true);
    if (trigger.dataset.deleteTransaction) {
        discardRecord('transaction/delete', { id: trigger.dataset.deleteTransaction }, 'Delete this transaction?', 'Transaction deleted.');
    }
    if (trigger.dataset.deleteReceipt) {
        discardRecord('receipt/delete', { id: trigger.dataset.deleteReceipt }, 'Delete this receipt?', 'Receipt deleted.');
    }
}

function loadInitialMonth() {
    const initialMonth = monthInAddress();
    chooseMonth(/^\d{4}-\d{2}$/.test(initialMonth || '') ? initialMonth : todayLocal().slice(0, 7));
}

function clearAccountData() {
    dashboard = undefined;
    for (const id of [
        'month-select', 'chart-legend', 'weekly-bars', 'top-week', 'insight-spotlight', 'overview-categories',
        'category-list', 'recent-transactions', 'transaction-list', 'receipt-list', 'debts-list', 'assets-list',
        'history-list', 'money-flow', 'cash-caption', 'spent-caption', 'flow-caption', 'worth-caption',
    ]) byId(id).replaceChildren();
    for (const id of ['cash-value', 'spent-value', 'flow-value', 'worth-value', 'ring-total', 'average-day', 'average-week', 'average-month']) {
        setText(id, '—');
    }
    byId('spending-ring').style.removeProperty('--ring');
    byId('spending-ring').removeAttribute('aria-label');
    for (const dialog of document.querySelectorAll('dialog')) {
        if (dialog.open) dialog.close();
        dialog.querySelector('form')?.reset();
        for (const select of dialog.querySelectorAll('select[name="categoryId"], select[name="debtId"], select[name="transactionId"]')) {
            select.replaceChildren();
        }
    }
    byId('settings-form').reset();
    document.dispatchEvent(new CustomEvent('money:data', { detail: null }));
}

function applyAccount(account) {
    const next = account?.id || null;
    if (activeAccount === next) return;
    if (activeAccount) clearAccountData();
    activeAccount = next;
    sessionGeneration += 1;
    pending = false;
    setNotice('');
    byId('auth-loading').hidden = true;
    byId('auth-shell').hidden = Boolean(next);
    byId('app-shell').hidden = !next;
    if (!next) return;
    if (location.pathname === '/') history.replaceState(null, '', '/workspace' + location.search);
    switchView('overview');
    loadInitialMonth();
}

function populateDashboard() {
    updateFormats();
    switchView('overview');
    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeMenu();
    });
    byId('month-select').addEventListener('change', event => chooseMonth(event.target.value));
    const transactionForm = byId('transaction-form');
    transactionForm.addEventListener('change', event => {
        if (['type', 'debtId'].includes(event.target.name) && dashboard) updateTransactionFields();
    });
    for (const name of ['transaction', 'category', 'debt', 'asset', 'receipt', 'settings']) {
        byId(`${name}-form`).addEventListener('submit', submitForm);
    }
    document.addEventListener('money:language', () => {
        updateFormats();
        if (dashboard) renderDashboard({ keepSettings: true });
        updatePageHeading();
    });
    if (!hosted) {
        loadInitialMonth();
        return;
    }
    document.body.dataset.mode = observer ? 'observer' : 'user';
    byId('observer-note').hidden = !observer;
    if (observer) document.querySelectorAll('[data-editor-only]').forEach(element => { element.hidden = true; });
    const currentView = document.querySelector('.workspace-link[href="' + (observer ? '/observer' : '/workspace') + '"]');
    currentView?.setAttribute('aria-current', 'page');
    document.addEventListener('money:session', event => applyAccount(event.detail.account));
    if (window.moneySession?.ready) applyAccount(window.moneySession.account);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', populateDashboard);
else populateDashboard();
