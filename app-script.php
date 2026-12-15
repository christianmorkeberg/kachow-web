<?php

declare(strict_types=1);

/**
 * The chat app's script is kept as the files in assets/app/ (run in file-name order) and served as ONE script by this file
 * (/app-script.php?v=<version>, cached for good under a version):
 * the parts, back to back, inside one closure — so they share one scope, and a part may use anything another part defines.
 * Split only so each part is a readable size; there is no build step. Add code to the part it belongs with; a new part sorts in
 * by its number (e.g. 19b-plug-groups.js runs after 19-plugs.js).
 *
 * Check the whole script from a shell:  php app-script.php > /tmp/app.js && node --check /tmp/app.js
 * Kept in the webroot's top folder (like sw.php) so the host runs it as PHP.
 */

/** @return list<string> the part files, in run order */
function appScriptParts(): array
{
    $parts = glob(__DIR__ . '/assets/app/*.js') ?: [];
    sort($parts, SORT_STRING);

    return $parts;
}

/** The newest part's mtime — the ?v= that makes browsers fetch a new script after a deploy. */
function appScriptVersion(): int
{
    $v = 0;
    foreach (appScriptParts() as $part) {
        $v = max($v, (int) @filemtime($part));
    }

    return $v;
}

/** The whole script. */
function appScript(): string
{
    $js = "'use strict';\n\n"
        . "// Chat frontend: talks only to /api/chat.php. Keeps the current conversation id\n"
        . "// in localStorage so a reload continues the same thread.\n\n"
        . "(function () {\n";
    foreach (appScriptParts() as $part) {
        $js .= (string) file_get_contents($part);
    }

    return $js . "})();\n";
}

// Requested itself (not included): send the script.
if ((get_included_files()[0] ?? '') === __FILE__) {
    if (PHP_SAPI !== 'cli') {
        header('Content-Type: application/javascript; charset=utf-8');
        header(isset($_GET['v']) ? 'Cache-Control: public, max-age=31536000, immutable' : 'Cache-Control: no-cache');
    }
    echo appScript();
}
