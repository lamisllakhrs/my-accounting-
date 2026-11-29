(() => {
    'use strict';

    let dashboard;
    const get = id => document.getElementById(id);
    const t = (key, values) => window.moneyLocale.t(key, values);
    const locale = () => window.moneyLocale.code();

    function make(tag, className = '', text = '') {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text) element.textContent = text;
        return element;
    }

    function money(cents) {
        const formatter = new Intl.NumberFormat(locale(), { style: 'currency', currency: 'USD' });
        return window.moneyLocale.formatMoney(formatter, cents / 100);
    }

    function number(value) {
        return new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(value);
    }

    function moneyFlow() {
        const { report } = dashboard;
        const destination = get('money-flow');
        const segments = report.categories.filter(category => category.spent > 0)
            .sort((a, b) => b.spent - a.spent)
            .map(category => ({ name: window.moneyCategoryName?.(category) || category.name, amount: category.spent, color: category.color }));
        if (report.cashFlow > 0) {
            segments.push({ name: t('Income left over'), amount: report.cashFlow, color: '#2f6957' });
        }
        const total = segments.reduce((sum, entry) => sum + entry.amount, 0);
        const diagram = make('div', 'flow-diagram');
        const source = make('div', 'flow-node');
        source.append(make('span', '', t('Income this month')), make('bdi', '', money(report.income)));
        diagram.append(source);
        if (total === 0) {
            diagram.append(make('p', 'empty-state flow-empty', t('Add income or an expense to see your money flow.')));
            destination.replaceChildren(diagram);
            return;
        }

        const strip = make('div', 'flow-strip');
        strip.setAttribute('aria-hidden', 'true');
        const legends = make('div', 'flow-legends');
        for (const entry of segments) {
            const segment = make('div', 'flow-segment');
            segment.style.flexBasis = entry.amount / total * 100 + '%';
            segment.style.setProperty('--segment', entry.color);
            segment.title = entry.name + ' · ' + money(entry.amount);
            strip.append(segment);

            const row = make('div', 'flow-leg-row');
            const title = make('div');
            const dot = make('span', 'category-dot');
            dot.style.setProperty('--dot', entry.color);
            title.append(dot, make('span', '', entry.name));
            row.append(title, make('strong', '', money(entry.amount)));
            legends.append(row);
        }
        diagram.append(make('div', 'flow-connector'), strip, legends);
        if (report.cashFlow < 0) {
            diagram.append(make('p', 'flow-alert', t('Spending exceeded this month’s income by {amount}.', {
                amount: money(-report.cashFlow),
            })));
        }
        destination.replaceChildren(diagram);
    }

    function projection(starting, monthly, months, rate) {
        if (rate === 0) return starting + monthly * months;
        const growth = Math.pow(1 + rate, months);
        return starting * growth + monthly * (growth - 1) / rate;
    }

    function renderFuture() {
        const form = get('future-form');
        const result = get('future-result');
        if (!form.checkValidity()) {
            result.replaceChildren(make('p', 'supporting-text', t('Enter valid amounts to see your projection.')));
            return;
        }
        const starting = form.elements.namedItem('starting').valueAsNumber;
        const monthly = form.elements.namedItem('monthly').valueAsNumber;
        const years = form.elements.namedItem('years').valueAsNumber;
        const monthlyRate = form.elements.namedItem('rate').valueAsNumber / 1200;
        const total = projection(starting, monthly, years * 12, monthlyRate);
        const contributions = starting + monthly * years * 12;
        const title = make('strong', 'simulator-total', money(Math.round(total * 100)));
        const caption = make('p', 'simulator-caption', t('Projected savings after {years}', {
            years: new Intl.NumberFormat(locale(), { style: 'unit', unit: 'year', unitDisplay: 'long' }).format(years),
        }));

        const bars = make('div', 'projection-chart');
        bars.setAttribute('role', 'img');
        bars.setAttribute('aria-label', t('Projected savings by year'));
        const samples = Math.min(years + 1, 6);
        for (let index = 0; index < samples; index += 1) {
            const year = Math.round(index * years / (samples - 1));
            const amount = projection(starting, monthly, year * 12, monthlyRate);
            const item = make('div', 'projection-year');
            const bar = make('div', 'projection-bar');
            bar.style.height = total > 0 ? amount / total * 75 + '%' : '0';
            item.title = t('Year {year} · {amount}', { year: number(year), amount: money(Math.round(amount * 100)) });
            item.append(bar, make('span', '', number(year)));
            bars.append(item);
        }

        const details = make('div', 'projection-details');
        for (const [label, amount] of [['Starting savings and deposits', contributions], ['Estimated growth', total - contributions]]) {
            const line = make('p');
            line.append(make('span', '', t(label)), make('strong', '', money(Math.round(amount * 100))));
            details.append(line);
        }

        const notes = make('p', 'supporting-text', t('Assumes deposits at the end of each month and a constant return.'));
        result.replaceChildren(title, caption, bars, details, notes);
    }

    document.addEventListener('money:data', event => {
        dashboard = event.detail;
        if (dashboard) moneyFlow();
    });

    document.addEventListener('money:language', () => {
        renderFuture();
        if (dashboard) moneyFlow();
    });

    document.addEventListener('DOMContentLoaded', () => {
        get('future-form').addEventListener('input', renderFuture);
        get('future-form').addEventListener('submit', event => event.preventDefault());
        renderFuture();
    });
})();
