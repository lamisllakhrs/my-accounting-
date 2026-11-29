<?php

declare(strict_types=1);

function buildReport(array $state, string $month, string $today): array
{
    $settings = $state['settings'];
    $currentMonth = substr($today, 0, 7);
    $monthStart = new DateTimeImmutable($month . '-01');
    $monthEnd = $monthStart->modify('last day of this month')->format('Y-m-d');
    $lastDate = min($today, $monthEnd);

    $incomeSchedule = [];
    foreach ($settings['monthlyIncome'] as $setting) {
        $incomeSchedule[$setting['month']] = $setting['amount'];
    }

    $totals = [];
    $monthlyIncome = 0;
    $firstMonth = new DateTimeImmutable($settings['startMonth'] . '-01');
    for ($cursor = $firstMonth; $cursor->format('Y-m') <= $currentMonth; $cursor = $cursor->modify('+1 month')) {
        $key = $cursor->format('Y-m');
        $monthlyIncome = $incomeSchedule[$key] ?? $monthlyIncome;
        $totals[$key] = ['income' => $monthlyIncome, 'spent' => 0, 'monthlyIncome' => $monthlyIncome];
    }
    if (!isset($totals[$month])) {
        throw new InvalidArgumentException('Choose a month in the tracked date range.');
    }

    $categorySpending = [];
    $debtPayments = [];
    $elapsedDays = (int) substr($lastDate, 8, 2);
    $daySpending = array_fill(1, $elapsedDays, 0);
    foreach ($state['transactions'] as $transaction) {
        $date = $transaction['date'];
        $transactionMonth = substr($date, 0, 7);
        if ($date > $today || !isset($totals[$transactionMonth])) {
            continue;
        }

        $amount = $transaction['amount'];
        if ($transaction['type'] === 'income') {
            $totals[$transactionMonth]['income'] += $amount;
            continue;
        }

        $totals[$transactionMonth]['spent'] += $amount;
        if ($transactionMonth === $month) {
            $category = $transaction['categoryId'];
            $categorySpending[$category] = ($categorySpending[$category] ?? 0) + $amount;
            $day = (int) substr($date, 8, 2);
            $daySpending[$day] += $amount;
        }

        $debt = $transaction['debtId'] ?? null;
        if ($debt !== null && $date <= $lastDate) {
            $debtPayments[$debt] = ($debtPayments[$debt] ?? 0) + $amount;
        }
    }

    $history = [];
    $openingCash = $settings['openingCash'];
    $spendingThroughMonth = 0;
    $monthsThroughMonth = 0;
    foreach ($totals as $key => $total) {
        $flow = $total['income'] - $total['spent'];
        $history[] = [
            'month' => $key,
            'income' => $total['income'],
            'spent' => $total['spent'],
            'cashFlow' => $flow,
        ];
        if ($key < $month) {
            $openingCash += $flow;
        }
        if ($key <= $month) {
            $spendingThroughMonth += $total['spent'];
            $monthsThroughMonth++;
        }
    }

    $selected = $totals[$month];
    $spent = $selected['spent'];
    $cashFlow = $selected['income'] - $spent;
    $cash = $openingCash + $cashFlow;

    $owed = 0;
    $due = 0;
    $debtBalances = [];
    $categoryDebts = [];
    $categoryBills = [];
    foreach ($state['debts'] as $debt) {
        if ($debt['date'] > $lastDate) {
            continue;
        }
        $id = $debt['id'];
        $balance = max(0, $debt['amount'] - ($debtPayments[$id] ?? 0));
        $debtBalances[$id] = $balance;
        $owed += $balance;
        $category = $debt['categoryId'];
        $categoryDebts[$category] = ($categoryDebts[$category] ?? 0) + $balance;

        $dueDate = $debt['dueDate'] ?? null;
        if ($dueDate !== null && $dueDate !== '' && $dueDate <= $monthEnd) {
            $categoryBills[$category] = ($categoryBills[$category] ?? 0) + $balance;
            $due += $balance;
        }
    }

    $assets = 0;
    foreach ($state['assets'] as $asset) {
        if ($asset['date'] <= $lastDate) {
            $assets += $asset['amount'];
        }
    }

    $categories = [];
    $topCategoryId = null;
    $topCategorySpent = 0;
    foreach ($state['categories'] as $category) {
        if (($category['createdMonth'] ?? $settings['startMonth']) > $month) {
            continue;
        }

        $id = $category['id'];
        $budget = reportCategoryBudget($category, $month);
        $categorySpent = $categorySpending[$id] ?? 0;
        $categoryOwed = $categoryBills[$id] ?? 0;
        $categories[] = [
            'id' => $id,
            'name' => $category['name'],
            'color' => $category['color'],
            'budget' => $budget,
            'spent' => $categorySpent,
            'owed' => $categoryOwed,
            'totalOwed' => $categoryDebts[$id] ?? 0,
            'remaining' => $budget - $categorySpent - $categoryOwed,
        ];
        if ($categorySpent > $topCategorySpent) {
            $topCategoryId = $id;
            $topCategorySpent = $categorySpent;
        }
    }

    $daily = [];
    $weekSpending = array_fill(0, 5, 0);
    foreach ($daySpending as $day => $daySpent) {
        $daily[] = ['date' => sprintf('%s-%02d', $month, $day), 'spent' => $daySpent];
        $weekSpending[intdiv($day - 1, 7)] += $daySpent;
    }

    $weeks = [];
    $topWeek = null;
    $daysInMonth = (int) $monthStart->format('t');
    $monthName = $monthStart->format('M');
    foreach ($weekSpending as $index => $weekSpent) {
        $firstDay = $index * 7 + 1;
        if ($firstDay > $daysInMonth) {
            break;
        }
        $lastDay = min($firstDay + 6, $daysInMonth);
        $range = $firstDay === $lastDay ? (string) $firstDay : $firstDay . '–' . $lastDay;
        $week = [
            'label' => $monthName . ' ' . $range,
            'start' => sprintf('%s-%02d', $month, $firstDay),
            'end' => sprintf('%s-%02d', $month, $lastDay),
            'spent' => $weekSpent,
        ];
        $weeks[] = $week;
        if ($weekSpent > ($topWeek['spent'] ?? 0)) {
            $topWeek = $week;
        }
    }

    $dailySpending = $spent / $elapsedDays;
    return [
        'month' => $month,
        'months' => array_reverse(array_keys($totals)),
        'history' => array_reverse($history),
        'lastDate' => $lastDate,
        'monthEnd' => $monthEnd,
        'income' => $selected['income'],
        'spent' => $spent,
        'cashFlow' => $cashFlow,
        'cash' => $cash,
        'netWorth' => $cash + $assets - $owed,
        'openingCash' => $openingCash,
        'monthlyIncome' => $selected['monthlyIncome'],
        'availableAfterBills' => $cash - $due,
        'assets' => $assets,
        'owed' => $owed,
        'due' => $due,
        'categories' => $categories,
        'daily' => $daily,
        'weeks' => $weeks,
        'topWeek' => $topWeek,
        'averages' => [
            'day' => (int) round($dailySpending),
            'week' => (int) round($dailySpending * 7),
            'month' => (int) round($spendingThroughMonth / $monthsThroughMonth),
        ],
        'insights' => [
            'topCategoryId' => $topCategoryId,
            'topCategorySpent' => $topCategorySpent,
            'topCategoryShare' => $spent > 0 ? round($topCategorySpent / $spent * 100, 1) : 0,
        ],
        'debtBalances' => (object) $debtBalances,
    ];
}

function reportCategoryBudget(array $category, string $month): int
{
    if (empty($category['budgets'])) {
        return $category['budget'];
    }

    $schedule = [];
    foreach ($category['budgets'] as $setting) {
        $schedule[$setting['month']] = $setting['amount'];
    }
    ksort($schedule);

    $budget = reset($schedule);
    foreach ($schedule as $effectiveMonth => $amount) {
        if ($effectiveMonth > $month) {
            break;
        }
        $budget = $amount;
    }
    return $budget;
}
