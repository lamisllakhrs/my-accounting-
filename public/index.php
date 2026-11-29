<?php
declare(strict_types=1);

header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");

function icon(string $name): string
{
    return '<svg class="icon" aria-hidden="true"><use href="#ico-' . $name . '"></use></svg>';
}

function label(string $english): string
{
    $safe = htmlspecialchars($english, ENT_QUOTES, 'UTF-8');
    return '<span data-i18n="' . $safe . '">' . $safe . '</span>';
}

$icons = [
    'grid' => '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
    'category' => '<path d="M20.4 12.8 12.8 20.4a2 2 0 0 1-2.8 0l-7-7V4a1 1 0 0 1 1-1h9.4l7 7a2 2 0 0 1 0 2.8Z"/><path d="M7.5 7.5h.01"/>',
    'arrows' => '<path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4"/>',
    'receipt' => '<path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6m-6 4h6"/>',
    'wallet' => '<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7m18 6h-5a2 2 0 1 0 0 4h5"/>',
    'calendar' => '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
    'history' => '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    'spark' => '<path d="M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3.5 3.5m7 7L19 19M19 5l-3.5 3.5m-7 7L5 19"/><circle cx="12" cy="12" r="3"/>',
    'settings' => '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-1.9 1.9-.06-.06A1.65 1.65 0 0 0 16 18.4a1.65 1.65 0 0 0-1 1.5v.1h-3v-.1a1.65 1.65 0 0 0-1-1.5 1.65 1.65 0 0 0-1.82.33l-.06.06-1.9-1.9.06-.06A1.65 1.65 0 0 0 7.6 15a1.65 1.65 0 0 0-1.5-1h-.1v-3h.1a1.65 1.65 0 0 0 1.5-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06 1.9-1.9.06.06A1.65 1.65 0 0 0 11 6.6a1.65 1.65 0 0 0 1-1.5V5h3v.1a1.65 1.65 0 0 0 1 1.5 1.65 1.65 0 0 0 1.82-.33l.06-.06 1.9 1.9-.06.06A1.65 1.65 0 0 0 19.4 10a1.65 1.65 0 0 0 1.5 1h.1v3h-.1a1.65 1.65 0 0 0-1.5 1Z" transform="translate(-1.4 -.5)"/>',
    'plus' => '<path d="M12 5v14M5 12h14"/>',
    'chevron-left' => '<path d="m14 6-6 6 6 6"/>',
    'chevron-right' => '<path d="m10 6 6 6-6 6"/>',
    'chevron-down' => '<path d="m6 9 6 6 6-6"/>',
    'globe' => '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2 2 3 5 3 9s-1 7-3 9c-2-2-3-5-3-9s1-7 3-9Z"/>',
    'out' => '<path d="M4 16v4h16v-4M12 16V4m-5 5 5-5 5 5"/>',
    'in' => '<path d="M4 16v4h16v-4M12 4v11m-5-5 5 5 5-5"/>',
    'worth' => '<path d="M3 20h18M6 16v-4m6 4V8m6 8V4"/>',
    'bulb' => '<path d="M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0c-.6.5-1 1-1 2H9c0-1-.4-1.5-1-2Z"/>',
    'close' => '<path d="m6 6 12 12M18 6 6 18"/>',
    'menu' => '<path d="M4 6h16M4 12h16M4 18h16"/>',
    'file' => '<path d="M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6m-6 4h6"/>',
    'info' => '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
];

function panelHeading(string $title, string $description = ''): void
{
    echo '<div class="section-copy"><h2>' . label($title) . '</h2>';
    if ($description !== '') {
        echo '<p>' . label($description) . '</p>';
    }
    echo '</div>';
}

function button(string $text, string $open, string $class = 'secondary'): void
{
    echo '<button type="button" class="button ' . $class . '" data-editor-only data-open="' . $open . '">' . icon('plus') . label($text) . '</button>';
}

