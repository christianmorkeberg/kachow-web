<?php

declare(strict_types=1);

/**
 * The smart-plug script as PLAIN TEXT, to be opened in a browser and copied from there (chat formatting would eat the underscores). Same token as the script.
 *
 *   GET ?t=<token>  ->  the script (text/plain)
 */

require __DIR__ . '/../bootstrap.php';

use App\Data\ApiTokens;
use App\Home\GatewayScript;
use App\Home\PlugScript;

header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

$token = (string) ($_GET['t'] ?? '');
try {
    $userId = $token === '' ? null : (new ApiTokens())->userForToken($token, GatewayScript::SCOPE);
} catch (\Throwable $e) {
    error_log('plug-script.php: ' . $e->getMessage());
    $userId = null;
}
if ($userId === null) {
    http_response_code(401);
    echo "Invalid or missing token. Ask Kachow for the plug script link.\n";
    exit;
}

echo PlugScript::code('https://' . ($_SERVER['HTTP_HOST'] ?? 'assistant.kachow.dk'), $token), "\n", str_repeat("\n", 14);   // blank lines below the end, so on a phone the last lines of the script are not hidden under the browser's toolbar and can be selected
