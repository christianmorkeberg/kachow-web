<?php

declare(strict_types=1);

/**
 * App shell: login page when logged out, chat UI when logged in.
 * Also handles login/logout and kicking off the Google Calendar OAuth flow.
 */

require __DIR__ . '/bootstrap.php';
require __DIR__ . '/bundles.php';

use App\Auth\GmailConnect;
use App\Auth\GoogleOAuth;
use App\Auth\OutlookConnect;
use App\Auth\RememberMe;
use App\Auth\Session;
use App\Data\Connections;
use App\Data\EmailAccounts;
use App\Data\RememberTokens;
use App\Data\Users;

/**
 * Cache-busting asset URL: appends the file's modification time, so each deploy
 * produces a fresh URL the browser must re-fetch (defeats stale HTTP caching).
 */
function asset(string $path): string
{
    $path = '/assets/' . ltrim($path, '/');
    $v    = @filemtime(__DIR__ . $path) ?: time();

    return $path . '?v=' . $v;
}

// Never cache the HTML shell, so the versioned asset URLs it emits always point at
// the latest deploy (the assets themselves can then be cached hard, safely).
if (!headers_sent()) {
    header('Cache-Control: no-cache, no-store, must-revalidate');
}

$users   = new Users();
$session = new Session($users);
$session->resume();

if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
}
$csrf = (string) $_SESSION['csrf'];

function redirect(string $to): never
{
    header('Location: ' . $to);
    exit;
}

function csrf_ok(string $expected): bool
{
    $given = $_POST['csrf'] ?? '';
    return is_string($given) && hash_equals($expected, $given);
}

$action = (string) ($_GET['action'] ?? $_POST['action'] ?? '');
$isPost = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
$loginError = null;

if ($action === 'logout') {
    (new RememberMe(new RememberTokens()))->forget();
    $session->logout();
    redirect('index.php');
}

if ($action === 'login' && $isPost) {
    if (!csrf_ok($csrf)) {
        $loginError = 'Your session expired. Please try again.';
    } else {
        $email    = trim((string) ($_POST['email'] ?? ''));
        $password = (string) ($_POST['password'] ?? '');
        if ($session->login($email, $password)) {
            if (!empty($_POST['remember'])) {
                (new RememberMe(new RememberTokens()))->remember((int) $session->userId());
            }
            redirect('index.php');
        }
        $loginError = 'Invalid email or password.';
    }
}

if ($action === 'connect_google' && $session->isLoggedIn()) {
    $state = bin2hex(random_bytes(16));
    $_SESSION['google_state'] = $state;
    try {
        redirect(GoogleOAuth::fromEnv($users)->consentUrl($state));
    } catch (\Throwable $e) {
        redirect('index.php?google=error');
    }
}

if ($action === 'connect_gmail' && $session->isLoggedIn()) {
    $state = bin2hex(random_bytes(16));
    $_SESSION['gmail_state'] = $state;   // routes google-callback.php to the email flow
    try {
        redirect(GmailConnect::fromEnv(new EmailAccounts())->consentUrl($state));
    } catch (\Throwable $e) {
        redirect('index.php?email=error');
    }
}

if ($action === 'connect_outlook' && $session->isLoggedIn()) {
    $state = bin2hex(random_bytes(16));
    $_SESSION['outlook_state'] = $state;
    try {
        redirect(OutlookConnect::fromEnv(new EmailAccounts())->consentUrl($state));
    } catch (\Throwable $e) {
        redirect('index.php?email=error');
    }
}

$loggedIn    = $session->isLoggedIn();
$currentUser = $loggedIn ? $users->findById((int) $session->userId()) : null;

$calendarConnected = false;
if ($loggedIn) {
    try {
        $calendarConnected = GoogleOAuth::fromEnv($users)->isConnected((int) $session->userId());
    } catch (\Throwable $e) {
        $calendarConnected = false;
    }
}

// Connected email mailboxes (for the topbar badge / connect link).
$emailAccounts = [];
if ($loggedIn) {
    try {
        $emailAccounts = (new EmailAccounts())->listForUser((int) $session->userId());
    } catch (\Throwable $e) {
        $emailAccounts = [];
    }
}

// Incoming pending connection requests, to surface as a banner.
$pendingRequests = [];
if ($loggedIn) {
    try {
        foreach ((new Connections())->listForUser((int) $session->userId()) as $c) {
            if ($c['status'] === 'pending' && $c['direction'] === 'incoming') {
                $pendingRequests[] = $c;
            }
        }
    } catch (\Throwable $e) {
        $pendingRequests = [];
    }
}