function dialogHeading(string $title, string $id = ''): void
{
    echo '<div class="dialog-heading"><h2' . ($id === '' ? '' : ' id="' . $id . '"') . '>' . label($title) . '</h2>';
    echo '<button type="button" class="icon-button" data-close aria-label="Close" data-i18n-aria="Close">' . icon('close') . '</button></div>';
}

function formFooter(string $save): void
{
    echo '<p class="form-error" role="alert" data-form-error hidden></p>';
    echo '<div class="dialog-actions"><button type="button" class="button secondary" data-close>' . label('Cancel') . '</button>';
    echo '<button type="submit" class="button primary">' . label($save) . '</button></div>';
}

function activityTabs(string $selected): void
{
    echo '<nav class="activity-tabs" aria-label="Activity views" data-i18n-aria="Activity views">';
    foreach (['transactions' => 'Transactions', 'receipts' => 'Receipts'] as $view => $text) {
        $active = $view === $selected;
        echo '<button type="button" class="activity-tab' . ($active ? ' is-active' : '') . '" data-view="' . $view . '"'
            . ($active ? ' aria-current="page"' : '') . '>' . label($text) . '</button>';
    }
    echo '</nav>';
}

function languagePicker(string $id): void
{
    echo '<div class="language-picker">' . icon('globe')
        . '<select id="' . $id . '" data-language-select aria-label="Language" data-i18n-aria="Language">'
        . '<option value="en">English</option><option value="fr">Français</option><option value="ar">العربية</option>'
        . '</select>' . icon('chevron-down') . '</div>';
}

$hosted = getenv('MONEY_MAP_HOSTED') === '1';
$assetPrefix = $hosted ? '/' : '';
?>
<!doctype html>
<html lang="en" dir="ltr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#0b1017">
    <title>Money Map</title>
    <link rel="icon" type="image/svg+xml" href="<?= $assetPrefix ?>mark.svg">
    <link rel="stylesheet" href="<?= $assetPrefix ?>styles.css">
    <script src="<?= $assetPrefix ?>locale-markup.js" defer></script>
    <script src="<?= $assetPrefix ?>locale-errors.js" defer></script>
    <script src="<?= $assetPrefix ?>locale-app.js" defer></script>
    <script src="<?= $assetPrefix ?>locale-extras.js" defer></script>
    <?php if ($hosted): ?>
        <script src="/locale-auth.js" defer></script>
    <?php endif ?>
    <script src="<?= $assetPrefix ?>locale.js" defer></script>
    <script src="<?= $assetPrefix ?>extras.js" defer></script>
    <?php if ($hosted): ?>
        <script src="/auth-client.js" defer></script>
    <?php endif ?>
    <script src="<?= $assetPrefix ?>app.js" defer></script>
</head>
<body<?= $hosted ? ' data-hosted="true"' : '' ?>>
<svg class="icon-library" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <?php foreach ($icons as $name => $drawing): ?>
        <symbol id="ico-<?= $name ?>" viewBox="0 0 24 24"><?= $drawing ?></symbol>
    <?php endforeach ?>
</svg>
<?php if ($hosted): ?>
    <noscript><p class="loading-state"><?= label('Enable JavaScript to sign in to Money Map.') ?></p></noscript>
    <main id="auth-shell" class="auth-shell" hidden>
        <header class="auth-header">
            <a class="brand auth-brand" href="/" aria-label="Money Map">
                <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
                <span>Money<span class="brand-accent">Map</span></span>
            </a>
            <?php languagePicker('auth-language-select') ?>
        </header>
        <div class="auth-layout">
            <section class="auth-aside">
                <h1><?= label('Personal finance') ?></h1>
                <p><?= label('Track spending, receipts, and balances in one workspace.') ?></p>
            </section>
            <section class="auth-card" aria-labelledby="auth-heading">
                <h2 id="auth-heading"><?= label('Sign in') ?></h2>
                <p id="auth-description"><?= label('Sign in to access your account.') ?></p>
                <div class="auth-tabs" id="auth-tabs">
                    <button type="button" class="auth-tab" data-auth-mode="login" aria-pressed="true"><?= label('Sign in') ?></button>
                    <button type="button" class="auth-tab" data-auth-mode="signup" aria-pressed="false"><?= label('Create account') ?></button>
                </div>
                <form id="auth-form" class="auth-form" method="post">
                    <label id="auth-email-field"><?= label('Email address') ?><input name="email" type="email" autocomplete="email" required></label>
                    <label id="auth-password-field"><?= label('Password') ?><input name="password" type="password" autocomplete="current-password" required></label>
                    <p id="auth-feedback" class="auth-feedback" role="status" hidden></p>
                    <button id="auth-submit" type="submit" class="button primary"><?= label('Sign in') ?></button>
                </form>
                <button type="button" class="text-button auth-forgot" data-auth-mode="forgot"><?= label('Forgot password?') ?></button>
            </section>
        </div>
    </main>
    <div id="auth-loading" class="loading-state" role="status" aria-busy="true"><?= label('Checking your session…') ?></div>
