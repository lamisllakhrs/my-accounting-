(() => {
    'use strict';

    const codes = { en: 'en-US', fr: 'fr-FR', ar: 'ar-u-nu-arab' };
    let language = 'en';

    try {
        const remembered = localStorage.getItem('money-map-language');
        if (Object.hasOwn(codes, remembered)) language = remembered;
    } catch {
        // The interface still works when browser storage is disabled.
    }

    function t(key, values = {}) {
        const translation = Object.hasOwn(window.moneyTranslations || {}, key) && window.moneyTranslations[key];
        const text = (language === 'fr' && translation?.[0]) || (language === 'ar' && translation?.[1]) || key;
        return text.replace(/\{([a-zA-Z]+)\}/g, (original, name) => (
            Object.hasOwn(values, name) ? values[name] : original
        ));
    }

    function apply() {
        document.documentElement.lang = language;
        document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
        document.querySelectorAll('[data-language-select]').forEach(picker => { picker.value = language; });
        document.querySelectorAll('[data-i18n]').forEach(element => {
            element.textContent = t(element.dataset.i18n);
        });
        document.querySelectorAll('[data-i18n-aria]').forEach(element => {
            element.setAttribute('aria-label', t(element.dataset.i18nAria));
        });
        document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
            element.placeholder = t(element.dataset.i18nPlaceholder);
        });
        document.dispatchEvent(new Event('money:language'));
    }

    function formatMoney(formatter, amount) {
        if (language !== 'ar') return formatter.format(amount);
        return formatter.formatToParts(amount).map(({ type, value }) => type === 'currency' ? '$' : value).join('');
    }

    window.moneyLocale = { t, formatMoney, code: () => codes[language], language: () => language };

    document.addEventListener('DOMContentLoaded', () => {
        apply();
        document.querySelectorAll('[data-language-select]').forEach(picker => {
            picker.addEventListener('change', event => {
                if (!Object.hasOwn(codes, event.target.value)) return;
                language = event.target.value;
                try {
                    localStorage.setItem('money-map-language', language);
                } catch {
                    // This language choice lasts for the current page.
                }
                apply();
            });
        });
    });
})();
