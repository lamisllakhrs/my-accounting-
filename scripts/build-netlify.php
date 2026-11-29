<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$assets = [
    'app.js' => 'public/app.js',
    'extras.js' => 'public/extras.js',
    'locale.js' => 'public/locale.js',
    'locale-app.js' => 'public/locale-app.js',
    'locale-errors.js' => 'public/locale-errors.js',
    'locale-extras.js' => 'public/locale-extras.js',
    'locale-markup.js' => 'public/locale-markup.js',
    'mark.svg' => 'public/mark.svg',
    'styles.css' => 'public/styles.css',
    'locale-auth.js' => 'hosting/locale-auth.js',
];
$publish = $root . DIRECTORY_SEPARATOR . 'dist';

try {
    if (PHP_VERSION_ID < 80300) {
        throw new RuntimeException('PHP 8.3 or later is required to build the Netlify site.');
    }
    foreach ($assets as $source) {
        if (!is_file($root . '/' . $source) || !is_readable($root . '/' . $source)) {
            throw new RuntimeException("Missing static asset: $source");
        }
    }

    putenv('MONEY_MAP_HOSTED=1');
    ob_start();
    try {
        require $root . '/public/index.php';
        $html = ob_get_contents();
    } finally {
        ob_end_clean();
    }
    if ($html === false || !str_contains($html, 'src="/auth-client.js"')) {
        throw new RuntimeException('The rendered page does not load account authentication.');
    }

    if ((!is_dir($publish) && !mkdir($publish)) || realpath($publish) !== $publish || is_link($publish)) {
        throw new RuntimeException('Could not open the project dist folder.');
    }

    $retiredAsset = $publish . '/browser-storage.js';
    if (is_file($retiredAsset) && !is_link($retiredAsset) && !unlink($retiredAsset)) {
        throw new RuntimeException('Could not remove the retired static storage adapter.');
    }
    $expected = array_merge(['index.html', 'auth-client.js'], array_keys($assets));
    $existing = scandir($publish);
    if ($existing === false || array_diff($existing, ['.', '..'], $expected) !== []) {
        throw new RuntimeException('The dist folder contains unexpected files. Build into a clean checkout.');
    }
    foreach ($expected as $asset) {
        $destination = $publish . '/' . $asset;
        if (is_link($destination) || (file_exists($destination) && !is_file($destination))) {
            throw new RuntimeException("Unexpected output path: $asset");
        }
    }

    foreach ($assets as $name => $source) {
        if (!copy($root . '/' . $source, $publish . '/' . $name)) {
            throw new RuntimeException("Could not publish static asset: $name");
        }
    }
    if (file_put_contents($publish . '/index.html', $html) !== strlen($html)) {
        throw new RuntimeException('Could not publish the rendered page.');
    }

    echo "Built the static Money Map site in dist.\n";
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
}