<?php endif ?>
<div class="app-shell" id="app-shell"<?= $hosted ? ' hidden' : '' ?>>
    <aside id="app-sidebar" class="sidebar">
        <a class="brand" href="#overview" data-view-link="overview" aria-label="Money Map">
            <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
            <span>Money<span class="brand-accent">Map</span></span>
        </a>
        <?php if ($hosted): ?>
            <nav class="workspace-switch" aria-label="Account views" data-i18n-aria="Account views">
                <a class="workspace-link" href="/workspace"><?= label('Workspace') ?></a>
                <a class="workspace-link" href="/observer"><?= label('Observer') ?></a>
            </nav>
        <?php endif ?>
        <nav class="nav" aria-label="Main navigation" data-i18n-aria="Main navigation">
            <?php foreach ([
                'overview' => ['grid', 'Overview'],
                'categories' => ['category', 'Spending'],
                'transactions' => ['arrows', 'Activity'],
                'history' => ['history', 'History'],
                'future' => ['spark', 'Savings'],
            ] as $view => [$graphic, $text]): ?>
                <button type="button" class="nav-link<?= $view === 'overview' ? ' is-active' : '' ?>" data-view="<?= $view ?>"<?= $view === 'transactions' ? ' data-activity-home' : '' ?><?= $view === 'overview' ? ' aria-current="page"' : '' ?><?= $view === 'future' ? ' data-editor-only' : '' ?>><?= icon($graphic) ?><?= label($text) ?></button>
            <?php endforeach ?>
        </nav>
        <div class="sidebar-footer" data-editor-only>
            <button type="button" class="nav-link" data-view="settings"><?= icon('settings') ?><?= label('Settings') ?></button>
        </div>
    </aside>
    <button class="sidebar-scrim" type="button" data-menu-dismiss tabindex="-1" aria-hidden="true"></button>
    <main class="main" id="main">
        <header class="topbar">
            <div class="topbar-left">
                <button id="mobile-menu" type="button" class="icon-button" aria-expanded="false" aria-controls="app-sidebar" aria-label="Menu" data-i18n-aria="Menu"><?= icon('menu') ?></button>
                <span class="workspace-label"><?= label('Personal finance') ?></span>
            </div>
            <div class="topbar-actions">
                <?php languagePicker('language-select') ?>
                <?php if ($hosted): ?>
                    <div class="account-menu">
                        <bdi id="account-email" class="account-email"></bdi>
                        <button id="sign-out-button" type="button" class="text-button"><?= label('Sign out') ?></button>
                    </div>
                <?php endif ?>
            </div>
        </header>
        <div class="main-inner">
            <header class="page-header">
                <div class="page-intro">
                    <h1 id="page-title">Money overview</h1>
                    <p id="page-description">See what came in, what went out, and what’s left.</p>
                </div>
                <div class="page-actions">
                    <div class="period-controls" id="period-controls">
                        <button class="period-button" type="button" id="previous-month" aria-label="Previous month" data-i18n-aria="Previous month" disabled><?= icon('chevron-left') ?></button>
                        <div class="period-select">
                            <?= icon('calendar') ?>
                            <select id="month-select" aria-label="Choose a month" data-i18n-aria="Choose a month"></select>
                            <?= icon('chevron-down') ?>
                        </div>
                        <button class="period-button" type="button" id="next-month" aria-label="Next month" data-i18n-aria="Next month" disabled><?= icon('chevron-right') ?></button>
                    </div>
                    <?= button('Add transaction', 'transaction', 'primary') ?>
                </div>
            </header>
            <?php if ($hosted): ?>
                <p class="observer-note" id="observer-note" hidden><?= icon('info') ?><?= label('Read-only view of your account.') ?></p>
            <?php endif ?>

            <section data-panel="overview" class="panel">
                <article class="card getting-started" id="getting-started" data-editor-only hidden>
                    <div>
                        <?php panelHeading('Start with your numbers', 'Set your income and opening balance, then record the money you spend.') ?>
                        <p class="supporting-text"><?= label('Examples: $3,200 monthly income or $45 for groceries.') ?></p>
                    </div>
                    <div class="getting-started-actions">
                        <button type="button" class="button secondary" data-view="settings"><?= label('Set up income') ?></button>
                        <?php button('Add expense', 'transaction') ?>
                    </div>
                </article>
                <div class="metrics">
                    <?php foreach ([
                        ['cash', 'wallet', 'Available money'],
                        ['spent', 'out', 'Spent this month'],
                        ['flow', 'arrows', 'Monthly cash flow'],
                        ['worth', 'worth', 'Net worth'],
                    ] as [$key, $graphic, $text]): ?>
                        <article class="metric<?= $key === 'cash' ? ' metric-primary' : '' ?>">
                            <div class="metric-top"><div class="metric-icon metric-icon-<?= $key ?>"><?= icon($graphic) ?></div><p><?= label($text) ?></p></div>
                            <strong id="<?= $key ?>-value" class="metric-value">—</strong>
                            <p id="<?= $key ?>-caption" class="metric-caption"></p>
                        </article>
                    <?php endforeach ?>
                </div>

                <div class="dashboard-charts">
                    <article class="card">
                        <?php panelHeading('Spending by category') ?>
                        <div class="donut-layout">
                            <div id="spending-ring" class="ring">
                                <div class="ring-hole"><strong id="ring-total">—</strong><span><?= label('Total spent') ?></span></div>
                            </div>
                            <div id="chart-legend" class="chart-legend"></div>
                        </div>
                    </article>
                    <article class="card weekly-card">
                        <?php panelHeading('Spending by week') ?>
                        <div id="weekly-bars" class="weekly-bars"></div>
                        <p id="top-week" class="top-week"></p>
                    </article>
                </div>

                <article class="card insight-card">
                    <div class="insight-copy">
                        <div class="insight-icon"><?= icon('bulb') ?></div>
                        <div><?php panelHeading('Where did my money go?') ?><p id="insight-spotlight"></p></div>
                    </div>
                    <div class="averages">
                        <p><span><?= label('Average per day') ?></span><strong id="average-day">—</strong></p>
                        <p><span><?= label('Average per week') ?></span><strong id="average-week">—</strong></p>
                        <p><span><?= label('Average per month') ?></span><strong id="average-month">—</strong></p>
                    </div>
                </article>

                <div class="dashboard-lower">
                    <article class="card">
                        <div class="card-header"><?php panelHeading('Category budgets') ?><button class="text-button" type="button" data-view="categories"><?= label('See all') ?></button></div>
                        <div id="overview-categories" class="budget-list"></div>
                    </article>
                    <article class="card">
                        <div class="card-header"><?php panelHeading('Recent transactions') ?><button class="text-button" type="button" data-view="transactions"><?= label('See all') ?></button></div>
                        <div id="recent-transactions" class="item-list"></div>
                    </article>
                </div>
            </section>

            <section data-panel="categories" class="panel" hidden>
                <article class="card">
                    <div class="card-header"><?php panelHeading('Category budgets', 'Set a monthly limit for each category and see how much is left.') ?><?= button('Add category', 'category') ?></div>
                    <div id="category-list" class="budget-list category-grid"></div>
                </article>
                <article class="card flow-card">
                    <?php panelHeading('Money flow', 'Follow your monthly income into spending and cash left over.') ?>
                    <div id="money-flow"></div>
                </article>
            </section>

            <section data-panel="transactions" class="panel" hidden>
                <article class="card">
                    <div class="card-header"><?php activityTabs('transactions') ?></div>
                    <div id="transaction-list" class="item-list"></div>
                </article>
            </section>

            <section data-panel="receipts" class="panel" hidden>
                <article class="card">
                    <div class="card-header"><?php activityTabs('receipts') ?><?= button('Attach proof', 'receipt') ?></div>
                    <p class="supporting-text"><?= label('Keep a receipt or payment screenshot with the matching expense.') ?></p>
                    <div id="receipt-list" class="item-list"></div>
                </article>
            </section>

            <section data-panel="history" class="panel" hidden>
                <article class="card">
                    <?php panelHeading('Previous and current months', 'Open a month to see the spending and balances for that period.') ?>
                    <div id="history-list" class="item-list"></div>
                </article>
            </section>

            <section data-panel="future" class="panel" hidden>
                <div class="dashboard-lower future-layout">
                    <article class="card">
                        <?php panelHeading('Try a savings plan', 'See how regular saving might add up over time.') ?>
                        <form id="future-form" class="standalone-form">
                            <label><?= label('Savings today ($)') ?><input name="starting" type="number" min="0" max="999999999" step="0.01" placeholder="1000" required></label>
                            <label><?= label('Save each month ($)') ?><input name="monthly" type="number" min="0" max="999999999" step="0.01" placeholder="250" required></label>
                            <label><?= label('Years to save') ?><input name="years" type="number" min="1" max="50" step="1" placeholder="5" required></label>
                            <label><?= label('Assumed yearly return (%)') ?><input name="rate" type="number" min="0" max="25" step="0.1" value="0" required></label>
                            <p class="supporting-text"><?= label('Use 0% to see how much you’d save from deposits alone.') ?></p>
                        </form>
                    </article>
                    <article class="card simulator-results">
                        <?php panelHeading('Future you') ?>
                        <div id="future-result" aria-live="polite"></div>
                    </article>
                </div>
            </section>

            <section data-panel="settings" class="panel" hidden>
                <article class="card settings-card">
                    <?php panelHeading('Your starting numbers', 'Set the cash you started with and the income you receive regularly.') ?>
                    <form id="settings-form" class="standalone-form">
                        <label><?= label('Starting cash ($)') ?><input name="openingCash" type="number" step="0.01" placeholder="500" required><small><?= label('Your cash and bank balance before your first tracked month.') ?></small></label>
                        <label><?= label('Regular monthly income ($)') ?><input name="monthlyIncome" type="number" min="0" step="0.01" placeholder="3200" required><small><?= label('Added on the first day of each month from the month you choose.') ?></small></label>
                        <label><?= label('Apply income from') ?><input name="month" type="month" required></label>
                        <p class="form-error" role="alert" data-form-error hidden></p>
                        <div class="dialog-actions"><button class="button primary" type="submit"><?= label('Save settings') ?></button></div>
                    </form>
                </article>
                <details class="card balance-settings">
                    <summary><?= label('Assets and debts for net worth') ?></summary>
                    <div class="dashboard-lower balance-settings-grid">
                        <div>
                            <div class="card-header"><?php panelHeading('Other assets') ?><?= button('Add asset', 'asset') ?></div>
                            <div id="assets-list" class="item-list"></div>
                        </div>
                        <div>
                            <div class="card-header"><?php panelHeading('Unpaid bills and debts') ?><?= button('Add debt', 'debt') ?></div>
                            <div id="debts-list" class="item-list"></div>
                        </div>
                    </div>
                </details>
            </section>
        </div>
    </main>
