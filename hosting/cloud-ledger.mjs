import { randomUUID } from 'node:crypto';

const MAX_CENTS = 100_000_000_000;

export class RequestError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const categories = [
    ['food', 'Food', '#57c9ac'],
    ['shopping', 'Shopping', '#e7a36c'],
    ['home', 'Home', '#8ca8fb'],
    ['transport', 'Transport', '#659fc1'],
    ['bills', 'Bills', '#d1a1ec'],
    ['other', 'Other', '#a0b1c3'],
];

const dayInMonth = (month, day) => month + '-' + String(day).padStart(2, '0');
const utcDate = date => new Date(date + 'T00:00:00Z');
const monthOf = date => date.slice(0, 7);
const validMonth = value => typeof value === 'string' && /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(value);
const newId = () => randomUUID().replaceAll('-', '');
const sumBy = (totals, key, amount) => totals.set(key, (totals.get(key) || 0) + amount);

function shiftedMonth(month, shift) {
    const date = utcDate(month + '-01');
    date.setUTCMonth(date.getUTCMonth() + shift);
    return monthOf(date.toISOString());
}

function lastDayOfMonth(month) {
    const firstOfNext = utcDate(shiftedMonth(month, 1) + '-01');
    firstOfNext.setUTCDate(0);
    return firstOfNext.getUTCDate();
}

export function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !validMonth(monthOf(value))) return false;
    const day = Number(value.slice(8));
    return day >= 1 && day <= lastDayOfMonth(monthOf(value));
}

export function initialState(today) {
    return {
        demo: false,
        settings: { startMonth: monthOf(today), openingCash: 0, monthlyIncome: [] },
        categories: categories.map(([id, name, color]) => ({ id, name, color, budget: 0 })),
        transactions: [],
        debts: [],
        assets: [],
        receipts: [],
    };
}

export function reportMonth(requested, state, today) {
    const current = monthOf(today);
    const month = requested ?? current;
    if (!validMonth(month) || month > current) throw new RequestError('Choose a valid month up to the current month.');
    return month < state.settings.startMonth ? state.settings.startMonth : month;
}

function categoryBudget(category, month) {
    if (!category.budgets?.length) return category.budget;
    return category.budgets.findLast(setting => setting.month <= month)?.amount ?? category.budgets[0].amount;
}

