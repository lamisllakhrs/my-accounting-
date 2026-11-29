<?php

declare(strict_types=1);

require dirname(__DIR__) . '/src/store.php';
require dirname(__DIR__) . '/src/analytics.php';

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

function respond(array $payload, int $status = 200): void
{
    $json = json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo $json;
}

function inputFields(): array
{
    $body = file_get_contents('php://input', false, null, 0, 65537);
    if ($body === false || strlen($body) > 65536) {
        throw new RequestError('This request is too large.', 413);
    }
    try {
        $fields = json_decode($body, true, 16, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new RequestError('Please send a valid request.', 400);
    }
    if (!is_array($fields)) {
        throw new RequestError('Please send a valid request.', 400);
    }
    return $fields;
}

function fieldText(mixed $value, int $maxLength, string $message, bool $required = true): string
{
    if ($value === null && !$required) {
        return '';
    }
    if (!is_string($value)) {
        throw new RequestError($message);
    }
    $value = trim($value);
    $characters = preg_match_all('/./us', $value);
    if ($characters === false || $characters > $maxLength || ($required && $characters === 0)) {
        throw new RequestError($message);
    }
    return $value;
}

function fieldAmount(mixed $value, string $message, int $minimum = 0): int
{
    if (!is_int($value) || $value < $minimum || $value > 100000000000) {
        throw new RequestError($message);
    }
    return $value;
}

function recordDate(mixed $value, array $state, string $today): string
{
    if (!validDate($value) || $value < $state['settings']['startMonth'] . '-01' || $value > $today) {
        throw new RequestError('Choose a date between the start of tracking and today.');
    }
    return $value;
}

function findIndex(array $entries, mixed $id, string $message): int
{
    foreach ($entries as $index => $entry) {
        if ($entry['id'] === $id) {
            return $index;
        }
    }
    throw new RequestError($message, 404);
}

function entryCategory(array $state, mixed $id, string $date): array
{
    $category = $state['categories'][findIndex($state['categories'], $id, 'Choose a spending category.')];
    if (isset($category['createdMonth']) && $category['createdMonth'] > substr($date, 0, 7)) {
        throw new RequestError('Choose a category available on that date.');
    }
    return $category;
}

function timedAmount(array $history, string $month, int $amount): array
{
    $entries = array_column($history, 'amount', 'month');
    $entries[$month] = $amount;
    ksort($entries, SORT_STRING);
    return array_map(static fn(string $date, int $cents): array => ['month' => $date, 'amount' => $cents], array_keys($entries), array_values($entries));
}

function reportMonth(mixed $requested, array $state, string $today): string
{
    $current = substr($today, 0, 7);
    $month = $requested ?? $current;
    if (!validMonth($month) || $month > $current) {
        throw new RequestError('Choose a valid month up to the current month.');
    }
    return max($month, $state['settings']['startMonth']);
}

function transactionEntry(array $input, array $state, string $today, string $id): array
{
    $date = recordDate($input['date'] ?? null, $state, $today);
    $type = $input['type'] ?? null;
    if ($type !== 'income' && $type !== 'expense') {
        throw new RequestError('Choose money in or money out.');
    }
    $amount = fieldAmount($input['amount'] ?? null, 'Enter an amount greater than zero.', 1);
    $note = fieldText($input['note'] ?? null, 160, 'Keep the transaction description within 160 characters.', false);
    $categoryId = null;
    $debtId = null;
    if ($type === 'expense') {
        $categoryId = $input['categoryId'] ?? null;
        $debtId = ($input['debtId'] ?? '') === '' ? null : $input['debtId'];
        if ($debtId !== null) {
            $debt = $state['debts'][findIndex($state['debts'], $debtId, 'That amount owed no longer exists.')];
            if ($date < $debt['date']) {
                throw new RequestError('Choose a payment date on or after the debt date.');
            }
            $remaining = $debt['amount'];
            foreach ($state['transactions'] as $entry) {
                if ($entry['id'] !== $id && ($entry['debtId'] ?? null) === $debtId) {
                    $remaining -= $entry['amount'];
                }
            }
            if ($amount > $remaining) {
                throw new RequestError('The payment exceeds the amount still owed.');
            }
            $categoryId = $debt['categoryId'];
        }
        $categoryId = entryCategory($state, $categoryId, $date)['id'];
    }
    return compact('id', 'date', 'type', 'amount', 'categoryId', 'note', 'debtId');
}

function saveCategory(array $input, array $state, string $selectedMonth, string $today): array
{
    $month = reportMonth($input['month'] ?? $selectedMonth, $state, $today);
    $name = fieldText($input['name'] ?? null, 40, 'Enter a category name within 40 characters.');
    $color = $input['color'] ?? null;
    if (!is_string($color) || preg_match('/^#[0-9a-fA-F]{6}$/D', $color) !== 1) {
        throw new RequestError('Choose a valid category color.');
    }
    $amount = fieldAmount($input['budget'] ?? null, 'Enter a category limit of zero or more.');
    $id = $input['id'] ?? null;
    foreach ($state['categories'] as $category) {
        if ($category['id'] !== $id && strcasecmp($category['name'], $name) === 0) {
            throw new RequestError('That category name already exists.');
        }
    }
    if ($id === null || $id === '') {
        $state['categories'][] = ['id' => newId(), 'name' => $name, 'color' => strtolower($color), 'budget' => $amount, 'createdMonth' => $month, 'budgets' => [['month' => $month, 'amount' => $amount]]];
        return $state;
    }
    $index = findIndex($state['categories'], $id, 'That category could not be found.');
    $category = $state['categories'][$index];
    $previousBudgets = $category['budgets'] ?? [['month' => $category['createdMonth'] ?? $state['settings']['startMonth'], 'amount' => $category['budget']]];
    $category['budgets'] = timedAmount($previousBudgets, $month, $amount);
    $category['budget'] = $category['budgets'][array_key_last($category['budgets'])]['amount'];
    $category['name'] = $name;
    $category['color'] = strtolower($color);
    if (isset($category['createdMonth'])) {
        $category['createdMonth'] = min($category['createdMonth'], $month);
    }
    $state['categories'][$index] = $category;
    return $state;
}

function uploadedReceipt(array $input, array $state, string $today, ?string &$createdPath): array
{
    $transactionId = $input['transactionId'] ?? null;
    findIndex($state['transactions'], $transactionId, 'Choose a payment or transaction for this receipt.');
    $file = $_FILES['file'] ?? null;
    if (!is_array($file) || !isset($file['error'], $file['tmp_name'], $file['size'], $file['name'])) {
        throw new RequestError('Choose a PDF or image up to 5 MB.');
    }
    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
        throw new RequestError('The receipt must be 5 MB or smaller.', 413);
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_string($file['tmp_name']) || !is_uploaded_file($file['tmp_name'])) {
        throw new RequestError('The receipt could not be uploaded.');
    }
    $actualSize = filesize($file['tmp_name']);
    if ($actualSize === false || $actualSize < 1 || $actualSize > MAX_RECEIPT_BYTES) {
        throw new RequestError('The receipt must be between 1 byte and 5 MB.', 413);
    }
    $name = fieldText(is_string($file['name']) ? basename(str_replace('\\', '/', $file['name'])) : null, 180, 'Use a file name within 180 characters.');
    $head = file_get_contents($file['tmp_name'], false, null, 0, 5);
    $mime = $head === '%PDF-' ? 'application/pdf' : (@getimagesize($file['tmp_name'])['mime'] ?? '');
    if (!in_array($mime, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], true)) {
        throw new RequestError('Choose a PDF, PNG, JPEG, or WebP receipt.');
    }
    $id = newId();
    $destination = receiptPath($id, true);
    if (!move_uploaded_file($file['tmp_name'], $destination)) {
        throw new RuntimeException('Unable to save the receipt.');
    }
    $createdPath = $destination;
    $state['receipts'][] = ['id' => $id, 'transactionId' => $transactionId, 'name' => $name, 'mime' => $mime, 'size' => $actualSize, 'date' => $today];
    return $state;
}

