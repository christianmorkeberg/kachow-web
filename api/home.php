<?php

declare(strict_types=1);

/**
 * The Home card (authenticated session, JSON): lights, rooms and radiator thermostats, read and controlled through the home agent.
 *
 *   GET  ?part=lights                                        → { ok, rooms:[…], other:[…], thermostats_known }  (the bridge's lists, live; the saved thermostat names + rooms)
 *   GET  ?part=thermostats                                   → { ok, thermostats:[…] }            (each valve's numbers, with its Hue room)
 *   POST { action:'light', id, on?, brightness?, color? }    → one light (color: a hex like #ff8800, a word, a white)
 *   POST { action:'group', id, on?, brightness? }            → a whole room (its grouped_light id)
 *   POST { action:'thermostat', id, target }                 → a valve's target in °C (a slow valve answers "sent")
 *
 * The two reads are separate so the card can show the lights while the (slower) valves are still answering.
 */

require __DIR__ . '/_common.php';

use App\Auth\Session;
use App\Data\Users;
use App\Home\HomeEndpoint;

header('Content-Type: application/json');

$users   = new Users();
$session = new Session($users);
$userId  = $session->resume() ?? out(401, ['error' => 'Not authenticated.']);
// Release the session lock: a slow valve must not hold up the user's other requests.
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

$in = [];
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $in = json_decode((string) file_get_contents('php://input'), true);
    $in = is_array($in) ? $in : [];
}
[$status, $body] = HomeEndpoint::handle($userId, ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' ? 'POST' : 'GET', $_GET, $in);
out($status, $body);
