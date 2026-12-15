<?php

declare(strict_types=1);

// The chat app's script, served whole from its parts in assets/app/ (see bundles.php).
require __DIR__ . '/bundles.php';
serveBundle('script');
