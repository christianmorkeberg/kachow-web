<?php

declare(strict_types=1);

/**
 * A Shelly smart plug's script asks this every second whether the assistant has a switch command waiting for it (see App\Home\PlugScript, set_plug). Deliberately tiny:
 * it stores nothing. NO login session: the plug authenticates with the user's private 'shelly' token, like api/plug-hook.php.
 *
 *   GET ?t=<token>&plug=<device id>
 *   -> { ok: true[, set: 0|1] }   `set` = the state the plug should be switched to (1 on, 0 off); absent when nothing is waiting
 */

require __DIR__ . '/../bootstrap.php';

use App\Data\ApiTokens;
use App\Home\GatewayScript;
use App\Home\PlugPower;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply(int $status, array $body): never
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

$token = (string) ($_GET['t'] ?? '');
$plug  = (string) ($_GET['plug'] ?? '');
if ($token === '') {
    reply(401, ['ok' => false, 'error' => 'Missing token']);
}
if (!PlugPower::validPlug($plug)) {
    reply(400, ['ok' => false, 'error' => 'bad plug id']);
}
try {
    $userId = (new ApiTokens())->userForToken($token, GatewayScript::SCOPE);
    if ($userId === null) {
        reply(401, ['ok' => false, 'error' => 'Invalid token']);
    }
    $want = (new PlugPower())->pendingSwitch($userId, $plug);
    reply(200, $want === null ? ['ok' => true] : ['ok' => true, 'set' => $want ? 1 : 0]);
} catch (\Throwable $e) {
    error_log('plug-cmd.php: ' . $e->getMessage());
    reply(500, ['ok' => false, 'error' => 'Something went wrong.']);
}
