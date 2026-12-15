<?php

declare(strict_types=1);

/**
 * The prominent banners for the signed-in user: problems that must not be missed (tracking stopped, home agent offline) for the notification types
 * they switched on with "show X as a banner". Worked out from the current state each call, so a banner disappears by itself when the problem is fixed.
 *
 *   GET  → { banners: [ { key, title, text, sig } ] }
 */

require __DIR__ . '/_common.php';

use App\Auth\Session;
use App\Data\Users;
use App\Support\SystemBanners;

header('Content-Type: application/json');
header('Cache-Control: no-store');

$users   = new Users();
$session = new Session($users);
$session->resume();
if (!$session->isLoggedIn()) {
    out(401, ['error' => 'Not authenticated.']);
}

try {
    out(200, ['banners' => SystemBanners::active((int) $session->userId())]);
} catch (\Throwable $err) {
    error_log('banners: ' . $err->getMessage());
    out(200, ['banners' => []]);
}