$googleStatus = (string) ($_GET['google'] ?? '');
$emailStatus  = (string) ($_GET['email'] ?? '');
$e = static fn (string $s): string => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');

$displayName    = (string) ($currentUser['name'] ?? '') ?: (string) ($currentUser['email'] ?? '');
$displayInitial = $displayName !== '' ? mb_strtoupper(mb_substr($displayName, 0, 1)) : '?';
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content">
    <meta name="theme-color" content="#15181d">
    <!-- Apply the saved look (theme + card size) before the stylesheet paints, so there's no flash of the defaults. -->
    <script>try{var t=localStorage.getItem('kachow-theme');if(t==='auto'){var dk=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches;t=localStorage.getItem(dk?'kachow-theme-dark':'kachow-theme-light')||(dk?'aurora':'paper');}if(t){document.documentElement.setAttribute('data-theme',t);}var z=localStorage.getItem('kachow-card-size');if(z){document.documentElement.setAttribute('data-card-size',z);}var u=localStorage.getItem('kachow-ui-size');if(u){document.documentElement.setAttribute('data-ui-size',u);}}catch(e){}</script>
    <title>Kachow Assistant</title>
    <link rel="manifest" href="/assets/manifest.json">
    <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/assets/icon-192.png">
    <link rel="stylesheet" href="<?= bundleUrl('style') ?>">
</head>
<body>
<?php if (!$loggedIn): ?>
    <main class="auth">
        <form class="card" method="post" action="index.php" autocomplete="on">
            <h1 class="brand" data-icon="zap">Kachow :)</h1>
            <p class="muted">Sign in to your assistant</p>
            <?php if ($loginError !== null): ?>
                <p class="error"><?= $e($loginError) ?></p>
            <?php endif; ?>
            <input type="hidden" name="action" value="login">
            <input type="hidden" name="csrf" value="<?= $e($csrf) ?>">
            <label>Email
                <input type="email" name="email" required autofocus autocomplete="username">
            </label>
            <label>Password
                <input type="password" name="password" required autocomplete="current-password">
            </label>
            <label class="checkbox">
                <input type="checkbox" name="remember" value="1" checked> Remember me
            </label>
            <button type="submit">Sign in</button>
        </form>
    </main>
<?php else: ?>
    <div class="app">
        <header class="topbar">
            <span class="brand" data-icon="zap">Kachow</span>
            <div class="topbar-actions">
                <button type="button" id="inboxBtn" class="badge iconbtn inbox-btn" title="Notification history" aria-label="Notification history"><span data-icon="bell" data-icon-only></span><span class="inbox-count" id="inboxCount" hidden></span></button>
                <button type="button" id="historyBtn" class="badge iconbtn" title="Chat history" aria-label="Chat history"><span data-icon="history" data-icon-only></span></button>
                <details class="topbar-menu" id="topbarMenu">
                    <summary class="badge tm-summary" title="Menu" aria-label="Menu"><span data-icon="menu" data-icon-only></span></summary>
                    <div class="topbar-menu-pop">
                        <div class="tm-identity"><?= $e($displayName) ?></div>
                        <div class="tm-sep"></div>

                        <button type="button" id="settingsBtn" class="tm-item" data-icon="settings">Settings</button>
                        <a class="tm-item" data-icon="maximize-2" href="kiosk.php">Kiosk</a>
                        <?php /* Calendar, mail, connections, notifications, appearance, start cards, developer mode and insights all live in Settings now. The controls below stay in the page (hidden) because the app's scripts bind to them; Settings drives them. */ ?>
                        <div hidden>
                            <button type="button" id="notifBtn" hidden>Notifications</button>
                            <button type="button" id="appearanceBtn">Appearance</button>
                            <button type="button" id="homeCardsBtn">Start cards</button>
                            <button type="button" id="devModeToggle" aria-pressed="false">Developer mode</button>
                            <button type="button" id="insightsBtn">Insights</button>
                            <button type="button" data-imap-preset="custom">Other mailbox (IMAP)</button>
                        </div>
                        <a class="tm-item" data-icon="log-out" href="index.php?action=logout">Log out</a>
