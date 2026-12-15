<?php

declare(strict_types=1);

/**
 * Shared by the JSON endpoints in api/: the bootstrap plus out(), the one way they answer.
 * Sign-in is App\Auth\Session::resume() (session, then the remember-me cookie):
 *
 *     $session = new Session(new Users());
 *     $userId  = $session->resume() ?? out(401, ['error' => 'Not authenticated.']);
 */

require_once __DIR__ . '/../bootstrap.php';

/**
 * Sends $body as JSON with $status and ends the request. Broken UTF-8 in stored text is replaced rather than
 * failing the whole answer (which used to send an empty body).
 */
function out(int $status, array $body): never
{
    if (!headers_sent() && preg_grep('/^content-type:/i', headers_list()) === []) {
        header('Content-Type: application/json');
    }
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}
