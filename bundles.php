<?php

declare(strict_types=1);

/**
 * The app's script and stylesheet are kept as parts — assets/app/*.js and assets/styles/*.css, in file-name order — and served
 * whole by app-script.php / app-style.php, so each part is a readable size and there is no build step. Back to back, the parts
 * ARE the file: the script's parts run inside one closure (they share one scope; a part may use anything another defines), and
 * the stylesheet's parts cascade in order. Add code to the part it belongs with; a new part sorts in by its number
 * (19b-plug-groups.js runs after 19-plugs.js).
 *
 * Loaded as /app-script.php?v=<bundleVersion('script')> (likewise style); a versioned URL is cached for good. The endpoints live in
 * the webroot's top folder (like sw.php) so the host runs them as PHP.
 *
 * Check the script from a shell:  php app-script.php > /tmp/app.js && node --check /tmp/app.js
 */

const BUNDLES = [
    'script' => [
        'glob' => '/assets/app/*.js',
        'type' => 'application/javascript',
        'head' => "'use strict';\n\n// Chat frontend: talks only to /api/chat.php. Keeps the current conversation id\n"
            . "// in localStorage so a reload continues the same thread.\n\n(function () {\n",
        'foot' => "})();\n",
    ],
    'style' => [
        'glob' => '/assets/styles/*.css',
        'type' => 'text/css',
        'head' => '',
        'foot' => '',
    ],
];

/** @return list<string> the part files, in order */
function bundleParts(string $name): array
{
    $parts = glob(__DIR__ . BUNDLES[$name]['glob']) ?: [];
    sort($parts, SORT_STRING);

    return $parts;
}

/** The newest part's mtime — the ?v= that makes browsers fetch the new bundle after a deploy. */
function bundleVersion(string $name): int
{
    $v = 0;
    foreach (bundleParts($name) as $part) {
        $v = max($v, (int) @filemtime($part));
    }

    return $v;
}

/** The URL a page loads the bundle from. */
function bundleUrl(string $name): string
{
    return '/app-' . $name . '.php?v=' . bundleVersion($name);
}

/** The whole bundle. */
function bundle(string $name): string
{
    $out = BUNDLES[$name]['head'];
    foreach (bundleParts($name) as $part) {
        $out .= (string) file_get_contents($part);
    }

    return $out . BUNDLES[$name]['foot'];
}

/** Sends the bundle as the response (the endpoints) or to stdout (from a shell). */
function serveBundle(string $name): never
{
    if (PHP_SAPI !== 'cli') {
        header('Content-Type: ' . BUNDLES[$name]['type'] . '; charset=utf-8');
        header(isset($_GET['v']) ? 'Cache-Control: public, max-age=31536000, immutable' : 'Cache-Control: no-cache');
        // ~1 MB of text: compress it, as the web server did for the static files (gzip only when the browser asks; skipped when PHP already does).
        if (extension_loaded('zlib') && !ini_get('zlib.output_compression')) {
            ob_start('ob_gzhandler');
        }
    }
    echo bundle($name);
    exit;
}