</div>

<div id="notice" class="toast" role="status" aria-live="polite" hidden></div>

<dialog id="transaction-dialog" aria-labelledby="transaction-dialog-title">
    <?php dialogHeading('Add transaction', 'transaction-dialog-title') ?>
    <form id="transaction-form">
        <input name="id" type="hidden">
        <label><?= label('Type') ?><select name="type"><option value="expense" data-i18n="Expense">Expense</option><option value="income" data-i18n="Extra income">Extra income</option></select></label>
        <div class="form-columns">
            <label><?= label('Amount ($)') ?><input name="amount" type="number" min="0.01" step="0.01" placeholder="45.00" required></label>
            <label><?= label('Date') ?><input name="date" type="date" required></label>
        </div>
        <div id="expense-fields"><label><?= label('Category') ?><select name="categoryId"></select></label></div>
        <div id="debt-field"><label><?= label('Pay down a bill or debt') ?><select name="debtId"></select></label></div>
        <label><?= label('What was it for?') ?><input name="note" type="text" maxlength="160" data-i18n-placeholder="For example, groceries" placeholder="For example, groceries"></label>
        <?php formFooter('Save transaction') ?>
    </form>
</dialog>

<dialog id="category-dialog" aria-labelledby="category-dialog-title">
    <?php dialogHeading('Add category', 'category-dialog-title') ?>
    <form id="category-form">
        <input name="id" type="hidden">
        <label><?= label('Category name') ?><input name="name" type="text" maxlength="40" required></label>
        <label><?= label('Monthly limit ($)') ?><input name="budget" type="number" min="0" step="0.01" required><small><?= label('Enter 0 to track spending without a limit.') ?></small></label>
        <label class="color-label"><?= label('Chart color') ?><input name="color" type="color" value="#57c9ac"></label>
        <?php formFooter('Save category') ?>
    </form>