export function buildReport(state, month, today) {
    const { settings } = state;
    const current = monthOf(today);
    const days = lastDayOfMonth(month);
    const monthEnd = dayInMonth(month, days);
    const lastDate = today < monthEnd ? today : monthEnd;
    const elapsedDays = Number(lastDate.slice(8));
    const spendingByCategory = new Map();
    const paymentsByDebt = new Map();
    const spendingByDay = Array(elapsedDays).fill(0);
    const schedule = new Map(settings.monthlyIncome.map(entry => [entry.month, entry.amount]));
    const totals = new Map();
    let monthlyIncome = 0;

    for (let cursor = settings.startMonth; cursor <= current; cursor = shiftedMonth(cursor, 1)) {
        monthlyIncome = schedule.get(cursor) ?? monthlyIncome;
        totals.set(cursor, { income: monthlyIncome, spent: 0, recurring: monthlyIncome });
    }

    for (const transaction of state.transactions) {
        if (transaction.date > today) continue;
        const transactionMonth = monthOf(transaction.date);
        const total = totals.get(transactionMonth);
        if (!total) continue;
        if (transaction.type === 'income') {
            total.income += transaction.amount;
            continue;
        }
        total.spent += transaction.amount;
        if (transactionMonth === month) {
            sumBy(spendingByCategory, transaction.categoryId, transaction.amount);
            spendingByDay[Number(transaction.date.slice(8)) - 1] += transaction.amount;
        }
        if (transaction.debtId && transaction.date <= lastDate) {
            sumBy(paymentsByDebt, transaction.debtId, transaction.amount);
        }
    }

    const history = [];
    let openingCash = settings.openingCash;
    let spendingThroughMonth = 0;
    let monthsThroughMonth = 0;
    for (const [key, total] of totals) {
        const cashFlow = total.income - total.spent;
        history.push({ month: key, income: total.income, spent: total.spent, cashFlow });
        if (key < month) openingCash += cashFlow;
        if (key <= month) {
            spendingThroughMonth += total.spent;
            monthsThroughMonth += 1;
        }
    }

    const { income, spent, recurring } = totals.get(month);
    const cashFlow = income - spent;
    const cash = openingCash + cashFlow;
    const debtBalances = {};
    const categoryDebts = new Map();
    const categoryBills = new Map();
    let owed = 0;
    let due = 0;
    for (const debt of state.debts) {
        if (debt.date > lastDate) continue;
        const balance = Math.max(0, debt.amount - (paymentsByDebt.get(debt.id) || 0));
        debtBalances[debt.id] = balance;
        owed += balance;
        sumBy(categoryDebts, debt.categoryId, balance);
        if (debt.dueDate && debt.dueDate <= monthEnd) {
            due += balance;
            sumBy(categoryBills, debt.categoryId, balance);
        }
    }

    const assets = state.assets.reduce((total, asset) => asset.date <= lastDate ? total + asset.amount : total, 0);
    const reportCategories = state.categories
        .filter(category => (category.createdMonth ?? settings.startMonth) <= month)
        .map(category => {
            const { id, name, color } = category;
            const budget = categoryBudget(category, month);
            const spent = spendingByCategory.get(id) || 0;
            const owed = categoryBills.get(id) || 0;
            const totalOwed = categoryDebts.get(id) || 0;
            return { id, name, color, budget, spent, owed, totalOwed, remaining: budget - spent - owed };
        });
    const topCategory = reportCategories.reduce((top, category) => category.spent > (top?.spent || 0) ? category : top, null);
    const weeks = [];
    let topWeek = null;
    const monthName = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(utcDate(month + '-01'));
    for (let first = 1; first <= days; first += 7) {
        const last = Math.min(first + 6, days);
        const label = monthName + ' ' + (first === last ? first : first + '–' + last);
        const week = {
            label, start: dayInMonth(month, first), end: dayInMonth(month, last),
            spent: spendingByDay.slice(first - 1, last).reduce((sum, amount) => sum + amount, 0),
        };
        weeks.push(week);
        if (week.spent > (topWeek?.spent || 0)) topWeek = week;
    }

    return {
        month, months: Array.from(totals.keys()).reverse(), history: history.reverse(), lastDate, monthEnd,
        income, spent, cashFlow, cash, netWorth: cash + assets - owed, openingCash, monthlyIncome: recurring,
        availableAfterBills: cash - due, assets, owed, due, categories: reportCategories, weeks, topWeek,
        daily: spendingByDay.map((spent, index) => ({ date: dayInMonth(month, index + 1), spent })),
        averages: {
            day: Math.round(spent / elapsedDays),
            week: Math.round(spent / elapsedDays * 7),
            month: Math.round(spendingThroughMonth / monthsThroughMonth),
        },
        insights: {
            topCategoryId: topCategory?.id ?? null,
            topCategorySpent: topCategory?.spent ?? 0,
            topCategoryShare: spent ? Math.round((topCategory?.spent || 0) / spent * 1000) / 10 : 0,
        },
        debtBalances,
    };
}

function fieldText(value, limit, message, required = true) {
    if (value == null && !required) return '';
    if (typeof value !== 'string') throw new RequestError(message);
    const text = value.trim();
    if ((required && !text) || Array.from(text).length > limit) throw new RequestError(message);
    return text;
}

function fieldAmount(value, message, minimum = 0) {
    if (!Number.isSafeInteger(value) || value < minimum || value > MAX_CENTS) throw new RequestError(message);
    return value;
}

function recordDate(value, state, today) {
    if (!validDate(value) || value < state.settings.startMonth + '-01' || value > today) {
        throw new RequestError('Choose a date between the start of tracking and today.');
    }
    return value;
}

function findIndex(entries, id, message) {
    const index = entries.findIndex(entry => entry.id === id);
    if (index === -1) throw new RequestError(message);
    return index;
}

function entryCategory(state, id, date) {
    const category = state.categories[findIndex(state.categories, id, 'Choose a spending category.')];
    if (category.createdMonth && category.createdMonth > monthOf(date)) {
        throw new RequestError('Choose a category available on that date.');
    }
    return category.id;
}

function timedAmount(previous, month, amount) {
    return [...previous.filter(entry => entry.month !== month), { month, amount }]
        .sort((a, b) => a.month.localeCompare(b.month));
}

function transactionEntry(body, state, today, id) {
    const date = recordDate(body.date, state, today);
    const { type } = body;
    if (type !== 'income' && type !== 'expense') throw new RequestError('Choose money in or money out.');
    const amount = fieldAmount(body.amount, 'Enter an amount greater than zero.', 1);
    const note = fieldText(body.note, 160, 'Keep the transaction description within 160 characters.', false);
    let categoryId = null;
    let debtId = null;
    if (type === 'expense') {
        categoryId = body.categoryId;
        debtId = body.debtId || null;
        if (debtId) {
            const debt = state.debts[findIndex(state.debts, debtId, 'That amount owed no longer exists.')];
            if (date < debt.date) throw new RequestError('Choose a payment date on or after the debt date.');
            const paid = state.transactions.reduce((sum, entry) => (
                entry.id !== id && entry.debtId === debtId ? sum + entry.amount : sum
            ), 0);
            if (amount > debt.amount - paid) throw new RequestError('The payment exceeds the amount still owed.');
            categoryId = debt.categoryId;
        }
        categoryId = entryCategory(state, categoryId, date);
    }
    return { id, date, type, amount, note, categoryId, debtId };
}