function applyAction(string $action, array $input, array $state, string $selectedMonth, string $today, ?string &$createdPath, array &$deleted): array
{
    switch ($action) {
        case 'transaction/add':
            $state['transactions'][] = transactionEntry($input, $state, $today, newId());
            break;
        case 'transaction/edit':
            $index = findIndex($state['transactions'], $input['id'] ?? null, 'That transaction could not be found.');
            $state['transactions'][$index] = transactionEntry($input, $state, $today, $state['transactions'][$index]['id']);
            break;
        case 'transaction/delete':
            $index = findIndex($state['transactions'], $input['id'] ?? null, 'That transaction could not be found.');
            foreach ($state['receipts'] as $receipt) {
                if ($receipt['transactionId'] === $state['transactions'][$index]['id']) {
                    throw new RequestError('Remove the attached receipts before deleting this transaction.', 409);
                }
            }
            array_splice($state['transactions'], $index, 1);
            break;
        case 'category/save':
            return saveCategory($input, $state, $selectedMonth, $today);
        case 'settings/save':
            $month = $input['month'] ?? $selectedMonth;
            if (!validMonth($month) || $month > substr($today, 0, 7)) {
                throw new RequestError('Choose a valid month up to the current month.');
            }
            $monthlyIncome = fieldAmount($input['monthlyIncome'] ?? null, 'Enter a monthly income of zero or more.');
            $openingCash = fieldAmount($input['openingCash'] ?? null, 'Enter a valid starting cash balance.', -100000000000);
            $state['settings']['startMonth'] = min($state['settings']['startMonth'], $month);
            $state['settings']['openingCash'] = $openingCash;
            $state['settings']['monthlyIncome'] = timedAmount($state['settings']['monthlyIncome'], $month, $monthlyIncome);
            break;
        case 'debt/add':
            $date = recordDate($input['date'] ?? null, $state, $today);
            $dueDate = $input['dueDate'] ?? null;
            $dueDate = $dueDate === '' ? null : $dueDate;
            if ($dueDate !== null && (!validDate($dueDate) || $dueDate < $date)) {
                throw new RequestError('Choose a due date on or after the debt date.');
            }
            $state['debts'][] = [
                'id' => newId(), 'name' => fieldText($input['name'] ?? null, 100, 'Enter a name within 100 characters.'),
                'amount' => fieldAmount($input['amount'] ?? null, 'Enter an amount greater than zero.', 1),
                'categoryId' => entryCategory($state, $input['categoryId'] ?? null, $date)['id'], 'date' => $date, 'dueDate' => $dueDate,
            ];
            break;
        case 'asset/add':
            $state['assets'][] = [
                'id' => newId(), 'name' => fieldText($input['name'] ?? null, 100, 'Enter a name within 100 characters.'),
                'amount' => fieldAmount($input['amount'] ?? null, 'Enter an amount greater than zero.', 1),
                'date' => recordDate($input['date'] ?? null, $state, $today),
            ];
            break;
        case 'receipt/add':
            return uploadedReceipt($input, $state, $today, $createdPath);
        case 'receipt/delete':
            $index = findIndex($state['receipts'], $input['id'] ?? null, 'That receipt could not be found.');
            $deleted[] = $state['receipts'][$index]['id'];
            array_splice($state['receipts'], $index, 1);
            break;
        default:
            throw new RequestError('That action could not be found.', 404);
    }
    return $state;
}

