<?php

declare(strict_types=1);

/**
 * Returns a single card by key (authenticated session, JSON), so tapping a push
 * notification can open a fresh chat that already shows the relevant card. Own data
 * only. The `for` key comes from NotificationTypes::deepLink (`/?card=<key>`).
 *
 *   GET ?for=cycle | work_hours | work_week | work_log | feedback | power_prices | plug_power | plug_stats | plug_profile | weather | training_program  → { card }
 */

require __DIR__ . '/../bootstrap.php';

use App\Auth\RememberMe;
use App\Auth\Session;
use App\Data\CycleTracker;
use App\Data\FeedbackReports;
use App\Data\Income;
use App\Data\Moms;
use App\Data\NotificationHistory;
use App\Data\Receipts;
use App\Data\RememberTokens;
use App\Data\Reminders;
use App\Data\Users;
use App\Data\WorkEvents;
use App\Data\WorkLog;
use App\Tools\ListFeedback;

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

$for = isset($_GET['for']) ? (string) $_GET['for'] : '';

try {
    switch ($for) {
        case 'cycle':
            $card = (new CycleTracker())->card($userId);
            break;
        case 'work_hours':
            $card = (new WorkEvents())->overview($userId, ['period' => 'today']);
            break;
        case 'work_yesterday':
            $yesterday = (new DateTimeImmutable('yesterday', new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d');
            $card = (new WorkEvents())->overview($userId, ['scope' => 'today', 'date' => $yesterday]);
            break;
        case 'work_week':
            $card = (new WorkEvents())->overview($userId, ['scope' => 'lastweek']);
            break;
        case 'work_log':
            $card = (new WorkLog())->weekCard($userId, (int) ($_GET['offset'] ?? 0));
            break;
        case 'moms':
            // The quarter awaiting filing (previous quarter) — what the nudge is about.
            $card = (new Moms(new Income(), new Receipts()))->card($userId, -1);
            break;
        case 'routines':
            // The routines card, with any "ask first" question waiting (the routine_ask push opens this).
            $card = (new \App\Data\ScheduledTasks())->cardForUser($userId, new \App\Data\Places());
            break;
        case 'feedback':
            // The developer's open reports (the "new feedback report" push). Admin only.
            if (!$users->isAdmin($userId)) {
                out(404, ['error' => 'Unknown card.']);
            }
            $card = ListFeedback::build(new FeedbackReports(), 'open')['card'];
            break;
        case 'reminder':
            // The Reminders card, with the one the push was about in focus (an old or unknown id just shows the card).
            $rid  = isset($_GET['rid']) ? (int) $_GET['rid'] : 0;
            $card = (new Reminders())->card($userId, $rid > 0 ? $rid : null);
            break;
        case 'training_program':
            // The card picker's "Training programme": the active programme (empty card when there is none).
            $card = \App\Support\ProgramCard::forUser(new \App\Data\TrainingPrograms(), $userId, null, $users);
            break;
        case 'power_prices':
            // The card picker's "Power prices": the next hours of the Danish spot price (the same card get_power_prices shows).
            $res  = (new \App\Tools\GetPowerPrices(\App\Energy\PowerPrices::standard()))->execute([], $userId);
            $card = $res['_render'] ?? null;
            if ($card === null) {
                out(200, ['ok' => false, 'card' => null, 'error' => (string) ($res['error'] ?? 'No prices right now.')]);
            }
            break;
        case 'plug_power':
            // The card picker's "Plug power": what the smart plugs draw and use (the same card get_plug_power shows).
            $per = in_array($_GET['period'] ?? '', ['today', 'yesterday', 'week', 'month'], true) ? (string) $_GET['period'] : 'today';
            $res  = (new \App\Tools\GetPlugPower(new \App\Home\PlugPower(), \App\Energy\PowerPrices::standard(), new \App\Home\PlugOwner()))->execute(['period' => $per], $userId);
            $card = $res['_render'] ?? null;
            if ($card === null) {
                out(200, ['ok' => false, 'card' => null, 'error' => (string) ($res['error'] ?? 'No plug data.')]);
            }
            break;
        case 'plug_stats':
            // A tap on a plug in the Plugs consumption view: its general statistics over the last 30 days (per day, when it is used, uses, standby).
            $plugId = (string) ($_GET['plug'] ?? '');
            $prices = \App\Energy\PowerPrices::standard()->forUser($userId);
            $card = \App\Home\PlugPower::validPlug($plugId)
                ? (new \App\Home\PlugPower())->stats((new \App\Home\PlugOwner())->resolve($userId)['owner_id'], $plugId, static fn (\DateTimeImmutable $f, \DateTimeImmutable $t): array => \App\Home\PlugPrices::map($prices, $f, $t))
                : null;
            if ($card === null) {
                out(200, ['ok' => false, 'card' => null, 'error' => 'No such plug.']);
            }
            break;
        case 'plug_profile':
            // The card picker's "Appliance profiles": typical run of each white good on a smart plug, mapped onto the hourly price (the same card get_plug_profile shows).
            $res  = (new \App\Tools\GetPlugProfile(new \App\Home\PlugPower(), \App\Energy\PowerPrices::standard(), new \App\Home\PlugOwner()))->execute([], $userId);
            $card = $res['_render'] ?? null;
            if ($card === null) {
                out(200, ['ok' => false, 'card' => null, 'error' => (string) ($res['error'] ?? $res['note'] ?? 'No appliance runs yet.')]);
            }
            break;
        case 'weather':
            // The card picker's "Weather": the weather at the user's Home place (Copenhagen when none is saved), the same card get_current_weather shows.
            $lat = 55.68;
            $lon = 12.57;
            $label = 'Copenhagen';
            if (isset($_GET['lat'], $_GET['lon']) && is_numeric($_GET['lat']) && is_numeric($_GET['lon']) && abs((float) $_GET['lat']) <= 90 && abs((float) $_GET['lon']) <= 180) {
                // a weather card from the chat refreshes ITS place, not the Home place
                $res  = (new \App\Tools\GetCurrentWeather(\App\Weather\WeatherService::fromEnv()))->execute(['latitude' => (float) $_GET['lat'], 'longitude' => (float) $_GET['lon'], 'place' => mb_substr(trim((string) ($_GET['place'] ?? '')), 0, 60) ?: 'Weather'], $userId);
                $card = $res['_render'] ?? null;
                break;
            }
            foreach ((new \App\Data\Places())->list($userId) as $pl) {
                if ((string) ($pl['type'] ?? '') === 'home' && isset($pl['lat'], $pl['lon']) && $pl['lat'] !== null) {
                    $lat = (float) $pl['lat'];
                    $lon = (float) $pl['lon'];
                    $label = (string) $pl['name'];
                    break;
                }
            }
            $res  = (new \App\Tools\GetCurrentWeather(\App\Weather\WeatherService::fromEnv()))->execute(['latitude' => $lat, 'longitude' => $lon, 'place' => $label], $userId);
            $card = $res['_render'] ?? null;
            if ($card === null) {
                out(200, ['ok' => false, 'card' => null, 'error' => (string) ($res['error'] ?? 'No weather right now.')]);
            }
            break;
        default:
            out(404, ['error' => 'Unknown card.']);
    }

    // Opening what a notification points to counts as reading it.
    try {
        $rid = isset($_GET['rid']) ? (int) $_GET['rid'] : 0;
        (new NotificationHistory())->markReadByUrl($userId, '/?card=' . $for . ($rid > 0 ? '&rid=' . $rid : ''));
    } catch (\Throwable $e) {
        error_log('card.php markReadByUrl: ' . $e->getMessage());
    }

    out(200, ['ok' => true, 'card' => $card]);
} catch (\Throwable $e) {
    error_log('card.php: ' . $e->getMessage());
    out(500, ['error' => 'Could not load the card.']);
}
