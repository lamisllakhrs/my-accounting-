<?php

declare(strict_types=1);

require dirname(__DIR__) . '/src/store.php';

try {
    requireLocalRequest();
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    if ($method !== 'GET' && $method !== 'HEAD') {
        header('Allow: GET, HEAD');
        throw new RequestError('This request method is unavailable.', 405);
    }
    $id = $_GET['id'] ?? null;
    if (!is_string($id)) {
        throw new RequestError('That receipt could not be found.', 404);
    }
    $path = receiptPath($id);
    $state = withState(appToday());
    $receipt = null;
    foreach ($state['receipts'] as $entry) {
        if ($entry['id'] === $id) {
            $receipt = $entry;
            break;
        }
    }
    if ($receipt === null || !in_array($receipt['mime'], ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], true)) {
        throw new RequestError('That receipt could not be found.', 404);
    }
    $file = @fopen($path, 'rb');
    if ($file === false) {
        throw new RequestError('That receipt could not be found.', 404);
    }
    try {
        $fallback = preg_replace('/[^a-zA-Z0-9_. -]/', '_', $receipt['name']);
        header('Cache-Control: no-store');
        header('Content-Type: ' . $receipt['mime']);
        header('Content-Length: ' . fstat($file)['size']);
        header('Content-Disposition: attachment; filename="' . $fallback . '"; filename*=UTF-8\'\'' . rawurlencode($receipt['name']));
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: no-referrer');
        header("Content-Security-Policy: sandbox; default-src 'none'");
        if ($method === 'GET') {
            fpassthru($file);
        }
    } finally {
        fclose($file);
    }
} catch (RequestError $error) {
    http_response_code($error->status);
    header('Cache-Control: no-store');
    header('Content-Type: text/plain; charset=utf-8');
    echo $error->getMessage();
} catch (Throwable $error) {
    error_log($error->__toString());
    http_response_code(500);
    header('Cache-Control: no-store');
    header('Content-Type: text/plain; charset=utf-8');
    echo 'The dashboard could not access the receipt.';
}
