<?php

declare(strict_types=1);

// The app's stylesheet, served whole from its parts in assets/styles/ (see bundles.php).
require __DIR__ . '/bundles.php';
serveBundle('style');