try {
    requireLocalRequest();
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    $action = $_GET['action'] ?? 'read';
    $requestedMonth = $_GET['month'] ?? null;
    $today = appToday($_GET['today'] ?? null);
    if (!is_string($action)) {
        throw new RequestError('That action could not be found.', 404);
    }
    if ($method === 'GET' && $action === 'read') {
        $state = withState($today);
    } elseif ($method === 'POST') {
        if (($_SERVER['HTTP_X_MONEY_DASHBOARD_REQUEST'] ?? '') !== '1') {
            throw new RequestError('Open your dashboard to make changes.', 403);
        }
        if ($action === 'receipt/add' && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_RECEIPT_BYTES + 65536) {
            throw new RequestError('The receipt must be 5 MB or smaller.', 413);
        }
        $fields = $action === 'receipt/add' ? $_POST : inputFields();
        $createdPath = null;
        $deleted = [];
        try {
            $state = withState($today, static function (array $previous) use ($action, $fields, $requestedMonth, $today, &$createdPath, &$deleted): array {
                $month = reportMonth($requestedMonth, $previous, $today);
                return applyAction($action, $fields, $previous, $month, $today, $createdPath, $deleted);
            });
        } catch (Throwable $error) {
            if ($createdPath !== null) {
                @unlink($createdPath);
            }
            throw $error;
        }
        foreach ($deleted as $receiptId) {
            @unlink(receiptPath($receiptId));
        }
    } else {
        header('Allow: GET, POST');
        throw new RequestError('This request method is unavailable.', 405);
    }
    $month = reportMonth($requestedMonth, $state, $today);
    unset($state['diary']);
    respond(['state' => $state, 'report' => buildReport($state, $month, $today), 'today' => $today]);
} catch (RequestError $error) {
    respond(['error' => $error->getMessage()], $error->status);
} catch (Throwable $error) {
    error_log($error->__toString());
    respond(['error' => 'The dashboard could not access its saved data.'], 500);
}
