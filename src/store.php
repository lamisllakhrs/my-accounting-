<?php

declare(strict_types=1);

final class RequestError extends RuntimeException
{
    public function __construct(string $message, public int $status = 422)
    {
        parent::__construct($message);
    }
}

function requireLocalRequest(): void
{
    $host = $_SERVER['HTTP_HOST'] ?? '';
    $address = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!in_array($address, ['127.0.0.1', '::1', '::ffff:127.0.0.1'], true) || preg_match('/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/Di', $host) !== 1) {
        throw new RequestError('Open this dashboard from your computer using localhost.', 403);
    }
}

function dataDirectory(): string
{
    $directory = getenv('MONEY_DASHBOARD_DATA_DIR') ?: dirname(__DIR__) . '/data';
    if (!is_dir($directory) && !@mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('Unable to create the data directory.');
    }
    return $directory;
}

function validMonth(mixed $value): bool
{
    return is_string($value) && preg_match('/^(?:19[0-9]{2}|20[0-9]{2}|21[0-9]{2})-(?:0[1-9]|1[0-2])$/D', $value) === 1;
}

function validDate(mixed $value): bool
{
    if (!is_string($value) || strlen($value) !== 10 || !validMonth(substr($value, 0, 7)) || preg_match('/^\d{4}-\d{2}-\d{2}$/D', $value) !== 1) {
        return false;
    }
    return checkdate((int) substr($value, 5, 2), (int) substr($value, 8, 2), (int) substr($value, 0, 4));
}

function appToday(mixed $clientDate = null): string
{
    $configured = getenv('APP_TIMEZONE');
    $timezone = new DateTimeZone($configured ?: 'UTC');
    $now = new DateTimeImmutable('today', $timezone);
    if (!$configured && validDate($clientDate) && $clientDate >= $now->modify('-1 day')->format('Y-m-d') && $clientDate <= $now->modify('+1 day')->format('Y-m-d')) {
        return $clientDate;
    }
    return $now->format('Y-m-d');
}

function newId(): string
{
    return bin2hex(random_bytes(16));
}

function receiptPath(string $id, bool $createDirectory = false): string
{
    if (preg_match('/^[a-f0-9]{32}$/D', $id) !== 1) {
        throw new RequestError('That receipt could not be found.', 404);
    }
    $directory = dataDirectory() . '/receipts';
    if ($createDirectory && !is_dir($directory) && !@mkdir($directory, 0700) && !is_dir($directory)) {
        throw new RuntimeException('Unable to create the receipt directory.');
    }
    return $directory . '/' . $id;
}

function saveState(string $destination, array $state): void
{
    $json = json_encode($state, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
    $temp = tempnam(dirname($destination), 'state-');
    if ($temp === false) {
        throw new RuntimeException('Unable to prepare saved data.');
    }
    try {
        $file = @fopen($temp, 'wb');
        if ($file === false) {
            throw new RuntimeException('Unable to open storage for writing.');
        }
        try {
            if (fwrite($file, $json) !== strlen($json) || !fflush($file)) {
                throw new RuntimeException('Unable to write saved data.');
            }
            if (function_exists('fsync') && !fsync($file)) {
                throw new RuntimeException('Unable to synchronize saved data.');
            }
        } finally {
            fclose($file);
        }
        if (!@rename($temp, $destination)) {
            throw new RuntimeException('Unable to replace saved data.');
        }
    } finally {
        if (is_file($temp)) {
            @unlink($temp);
        }
    }
}

function withState(string $today, ?callable $change = null): array
{
    $directory = dataDirectory();
    $lock = @fopen($directory . '/state.lock', 'c+b');
    if ($lock === false) {
        throw new RuntimeException('Unable to open the storage lock.');
    }
    try {
        if (!flock($lock, $change === null ? LOCK_SH : LOCK_EX)) {
            throw new RuntimeException('Unable to lock saved data.');
        }
        $destination = $directory . '/state.json';
        if (is_file($destination)) {
            $contents = file_get_contents($destination);
            if ($contents === false) {
                throw new RuntimeException('Unable to read saved data.');
            }
            $state = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
            if (!is_array($state) || !isset($state['settings'], $state['categories'], $state['transactions'], $state['debts'], $state['assets'], $state['receipts'])) {
                throw new RuntimeException('Saved data is incomplete.');
            }
        } else {
            $state = blankState(substr($today, 0, 7));
        }
        if ($change !== null) {
            $state = $change($state);
            saveState($destination, $state);
        }
        return $state;
    } finally {
        fclose($lock);
    }
}

function blankState(string $month): array
{
    return [
        'demo' => false,
        'settings' => ['startMonth' => $month, 'openingCash' => 0, 'monthlyIncome' => []],
        'categories' => [
            ['id' => 'food', 'name' => 'Food', 'color' => '#57c9ac', 'budget' => 0],
            ['id' => 'shopping', 'name' => 'Shopping', 'color' => '#e7a36c', 'budget' => 0],
            ['id' => 'home', 'name' => 'Home', 'color' => '#8ca8fb', 'budget' => 0],
            ['id' => 'transport', 'name' => 'Transport', 'color' => '#659fc1', 'budget' => 0],
            ['id' => 'bills', 'name' => 'Bills', 'color' => '#d1a1ec', 'budget' => 0],
            ['id' => 'other', 'name' => 'Other', 'color' => '#a0b1c3', 'budget' => 0],
        ],
        'transactions' => [],
        'debts' => [],
        'assets' => [],
        'receipts' => [],
    ];
}
