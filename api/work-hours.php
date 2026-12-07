<?php

declare(strict_types=1);

/**
 * Rebuilds the work_hours card (authenticated session, JSON) for a view — the once-a-minute refresh of an open
 * card while a session is running, the card's own period toggle, and the lines for a tapped bar. Own data only;
 * the same card get_work_hours / get_work_summary return (WorkEvents::overview).
 *
 *   POST { period?: today|week|4w|12w|year, scope?, date?, to?, place?, bucket? } → { card }   (dates YYYY-MM-DD)
 *   POST { only:'sessions', date, to?, place? }                                   → { sessions, total, total_minutes }
 *   POST { action:'clock', kind:'in'|'out', place? }                              → { ok, message?, error?, card }   clock in / out right now (the card's button; the same rules as clocking by chat)
 */

require __DIR__ . '/../bootstrap.php';

use App\Auth\RememberMe;
use App\Auth\Session;
use App\Data\RememberTokens;
use App\Data\Users;
use App\Data\WorkEvents;

header('Content-Type: application/json');

function out(int $status, array $body): never
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

$users   = new Users();
$session = new Session($users);
$session->boot();
if (!$session->isLoggedIn()) {
    $rememberedId = (new RememberMe(new RememberTokens()))->loginFromCookie();
    if ($rememberedId !== null) {
        $session->establish($rememberedId);
    }
}
if (!$session->isLoggedIn()) {
    out(401, ['error' => 'Not authenticated.']);
}
$userId = (int) $session->userId();

$in    = json_decode((string) file_get_contents('php://input'), true);
$in    = is_array($in) ? $in : [];
$scope = isset($in['scope']) && in_array($in['scope'], ['today', 'yesterday', 'week', 'lastweek', 'month', 'lastmonth'], true)
    ? (string) $in['scope'] : 'today';
$date  = static fn (string $k): ?string => isset($in[$k]) && is_string($in[$k])
    && preg_match('/^\d{4}-\d{2}-\d{2}$/', $in[$k]) ? $in[$k] : null;
$place = isset($in['place']) && is_string($in['place']) && trim($in['place']) !== ''
    ? mb_substr(trim($in['place']), 0, 64) : null;

$period = isset($in['period']) && in_array($in['period'], WorkEvents::OVERVIEW_PERIODS, true) ? (string) $in['period'] : null;
$bucket = isset($in['bucket']) && in_array($in['bucket'], ['day', 'week', 'month'], true) ? (string) $in['bucket'] : null;

try {
    $events = new WorkEvents();
    // The card's Clock in / Clock out button: exactly what clocking by chat does (already-clocked-in check, the one open workplace, work-from-home note), then today's card.
    if (($in['action'] ?? '') === 'clock') {
        $kind = (string) ($in['kind'] ?? '');
        if ($kind !== 'in' && $kind !== 'out') {
            out(400, ['error' => 'kind must be in or out.']);
        }
        $registry = \App\Tools\RegistryFactory::standard($users, new \App\Data\Memories(), new \App\Data\UserInstructions());
        $args     = ['kind' => $kind] + ($place !== null ? ['place' => $place] : []);
        $res      = $registry->dispatch('log_work_event', $args, $userId, 'card');
        $fresh    = $events->overview($userId, ['period' => 'today', 'scope' => 'today', 'date' => null, 'to' => null, 'place' => null, 'bucket' => null]);
        if (isset($res['error']) || ($res['recorded'] ?? false) === false && !($res['duplicate'] ?? false)) {
            out(200, ['ok' => false, 'error' => (string) ($res['error'] ?? $res['message'] ?? 'Nothing was recorded.'), 'card' => $fresh]);
        }
        out(200, ['ok' => true, 'message' => $kind === 'in' ? 'Clocked in' : 'Clocked out', 'duplicate' => (bool) ($res['duplicate'] ?? false), 'card' => $fresh]);
    }
    // Tap a session's workplace to set it: both punches of the session move to that workplace (logged, so restore_change can undo it), then the same view comes back.
    if (($in['action'] ?? '') === 'set_place') {
        $inId  = (int) ($in['in_id'] ?? 0);
        $outId = isset($in['out_id']) && (int) $in['out_id'] > 0 ? (int) $in['out_id'] : null;
        $newPl = is_string($in['set_place'] ?? null) ? mb_substr(trim($in['set_place']), 0, 64) : '';
        $was   = $inId > 0 ? $events->setSessionPlace($userId, $inId, $outId, $newPl !== '' ? $newPl : null) : null;
        if ($was === null || $was === []) {
            out(404, ['error' => 'No such session.']);
        }
        try {
            (new \App\Data\ChangeLog())->record(
                $userId, 'work_session', $inId, 'update',
                ($was[0]['location'] ?? '—') . ' → ' . ($newPl !== '' ? $newPl : '—') . ' (workplace)', $was, null, 'work_card'
            );
        } catch (\Throwable $e) {
            // The log is a convenience; the change itself is done.
        }
    }
    // Only the session lines for a stretch of days (a tapped bar whose lines the card does not carry).
    if (($in['only'] ?? '') === 'sessions' && $date('date') !== null) {
        $sum = $events->summary($userId, 'today', $date('date'), $place, $date('to') ?? $date('date'));
        out(200, ['ok' => true, 'sessions' => $sum['card']['sessions'], 'total' => $sum['card']['total'], 'total_minutes' => $sum['card']['total_minutes']]);
    }
    out(200, ['ok' => true, 'card' => $events->overview($userId, [
        'period' => $period, 'scope' => $scope, 'date' => $date('date'), 'to' => $date('to'), 'place' => $place, 'bucket' => $bucket,
    ])]);
} catch (\Throwable $e) {
    error_log('work-hours.php: ' . $e->getMessage());
    out(500, ['error' => 'Something went wrong.']);
}