</dialog>

<dialog id="debt-dialog" aria-labelledby="debt-dialog-title">
    <?php dialogHeading('Add debt', 'debt-dialog-title') ?>
    <form id="debt-form">
        <input name="id" type="hidden">
        <label><?= label('Bill or debt name') ?><input name="name" type="text" maxlength="100" required></label>
        <div class="form-columns">
            <label><?= label('Amount ($)') ?><input name="amount" type="number" min="0.01" step="0.01" required></label>
            <label><?= label('Category') ?><select name="categoryId" required></select></label>
        </div>
        <div class="form-columns">
            <label><?= label('Date recorded') ?><input name="date" type="date" required></label>
            <label><?= label('Due date (optional)') ?><input name="dueDate" type="date"></label>
        </div>
        <?php formFooter('Save debt') ?>
    </form>
</dialog>

<dialog id="asset-dialog" aria-labelledby="asset-dialog-title">
    <?php dialogHeading('Add asset', 'asset-dialog-title') ?>
    <form id="asset-form">
        <input name="id" type="hidden">
        <label><?= label('Asset name') ?><input name="name" type="text" maxlength="100" required></label>
        <div class="form-columns">
            <label><?= label('Value ($)') ?><input name="amount" type="number" min="0.01" step="0.01" required></label>
            <label><?= label('Date recorded') ?><input name="date" type="date" required></label>
        </div>
        <?php formFooter('Save asset') ?>
    </form>
</dialog>

<dialog id="receipt-dialog" aria-labelledby="receipt-dialog-title">
    <?php dialogHeading('Attach proof', 'receipt-dialog-title') ?>
    <form id="receipt-form" enctype="multipart/form-data">
        <label><?= label('Payment') ?><select name="transactionId" required></select></label>
        <label><?= label('Choose file') ?><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required><small><?= label($hosted ? 'PDF, JPEG, PNG, or WebP. Up to 4 MB.' : 'PDF, JPEG, PNG, or WebP. Up to 5 MB.') ?></small></label>
        <?php formFooter('Save proof') ?>
    </form>
</dialog>
</body>
</html>
