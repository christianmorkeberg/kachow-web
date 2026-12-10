<?php

declare(strict_types=1);

/**
 * A Shelly smart plug's script calls this about once a minute with its power reading (see App\Home\PlugScript). NO login session: the plug authenticates with the
 * user's private 'shelly' token (the same one the gateway script carries).
 *
 *   GET ?t=<token>&plug=<device id>&w=<watts>[&wh=<the plug's energy counter, Wh>&on=1&v=<volts>&ts=<unix seconds>]
 *   -> { ok: true[, set: 0|1] }   `set` = a switch command waiting for this plug (from the assistant's set_plug): the script switches the plug to it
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
if ($token === '') {
    reply(401, ['ok' => false, 'error' => 'Missing token']);
}
try {
    $userId = (new ApiTokens())->userForToken($token, GatewayScript::SCOPE);
    if ($userId === null) {
        reply(401, ['ok' => false, 'error' => 'Invalid token']);
    }
    $num = static fn (string $k): ?float => isset($_GET[$k]) && is_numeric($_GET[$k]) ? (float) $_GET[$k] : null;
    $w   = $num('w');
    if ($w === null) {
        reply(400, ['ok' => false, 'error' => 'no watts in the report']);
    }
    $wh = $num('wh');
    $plugs = new PlugPower();
    $res = $plugs->record(
        $userId, (string) ($_GET['plug'] ?? ''), $w, $wh !== null && $wh >= 0 ? $wh : null,
        isset($_GET['on']) ? $_GET['on'] === '1' : null, $num('v'), $num('ts') !== null ? (int) $num('ts') : null
    );
    if ($res['ok']) {
        $want = $plugs->pendingSwitch($userId, (string) ($_GET['plug'] ?? ''));
        if ($want !== null) {
            $res['set'] = $want ? 1 : 0;
        }
    }
    reply($res['ok'] ? 200 : 400, $res);
} catch (\Throwable $e) {
    error_log('plug-hook.php: ' . $e->getMessage());
    reply(500, ['ok' => false, 'error' => 'Something went wrong.']);
}
