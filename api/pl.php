<?php

declare(strict_types=1);

/**
 * Profit & loss (resultatopgørelse) card data (authenticated session, read-only JSON).
 * Powers the P&L card's own period navigation without a chat turn.
 *
 *   GET /api/pl.php?granularity=year&offset=0   → statement card
 */

require __DIR__ . '/_common.php';

use App\Auth\Session;
use App\Data\Income;
use App\Data\Mileage;
use App\Data\ProfitLoss;
use App\Data\Receipts;
use App\Data\Users;
use App\Data\UserSettings;

header('Content-Type: application/json');

$users   = new Users();
$session = new Session($users);
$userId  = $session->resume() ?? out(401, ['error' => 'Not authenticated.']);

$gran = (string) ($_GET['granularity'] ?? 'year');
if (!in_array($gran, ['month', 'quarter', 'year', 'all'], true)) {
    $gran = 'year';
}
$offset = max(-600, min(0, (int) ($_GET['offset'] ?? 0)));

try {
    $settings = new UserSettings();
    $pl = new ProfitLoss(new Income(), new Receipts(), $settings, new Mileage($settings));
    out(200, ['ok' => true, 'card' => $pl->statement($userId, $gran, $offset)]);
} catch (\Throwable $e) {
    error_log('pl.php: ' . $e->getMessage());
    out(500, ['error' => 'Something went wrong loading the profit & loss.']);
}