<?php $version = \App\Support\Version::summary(__DIR__, $appPath); ?>
<?php if ($version !== null): ?>
                        <div class="tm-version" id="appVersion" title="The commits this server is running (web, app) and when HEAD last moved — i.e. the last deploy"><?= $e($version) ?></div>
<?php endif; ?>
                    </div>
                </details>
            </div>
        </header>

        <?php if ($googleStatus === 'denied' || $googleStatus === 'error'): ?>
            <div class="banner warn">
                <?php if ($googleStatus === 'denied'): ?>
                    Calendar connection was cancelled.
                <?php else: ?>
                    Couldn't connect Google Calendar. Please try again.
                <?php endif; ?>
            </div>
        <?php endif; ?>
        <?php if ($emailStatus === 'denied' || $emailStatus === 'error'): ?>
            <div class="banner warn">
                <?php if ($emailStatus === 'denied'): ?>
                    Email connection was cancelled.
                <?php else: ?>
                    Couldn't connect that mailbox. Please try again.
                    <?php $emailDetail = (string) ($_GET['detail'] ?? ''); ?>
                    <?php if ($emailDetail !== ''): ?>
                        <br><small><?= $e(mb_substr($emailDetail, 0, 300)) ?></small>
                    <?php endif; ?>
                <?php endif; ?>
            </div>
        <?php elseif ($emailStatus === 'connected'): ?>
            <div class="banner info">Email connected. Try &ldquo;check my email&rdquo; below.</div>
        <?php endif; ?>
        <?php /* Calendar success is shown by the "Connected" badge in the top bar — no banner. */ ?>

        <?php foreach ($pendingRequests as $req):
            $who = (string) ($req['person']['name'] ?? '') ?: (string) ($req['person']['email'] ?? 'Someone');
        ?>
            <div class="banner info">
                <strong><?= $e($who) ?></strong> wants to connect<?php if (!empty($req['they_share'])): ?>
                    and share their <?= $e(implode(', ', $req['they_share'])) ?><?php endif; ?>.
                Say &ldquo;accept <?= $e($who) ?>&rsquo;s request&rdquo; below to connect.
            </div>
        <?php endforeach; ?>

        <?php
        // The developer is warned when a built-in cron job has stopped reporting (a lost crontab line once silenced the reminders for days).
        $stoppedJobs = [];
        if ($users->isAdmin((int) $session->userId())) {
            try {
                $stoppedJobs = (new \App\Data\SystemTasks())->stale();
            } catch (\Throwable $err) {
                // the warning is a convenience, never worth failing the page
            }
        }
        ?>
        <?php if ($stoppedJobs !== []): ?>
            <div class="banner warn" role="alert" id="jobBanner" data-sig="<?= $e(implode(',', array_column($stoppedJobs, 'key'))) ?>">
                <button type="button" class="banner-x" id="jobBannerX" aria-label="Hide for 24 hours" title="Hide for 24 hours">&times;</button>
                <strong>A background job has stopped.</strong>
                <?php foreach ($stoppedJobs as $job): ?>
                    <?= $e($job['label']) ?> last ran <?= $e($job['since']) ?> ago (<?= $e($job['schedule']) ?>).
                <?php endforeach; ?>
                Check the server's crontab, or ask &ldquo;show the system tasks&rdquo;.
            </div>
            <script>
            // × hides it for 24 hours on this device; a different set of stopped jobs shows it again.
            (function () {
                var b = document.getElementById('jobBanner'), x = document.getElementById('jobBannerX'), K = 'kachow-job-banner-off';
                if (!b || !x) return;
                try {
                    var d = JSON.parse(localStorage.getItem(K) || 'null');
                    if (d && d.sig === b.getAttribute('data-sig') && d.until > Date.now()) b.hidden = true;
                } catch (e) { /* storage unavailable: just show it */ }
                x.addEventListener('click', function () {
                    b.hidden = true;
                    try { localStorage.setItem(K, JSON.stringify({ sig: b.getAttribute('data-sig'), until: Date.now() + 24 * 3600 * 1000 })); } catch (e) { /* ignore */ }
                });
            })();
            </script>
        <?php endif; ?>

        <div id="sysBanners"></div>
        <script>
        // Problems the user asked to see prominently (tracking stopped, home agent offline). Asked for on load, when the tab returns and every few minutes;
        // × hides one for 4 hours on this device (a new occurrence has a new signature and shows again).
        (function () {
            var box = document.getElementById('sysBanners'), K = 'kachow-sys-banner-off', busy = false;
            if (!box) return;
            function hiddenMap() { try { return JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch (e) { return {}; } }
            function render(list) {
                var off = hiddenMap();
                box.textContent = '';
                list.forEach(function (b) {
                    var h = off[b.key];
                    if (h && h.sig === b.sig && h.until > Date.now()) return;
                    var d = document.createElement('div'), x = document.createElement('button'), t = document.createElement('strong');
                    d.className = 'banner warn'; d.setAttribute('role', 'alert');
                    x.type = 'button'; x.className = 'banner-x'; x.setAttribute('aria-label', 'Hide for 4 hours'); x.title = 'Hide for 4 hours'; x.innerHTML = '&times;';
                    x.addEventListener('click', function () {
                        d.remove();
                        var m = hiddenMap(); m[b.key] = { sig: b.sig, until: Date.now() + 4 * 3600 * 1000 };
                        try { localStorage.setItem(K, JSON.stringify(m)); } catch (e) { /* ignore */ }
                    });
                    t.textContent = b.title + '. ';
                    d.appendChild(x); d.appendChild(t); d.appendChild(document.createTextNode(b.text));
                    box.appendChild(d);
                });
            }
            function load() {
                if (busy || document.hidden) return;
                busy = true;
                fetch('/api/banners.php', { credentials: 'same-origin', cache: 'no-store' })
                    .then(function (r) { return r.ok ? r.json() : { banners: [] }; })
                    .then(function (j) { render(j.banners || []); })
                    .catch(function () { /* offline: keep what is shown */ })
                    .then(function () { busy = false; });
            }
            load();
            document.addEventListener('visibilitychange', load);
            setInterval(load, 120000);
        })();
        </script>

        <div id="historyModal" class="modal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Chat history">
                <div class="modal-head">
                    <strong>Chat history</strong>
                    <button type="button" class="modal-close" id="historyClose" aria-label="Close"><span data-icon="x" data-icon-only></span></button>
                </div>
                <input type="search" id="historySearch" class="history-search" placeholder="Search your chats…" autocomplete="off">
                <div id="historyList" class="history-list"></div>
            </div>
        </div>

        <div id="inboxModal" class="modal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Notification history">
                <div class="modal-head">
                    <strong>Notification history</strong>
                    <button type="button" class="inbox-readall" id="inboxReadAll" hidden>Mark all read</button>
                    <button type="button" class="modal-close" id="inboxClose" aria-label="Close"><span data-icon="x" data-icon-only></span></button>
                </div>
                <div id="inboxList" class="history-list"></div>
                <button type="button" class="inbox-settings" id="inboxSettings">Notification settings</button>
            </div>
        </div>

        <div id="notifModal" class="modal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Notification settings">
                <div class="modal-head">
                    <strong>Notifications</strong>
                    <button type="button" class="modal-close" id="notifClose" aria-label="Close"><span data-icon="x" data-icon-only></span></button>
                </div>
                <div id="notifBody" class="modal-body"></div>
            </div>
        </div>

        <div id="homeCardsModal" class="modal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Start cards">
                <div class="modal-head">
                    <strong>Start cards</strong>
                    <button type="button" class="modal-close" id="homeCardsClose" aria-label="Close"><span data-icon="x" data-icon-only></span></button>
                </div>
                <div class="modal-body">
                    <p class="imap-hint">Tick the cards you want one tap away. The first one opens on the start screen.</p>
                    <ul id="homeCardsList" class="hc-list"></ul>
                    <button type="button" id="homeCardsSave" class="imap-connect">Save</button>
                    <button type="button" id="homeCardsReset" class="hc-reset">Back to the default</button>
                </div>
            </div>
        </div>

        <div id="imapModal" class="modal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Connect a mailbox">
                <div class="modal-head">
                    <strong id="imapTitle">Connect a mailbox</strong>
                    <button type="button" class="modal-close" id="imapClose" aria-label="Close"><span data-icon="x" data-icon-only></span></button>
                </div>
                <div class="modal-body">
                    <p id="imapHint" class="imap-hint"></p>
                    <label class="imap-label">Email address
                        <input type="email" id="imapEmail" autocomplete="username" placeholder="you@example.com">
                    </label>
                    <label class="imap-label">App password
                        <input type="password" id="imapPassword" autocomplete="off" placeholder="16-character app password">
                    </label>
                    <details class="imap-advanced">
                        <summary>Server settings</summary>
                        <label class="imap-label">IMAP host
                            <input type="text" id="imapHost" placeholder="imap.example.com">
                        </label>
                        <label class="imap-label">Port
                            <input type="number" id="imapPort" value="993">
                        </label>
                        <label class="imap-check"><input type="checkbox" id="imapSsl" checked> Use SSL/TLS</label>
                    </details>
                    <div id="imapError" class="imap-error" hidden></div>
                    <button type="button" id="imapConnect" class="imap-connect">Connect</button>
                </div>
            </div>
        </div>

        <!-- Chat + card workspace: a flex column on mobile (card panel folds between
             the stream and composer), a two-column grid on desktop (chat left, card
             panel as a persistent right column). -->
        <div class="workspace" id="workspace">
        <main id="messages" class="messages" aria-live="polite"></main>
        <div class="ws-divider" id="wsDivider" title="Drag to resize" aria-hidden="true"></div>

        <section id="cardPanel" class="card-panel" data-state="hidden" aria-label="Current card" hidden>
            <div class="card-panel-head" id="cardPanelHead" title="Fold / unfold">
                <span class="cp-grip" aria-hidden="true"></span>
                <span class="cp-title" id="cardPanelTitle">Workspace</span>
                <span class="cp-sub" id="cardPanelSub"></span>
                <span class="cp-actions">
                    <button type="button" class="cp-btn cp-refresh" id="cardPanelRefresh" aria-label="Refresh" title="Refresh"><span data-icon="refresh-cw" data-icon-only></span></button>
                    <button type="button" class="cp-btn cp-expand" id="cardPanelExpand" aria-label="Expand to full width" title="Expand / collapse"><span data-icon="maximize-2" data-icon-only></span></button>
                    <button type="button" class="cp-btn cp-min" id="cardPanelToggle" aria-label="Minimise"><span data-icon="chevron-down" data-icon-only></span></button>
                    <button type="button" class="cp-btn cp-close" id="cardPanelClose" aria-label="Close"><span data-icon="x" data-icon-only></span></button>
                </span>
            </div>
            <div class="card-panel-body" id="cardPanelBody"></div>
        </section>

        <!-- Desktop-only card rail: staple quick-cards (Books, Appearance, …) plus the
             cards you've opened this session, so you can switch and come back. -->
        <nav class="card-rail" id="cardRail" aria-label="Card switcher"></nav>

        <form id="composer" class="composer">
            <details class="composer-menu" id="composerMenu">
                <summary class="ghost" title="More" aria-label="More actions">＋</summary>
                <div class="composer-menu-pop">
                    <button type="button" id="newChat" class="composer-menu-item">＋ New chat</button>
                    <button type="button" id="photoBtn" class="composer-menu-item" data-icon="camera">Add photo</button>
                    <button type="button" id="receiptBtn" class="composer-menu-item" data-icon="receipt">Add receipt</button>
                    <button type="button" id="invoiceBtn" class="composer-menu-item" data-icon="file-plus">Add invoice</button>
                </div>
            </details>
            <input type="file" id="receiptInput" accept="image/*" hidden>
            <input type="file" id="photoInput" accept="image/*" hidden>
            <input type="file" id="invoiceInput" accept="image/*,application/pdf" hidden>
            <button type="button" id="cardsBtn" class="ghost cards-btn" title="Cards" aria-label="Open a card" aria-haspopup="true" aria-expanded="false"><span data-icon="layout-grid" data-icon-only></span></button>
            <button type="button" id="composerMore" class="ghost composer-more" title="More" aria-label="Show the other buttons" aria-expanded="false"><span data-icon="chevron-right" data-icon-only></span></button>
            <textarea id="input" rows="1" placeholder="Message Kachow…" autocomplete="off"></textarea>
            <button type="button" id="mic" class="ghost mic" title="Talk to Kachow" aria-label="Talk to Kachow" hidden><span data-icon="mic" data-icon-only></span></button>
            <button type="submit" id="send" aria-label="Send" title="Send"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 20V6M6 12l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </form>
        </div><!-- /.workspace -->
    </div>
    <script src="<?= asset('icons.js') ?>" defer></script>
    <script src="<?= asset('power-chart.js') ?>" defer></script>
    <script src="<?= asset('workout-timer.js') ?>" defer></script>
    <script src="<?= bundleUrl('script') ?>" defer></script>
<?php endif; ?>
</body>
</html>