function saveCategory(body, state, selectedMonth, today) {
    const month = reportMonth(body.month ?? selectedMonth, state, today);
    const name = fieldText(body.name, 40, 'Enter a category name within 40 characters.');
    if (typeof body.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(body.color)) {
        throw new RequestError('Choose a valid category color.');
    }
    const color = body.color.toLowerCase();
    const amount = fieldAmount(body.budget, 'Enter a category limit of zero or more.');
    const { id } = body;
    if (state.categories.some(category => category.id !== id && category.name.toLowerCase() === name.toLowerCase())) {
        throw new RequestError('That category name already exists.');
    }
    if (!id) {
        state.categories.push({ id: newId(), name, color, budget: amount, createdMonth: month, budgets: [{ month, amount }] });
        return;
    }

    const category = state.categories[findIndex(state.categories, id, 'That category could not be found.')];
    const previous = category.budgets ?? [{
        month: category.createdMonth ?? state.settings.startMonth,
        amount: category.budget,
    }];
    category.budgets = timedAmount(previous, month, amount);
    category.budget = category.budgets.at(-1).amount;
    category.name = name;
    category.color = color;
    if (category.createdMonth && month < category.createdMonth) category.createdMonth = month;
}

export function applyAction(action, body, state, month, today) {
    switch (action) {
        case 'transaction/add':
            state.transactions.push(transactionEntry(body, state, today, newId()));
            break;
        case 'transaction/edit': {
            const index = findIndex(state.transactions, body.id, 'That transaction could not be found.');
            state.transactions[index] = transactionEntry(body, state, today, body.id);
            break;
        }
        case 'transaction/delete': {
            const index = findIndex(state.transactions, body.id, 'That transaction could not be found.');
            if (state.receipts.some(receipt => receipt.transactionId === body.id)) {
                throw new RequestError('Remove the attached receipts before deleting this transaction.');
            }
            state.transactions.splice(index, 1);
            break;
        }
        case 'category/save':
            saveCategory(body, state, month, today);
            break;
        case 'settings/save': {
            const effective = body.month ?? month;
            if (!validMonth(effective) || effective > monthOf(today)) {
                throw new RequestError('Choose a valid month up to the current month.');
            }
            const recurring = fieldAmount(body.monthlyIncome, 'Enter a monthly income of zero or more.');
            const openingCash = fieldAmount(body.openingCash, 'Enter a valid starting cash balance.', -MAX_CENTS);
            const { settings } = state;
            if (effective < settings.startMonth) settings.startMonth = effective;
            settings.openingCash = openingCash;
            settings.monthlyIncome = timedAmount(settings.monthlyIncome, effective, recurring);
            break;
        }
        case 'debt/add': {
            const date = recordDate(body.date, state, today);
            const dueDate = body.dueDate || null;
            if (dueDate && (!validDate(dueDate) || dueDate < date)) {
                throw new RequestError('Choose a due date on or after the debt date.');
            }
            const name = fieldText(body.name, 100, 'Enter a name within 100 characters.');
            const amount = fieldAmount(body.amount, 'Enter an amount greater than zero.', 1);
            const categoryId = entryCategory(state, body.categoryId, date);
            state.debts.push({ id: newId(), date, dueDate, name, amount, categoryId });
            break;
        }
        case 'asset/add': {
            const name = fieldText(body.name, 100, 'Enter a name within 100 characters.');
            const amount = fieldAmount(body.amount, 'Enter an amount greater than zero.', 1);
            const date = recordDate(body.date, state, today);
            state.assets.push({ id: newId(), date, name, amount });
            break;
        }
        case 'receipt/add': {
            findIndex(state.transactions, body.transactionId, 'Choose a payment or transaction for this receipt.');
            const { id, transactionId, name, mime, size } = body;
            state.receipts.push({ id, transactionId, name, mime, size, date: today });
            break;
        }
        case 'receipt/delete': {
            const index = findIndex(state.receipts, body.id, 'That receipt could not be found.');
            state.receipts.splice(index, 1);
            break;
        }
        default:
            throw new RequestError('That action could not be found.', 404);
    }
    return state;
}
