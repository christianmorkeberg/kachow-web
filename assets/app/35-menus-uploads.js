    // ---------- Cards button (phones / tablets): a sheet with every card, your own first, then the ones opened this session ----------
    (function initCardSheet() {
        var btn = document.getElementById('cardsBtn');
        var composer = document.getElementById('composer');
        if (!btn || !composer) return;
        var sheet = document.createElement('div');
        sheet.className = 'card-sheet';
        sheet.id = 'cardSheet';
        sheet.hidden = true;
        document.body.appendChild(sheet);

        function head(text) {
            var h = document.createElement('div');
            h.className = 'cs-head';
            h.textContent = text;
            sheet.appendChild(h);
        }
        function tile(grid, iconName, label, open, mine, isOpen) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'cs-tile' + (mine ? ' is-mine' : '') + (isOpen ? ' is-open' : '');
            b.innerHTML = icon(iconName);
            var t = document.createElement('span');
            t.textContent = label;
            b.appendChild(t);
            b.addEventListener('click', function () { close(); open(); });
            grid.appendChild(b);
        }
        function fill() {
            sheet.innerHTML = '';
            var mine = homeCards.length ? homeCards.slice() : [];
            var rest = HOME_CARD_ORDER.filter(function (k) { return mine.indexOf(k) === -1; });
            var grid = document.createElement('div');
            grid.className = 'cs-grid';
            if (mine.length) {
                head(daText('Your cards', 'Dine kort'));
                mine.forEach(function (k) { var c = HOME_CARDS[k]; tile(grid, c.icon, daText(c.en, c.da), function () { openHomeCard(k); }, true, railKind(panelKind) === c.kind); });
                sheet.appendChild(grid);
                grid = document.createElement('div');
                grid.className = 'cs-grid';
                head(daText('All cards', 'Alle kort'));
            }
            // The rest, in subtle groups (a quiet label per group, no boxes).
            var left = rest.slice();
            var extras = RAIL_STAPLES.filter(function (st) {   // default staples that are not in HOME_CARDS (Appearance …)
                return !HOME_CARD_ORDER.some(function (k) { return HOME_CARDS[k].kind === st.kind; });
            });
            CARD_GROUPS.forEach(function (g, gi) {
                var keys = g[2].filter(function (k) { return left.indexOf(k) !== -1; });
                var last = gi === CARD_GROUPS.length - 1;
                if (!keys.length && !(last && extras.length)) return;
                var sub = document.createElement('div');
                sub.className = 'cs-sub';
                sub.textContent = daText(g[0], g[1]);
                grid.appendChild(sub);
                keys.forEach(function (k) { var c = HOME_CARDS[k]; left.splice(left.indexOf(k), 1); tile(grid, c.icon, daText(c.en, c.da), function () { openHomeCard(k); }, false, railKind(panelKind) === c.kind); });
                if (last) extras.forEach(function (st) { tile(grid, st.icon, st.label, st.open, false, railKind(panelKind) === st.kind); });
            });
            left.forEach(function (k) { var c = HOME_CARDS[k]; tile(grid, c.icon, daText(c.en, c.da), function () { openHomeCard(k); }, false, railKind(panelKind) === c.kind); });   // a new card no group knows yet
            sheet.appendChild(grid);
            if (railRecents.length) {
                head(daText('Opened this session', 'Åbnet i denne session'));
                var g2 = document.createElement('div');
                g2.className = 'cs-grid';
                railRecents.forEach(function (r) { tile(g2, r.icon, r.label, function () { presentCard(r.card); }, false, railKind(panelKind) === r.kind); });
                sheet.appendChild(g2);
            }
        }
        function place() {
            if (isDesktopLayout()) {   // beside the rail, from the top
                sheet.style.bottom = '';
                sheet.style.top = '72px';
                return;
            }
            sheet.style.top = '';
            var top = composer.getBoundingClientRect().top;
            sheet.style.bottom = Math.max(8, Math.round(window.innerHeight - top + 8)) + 'px';
        }
        function open() { fill(); place(); sheet.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
        openAllCards = function () { if (sheet.hidden) open(); else close(); };
        function close() { sheet.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
        btn.addEventListener('click', function (ev) { ev.stopPropagation(); if (sheet.hidden) open(); else close(); });
        document.addEventListener('click', function (ev) { if (!sheet.hidden && !sheet.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) close(); });
        document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !sheet.hidden) close(); });
        window.addEventListener('resize', function () { if (!sheet.hidden) place(); });
    })();

    // ---------- While typing on a phone the ＋ / cards / mic buttons step aside (CSS); this little chevron brings them back and puts them away again ----------
    (function initComposerMore() {
        var comp = document.getElementById('composer'), more = document.getElementById('composerMore'), field = document.getElementById('input');
        if (!comp || !more || !field) return;
        function set(on) { comp.classList.toggle('more', on); more.setAttribute('aria-expanded', on ? 'true' : 'false'); }
        more.addEventListener('pointerdown', function (e) { e.preventDefault(); });   // keep the keyboard up and the cursor where it was
        more.addEventListener('click', function () { set(!comp.classList.contains('more')); });
        // Start over each time: an emptied field (or a sent message) is back to the normal row.
        field.addEventListener('input', function () { if (field.value === '') set(false); });
        comp.addEventListener('submit', function () { setTimeout(function () { if (field.value === '') set(false); }, 0); });
    })();

    // ---------- Composer overflow menu (＋ → New chat / Add receipt) ----------
    (function initComposerMenu() {
        var menu = document.getElementById('composerMenu');
        if (!menu) return;
        // The items keep their own handlers (New chat / receipt); just collapse after.
        menu.querySelectorAll('.composer-menu-item').forEach(function (b) {
            b.addEventListener('click', function () { menu.removeAttribute('open'); });
        });
        // Close when tapping anywhere outside the menu.
        document.addEventListener('click', function (ev) {
            if (menu.open && !menu.contains(ev.target)) menu.removeAttribute('open');
        });
    })();

    // ---------- Top-bar overflow menu (☰) ----------
    (function initTopbarMenu() {
        var menu = document.getElementById('topbarMenu');
        if (!menu) return;
        document.addEventListener('click', function (ev) {
            if (menu.open && !menu.contains(ev.target)) menu.removeAttribute('open');
        });
        // Opening Notifications hands off to its modal, so collapse the menu.
        var notif = document.getElementById('notifBtn');
        if (notif) notif.addEventListener('click', function () { menu.removeAttribute('open'); });
        // Settings → the Settings card (every setting, grouped).
        var setBtn = document.getElementById('settingsBtn');
        if (setBtn) setBtn.addEventListener('click', function () {
            menu.removeAttribute('open');
            openHomeCard('settings');
        });
        // Appearance → show the theme picker card.
        var appBtn = document.getElementById('appearanceBtn');
        if (appBtn) appBtn.addEventListener('click', function () {
            menu.removeAttribute('open');
            openAppearanceCard();
        });
    })();

    // ---------- Theme: sync chrome colour on load, reconcile with server ----------
    (function initTheme() {
        // The inline <head> script already set data-theme from localStorage (no flash);
        // re-apply so the browser theme-colour meta matches too.
        applyTheme(themeChoice(), false);
        // Pull the account's saved choice and looks (set on another device) and apply if anything differs.
        fetch('/api/settings.php', { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                var v = j && j.values;
                if (!v) return;
                var changed = false;
                if (v.theme_dark && v.theme_dark !== lsGet(THEME_DARK_KEY)) { lsSet(THEME_DARK_KEY, v.theme_dark); changed = true; }
                if (v.theme_light && v.theme_light !== lsGet(THEME_LIGHT_KEY)) { lsSet(THEME_LIGHT_KEY, v.theme_light); changed = true; }
                if (v.theme && v.theme !== lsGet(THEME_KEY)) changed = true;
                if (changed) applyTheme(v.theme || themeChoice(), false);
            })
            .catch(function () { /* offline / not logged in — keep the local theme */ });
    })();

    // ---------- Start cards picker (☰ → Start cards) ----------
    (function initHomeCardsPicker() {
        var btn = document.getElementById('homeCardsBtn');
        var modal = document.getElementById('homeCardsModal');
        var list = document.getElementById('homeCardsList');
        if (!btn || !modal || !list) return;

        var state = { chosen: [] };
        function render() { fillHomeCardsList(list, state, render); }
        function openModal() {
            var menu = document.getElementById('topbarMenu');
            if (menu) menu.removeAttribute('open');
            (homeCardsReady || Promise.resolve(homeCards)).then(function () {
                state.chosen = homeCards.slice();
                render();
                modal.hidden = false;
            });
        }
        function closeModal() { modal.hidden = true; }
        function saveValue(value) {
            saveHomeCards(value, function (ok, msg) {
                toast(msg);
                if (ok) closeModal();
            });
        }
        btn.addEventListener('click', openModal);
        document.getElementById('homeCardsClose').addEventListener('click', closeModal);
        modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
        document.getElementById('homeCardsSave').addEventListener('click', function () { saveValue(state.chosen.join(',')); });
        document.getElementById('homeCardsReset').addEventListener('click', function () { saveValue(''); });
    })();

    // ---------- Receipt photo upload ----------
    (function initReceiptUpload() {
        var btn = document.getElementById('receiptBtn');
        var fileInput = document.getElementById('receiptInput');
        if (!btn || !fileInput) return;
        btn.addEventListener('click', function () { fileInput.click(); });
        fileInput.addEventListener('change', function () {
            var file = fileInput.files && fileInput.files[0];
            fileInput.value = ''; // allow re-picking the same file
            if (file) uploadReceipt(file);
        });
    })();

    // ---------- General photo upload (read & act) ----------
    (function initPhotoUpload() {
        var btn = document.getElementById('photoBtn');
        var fileInput = document.getElementById('photoInput');
        if (!btn || !fileInput) return;
        btn.addEventListener('click', function () { fileInput.click(); });
        fileInput.addEventListener('change', function () {
            var file = fileInput.files && fileInput.files[0];
            fileInput.value = ''; // allow re-picking the same file
            if (!file) return;
            // Whatever the user typed in the composer rides along as a caption/instruction.
            var caption = (input.value || '').trim();
            input.value = '';
            autogrow();
            uploadPhoto(file, caption);
        });
    })();

    // ---------- Invoice upload → income draft (image or PDF) ----------
    function uploadInvoice(file) {
        clearEmptyHint();
        addMessage(daText('Invoice', 'Faktura') + ' (PDF/photo)', 'user');
        var typing = addMessage(daText('Reading the invoice…', 'Læser fakturaen…'), 'assistant');
        typing.classList.add('typing');
        var av = typing.querySelector('.avatar');
        if (av) av.src = AVATAR_FLYING;

        var fd = new FormData();
        fd.append('invoice', file);
        fetch('/api/income-upload.php', { method: 'POST', credentials: 'same-origin', body: fd })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (res) {
                typing.remove();
                if (!res.ok || !res.j || res.j.error) {
                    addMessage((res.j && res.j.error) || daText('Could not read that invoice.', 'Kunne ikke læse fakturaen.'), 'error');
                    return;
                }
                addMessage(daText("Here's what I read — check and confirm:", 'Her er hvad jeg læste — tjek og bekræft:'), 'assistant');
                if (res.j.card) presentCard(res.j.card);
            })
            .catch(function () { typing.remove(); addMessage(daText('Network error uploading the invoice.', 'Netværksfejl ved upload af fakturaen.'), 'error'); });
    }

    (function initInvoiceUpload() {
        var btn = document.getElementById('invoiceBtn');
        var fileInput = document.getElementById('invoiceInput');
        if (!btn || !fileInput) return;
        btn.addEventListener('click', function () { fileInput.click(); });
        fileInput.addEventListener('change', function () {
            var file = fileInput.files && fileInput.files[0];
            fileInput.value = ''; // allow re-picking the same file
            if (file) uploadInvoice(file);
        });
    })();

    // ---------- Connect a mailbox over IMAP (app password) ----------
    (function initImapConnect() {
        var modal = document.getElementById('imapModal');
        if (!modal) return;
        var closeBtn = document.getElementById('imapClose');
        var title = document.getElementById('imapTitle');
        var hint = document.getElementById('imapHint');
        var email = document.getElementById('imapEmail');
        var password = document.getElementById('imapPassword');
        var host = document.getElementById('imapHost');
        var port = document.getElementById('imapPort');
        var ssl = document.getElementById('imapSsl');
        var errorBox = document.getElementById('imapError');
        var connectBtn = document.getElementById('imapConnect');

        var PRESETS = {
            outlook: {
                title: 'Connect Hotmail / Outlook',
                hint: 'Enter your full Hotmail/Outlook address and an app password (Microsoft account → Security → app passwords). Two-step verification must be on.',
                host: 'outlook.office365.com', port: 993, ssl: true,
            },
            custom: {
                title: 'Connect a mailbox (IMAP)',
                hint: 'Enter your mailbox\'s IMAP server, your address, and its password (or an app password).',
                host: '', port: 993, ssl: true,
            },
        };

        document.querySelectorAll('[data-imap-preset]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var d = btn.closest('details');
                if (d) d.removeAttribute('open');   // close the email menu popover
                open(btn.getAttribute('data-imap-preset'));
            });
        });
        if (closeBtn) closeBtn.addEventListener('click', close);
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
        if (connectBtn) connectBtn.addEventListener('click', submit);

        function open(presetKey) {
            var p = PRESETS[presetKey] || PRESETS.custom;
            title.textContent = p.title;
            hint.textContent = p.hint;
            host.value = p.host;
            port.value = p.port;
            ssl.checked = p.ssl;
            password.value = '';
            hideError();
            modal.hidden = false;
            setTimeout(function () { email.focus(); }, 30);
        }
        function close() { modal.hidden = true; }
        function hideError() { errorBox.hidden = true; errorBox.textContent = ''; }
        function showError(msg) { errorBox.hidden = false; errorBox.textContent = msg; }

        function submit() {
            hideError();
            var body = {
                email: (email.value || '').trim(),
                password: password.value || '',
                host: (host.value || '').trim(),
                port: parseInt(port.value, 10) || 993,
                ssl: !!ssl.checked,
            };
            if (!body.email || !body.password || !body.host) {
                showError('Email, app password and server are all required.');
                return;
            }
            connectBtn.disabled = true;
            connectBtn.textContent = 'Connecting…';
            fetch('/api/email-imap-connect.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(body),
            })
                .then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, d: d }; }); })
                .then(function (r) {
                    if (r.ok && r.d && r.d.ok) {
                        // Reload so the topbar badge + connected list refresh.
                        window.location.href = '/index.php?email=connected';
                        return;
                    }
                    showError((r.d && r.d.error) || 'Could not connect that mailbox.');
                    connectBtn.disabled = false;
                    connectBtn.textContent = 'Connect';
                })
                .catch(function () {
                    showError('Network error. Please try again.');
                    connectBtn.disabled = false;
                    connectBtn.textContent = 'Connect';
                });
        }
    })();

    // ---------- Disconnect a mailbox (the × next to it in the menu) ----------
    document.querySelectorAll('[data-email-disconnect]').forEach(function (btn) {
        btn.addEventListener('click', function (ev) {
            ev.preventDefault(); ev.stopPropagation();
            var email = btn.getAttribute('data-email') || 'this mailbox';
            if (!window.confirm(daText('Disconnect ' + email + '? Kachow will no longer read or send from it.', 'Frakobl ' + email + '? Kachow læser og sender ikke længere fra den.'))) return;
            btn.disabled = true;
            fetch('/api/email-disconnect.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify({ id: Number(btn.getAttribute('data-email-disconnect')) })
            })
                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                .then(function (r) {
                    if (r.ok && r.j && r.j.ok) {
                        var row = btn.closest('.tm-acc');
                        if (row) row.remove();
                        toast(daText('Disconnected.', 'Frakoblet.'));
                    } else {
                        btn.disabled = false;
                        toast((r.j && r.j.error) || daText('Could not disconnect.', 'Kunne ikke frakoble.'));
                    }
                })
                .catch(function () { btn.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
        });
    });

