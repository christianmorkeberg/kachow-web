    // ---- Settings: ONE place for everything — General (all settings + appearance + start cards), Accounts (calendar, mail), People (connections and what is shared), Notifications, Devices, Developer. ----
    var SET_TABS = [['general', 'General', 'Generelt'], ['accounts', 'Accounts', 'Konti'], ['people', 'People', 'Personer'], ['notifications', 'Notifications', 'Notifikationer'], ['devices', 'Devices', 'Enheder'], ['developer', 'Developer', 'Udvikler']];
    var setTabKey = 'kachow-settings-tab';
    function setEl(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    // Draws a card with its ordinary renderer and moves the result into $container (so Appearance and the Start cards live inside Settings without being written twice).
    function embedRendered(container, renderFn, card) {
        var orig = messages.appendChild;   // the renderers end with messages.appendChild(wrap): catch that one call (presentCard does the same for the card panel)
        messages.appendChild = function (node) { return container.appendChild(node); };
        try {
            renderFn(card);
        } finally {
            messages.appendChild = orig;
        }
    }
    function renderSettings(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card settings-card';
        buildSettings(wrap, card, null);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }
    function buildSettings(wrap, card, tab) {
        wrap.innerHTML = '';
        var saved = null;
        try { saved = localStorage.getItem(setTabKey); } catch (e) { /* ignore */ }
        tab = tab || (SET_TABS.some(function (t) { return t[0] === saved; }) ? saved : 'general');
        wrap.appendChild(setEl('div', 'plan-card-title', daText('Settings', 'Indstillinger')));

        var bar = setEl('div', 'set-tabs');
        SET_TABS.forEach(function (t) {
            var b = setEl('button', 'cm-view set-tab' + (t[0] === tab ? ' on' : ''));
            b.type = 'button';
            setIconText(b, { general: 'sliders-horizontal', accounts: 'user', people: 'users', notifications: 'bell', devices: 'layout-grid', developer: 'wrench' }[t[0]], daText(t[1], t[2]));
            b.addEventListener('click', function () {
                try { localStorage.setItem(setTabKey, t[0]); } catch (e) { /* ignore */ }
                buildSettings(wrap, card, t[0]);
            });
            bar.appendChild(b);
        });
        wrap.appendChild(bar);
        var panel = setEl('div', 'set-panel');
        wrap.appendChild(panel);
        var reload = function () {
            fetch('/api/settings.php?card=1', { credentials: 'same-origin' }).then(function (r) { return r.json(); })
                .then(function (j) {
                    if (j && j.card) {
                        var open = Array.prototype.map.call(wrap.querySelectorAll('.set-group'), function (d) { return d.open; });
                        buildSettings(wrap, j.card, tab);
                        wrap.querySelectorAll('.set-group').forEach(function (d, i) { d.open = !!open[i]; });
                    }
                }).catch(function () { /* keep what is shown */ });
        };
        if (tab === 'general') settingsGeneral(panel, card, reload);
        else if (tab === 'accounts') settingsAccounts(panel, card);
        else if (tab === 'people') settingsPeople(panel, card);
        else if (tab === 'notifications') {
            if (window.kachowNotifPanel) window.kachowNotifPanel(panel);
            else panel.appendChild(setEl('div', 'plan-empty', daText('Notifications are not available in this browser.', 'Notifikationer er ikke tilgængelige i denne browser.')));
        } else if (tab === 'devices') settingsDevices(panel);
        else settingsDeveloper(panel, card);
    }

    function settingsGeneral(panel, card, reload) {
        function save(item, value, status, row) {
            status.textContent = '…';
            status.className = 'set-status';
            return fetch('/api/settings.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ key: item.key, value: value }) })
                .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
                .then(function (res) {
                    if (!res.ok || !res.j || res.j.ok === false) {
                        status.textContent = (res.j && res.j.error) || daText('Not saved', 'Ikke gemt');
                        status.className = 'set-status is-err';
                        return null;
                    }
                    status.textContent = daText('Saved', 'Gemt');
                    status.className = 'set-status is-ok';
                    item.value = res.j.value;
                    item.is_custom = String(res.j.value) !== String(item.default);
                    if (row) row.classList.toggle('is-custom', item.is_custom);
                    return res.j;
                })
                .catch(function () { status.textContent = daText('Network error', 'Netværksfejl'); status.className = 'set-status is-err'; return null; });
        }
        // ---- search + categories (each category a collapsible section with its own icon tile) ----
        var META = {
            assistant: ['sparkles', '#8b6fd6'], company: ['receipt', '#3a8fd9'], books: ['landmark', '#3a9d6b'], mileage: ['car', '#d98a2b'],
            work: ['briefcase', '#4a6fa5'], location: ['map-pin', '#d9534f'], home: ['house', '#c79a12'], personal: ['user', '#d6598f'],
            other: ['sliders-horizontal', '#7a7f85'], appearance: ['palette', '#e0709a'], startcards: ['layout-grid', '#2fa3a3']
        };
        var sections = [];   // {det, rows:[{el, hay}], hay, head}
        var searchBox = setEl('div', 'sg-search');
        searchBox.innerHTML = icon('search', 'sg-search-ic');
        var q = document.createElement('input');
        q.type = 'search'; q.className = 'sg-search-in'; q.autocomplete = 'off'; q.setAttribute('enterkeyhint', 'search');
        q.placeholder = daText('Search settings…', 'Søg i indstillinger…');
        searchBox.appendChild(q);
        var qx = setEl('button', 'sg-search-x'); qx.type = 'button'; qx.innerHTML = icon('x'); qx.setAttribute('aria-label', daText('Clear', 'Ryd')); qx.hidden = true;
        searchBox.appendChild(qx);
        panel.appendChild(searchBox);
        var none = setEl('div', 'sg-none', daText('No setting matches that.', 'Ingen indstilling matcher.'));
        none.hidden = true;
        var restore = null;   // open/closed state of the sections before a search started

        function section(id, title, count, openIt) {
            var meta = META[id] || META.other;
            var det = setEl('details', 'set-group sg');
            det.style.setProperty('--g', meta[1]);
            if (openIt) det.open = true;
            var sum = setEl('summary', 'sg-head');
            var tile = setEl('span', 'sg-tile'); tile.innerHTML = icon(meta[0]);
            var tx = setEl('span', 'sg-title'); tx.appendChild(setEl('b', null, title));
            var sub = setEl('small', 'sg-sub'); tx.appendChild(sub);
            var chev = setEl('span', 'sg-chev'); chev.innerHTML = icon('chevron-down');
            sum.appendChild(tile); sum.appendChild(tx); sum.appendChild(chev);
            det.appendChild(sum);
            var body = setEl('div', 'sg-body');
            det.appendChild(body);
            var sec = { det: det, body: body, sub: sub, rows: [], total: count, title: title.toLowerCase() };
            sections.push(sec);
            return sec;
        }
        function updateSub(sec) {
            var changed = sec.rows.filter(function (r) { return r.el.classList.contains('is-custom'); }).length;
            sec.sub.textContent = sec.total ? sec.total + ' ' + (sec.total === 1 ? daText('setting', 'indstilling') : daText('settings', 'indstillinger')) + (changed ? ' · ' + changed + ' ' + daText('changed', 'ændret') : '') : '';
        }

        (card.groups || []).forEach(function (g, gi) {
            var sec = section(g.id, daText(g.en, g.da), (g.items || []).length, gi === 0);
            (g.items || []).forEach(function (it) {
                var row = setEl('div', 'set-row sr' + (it.is_custom ? ' is-custom' : ''));
                var status = setEl('span', 'set-status');
                var head = setEl('div', 'sr-head');
                head.appendChild(setEl('div', 'sr-label', it.label));
                var reset = setEl('button', 'sr-reset'); reset.type = 'button'; reset.innerHTML = icon('rotate-ccw') + '<span>' + daText('Reset', 'Nulstil') + '</span>';
                reset.title = daText('Back to the default: ', 'Tilbage til standard: ') + (it.default || '—');
                reset.addEventListener('click', function () { save(it, '', status, row).then(function (j) { if (j) reload(); }); });
                head.appendChild(status);
                head.appendChild(reset);
                row.appendChild(head);
                if (it.description) {
                    var d = setEl('div', 'sr-desc', it.description);
                    d.addEventListener('click', function () { d.classList.toggle('open'); });
                    row.appendChild(d);
                }
                if (it.type === 'dial') {
                    buildPersonality(row, { level: it.value });
                } else if (it.type === 'choice' && (it.choices || []).length <= 3) {
                    var seg = setEl('div', 'sr-seg');
                    (it.choices || []).forEach(function (c) {
                        var b = setEl('button', 'sr-seg-b' + (String(c.value) === String(it.value) ? ' on' : ''), daText(c.en, c.da));
                        b.type = 'button';
                        b.addEventListener('click', function () {
                            save(it, c.value, status, row).then(function (j) { if (j) seg.querySelectorAll('.sr-seg-b').forEach(function (x) { x.classList.toggle('on', x === b); }); updateSub(sec); });
                        });
                        seg.appendChild(b);
                    });
                    row.appendChild(seg);
                } else {
                    var field;
                    if (it.type === 'choice') {
                        field = document.createElement('select');
                        (it.choices || []).forEach(function (c) { var o = setEl('option', null, daText(c.en, c.da)); o.value = c.value; field.appendChild(o); });
                        field.value = it.value;
                        field.addEventListener('change', function () { save(it, field.value, status, row).then(function () { updateSub(sec); }); });
                    } else {
                        field = document.createElement(it.type === 'textarea' ? 'textarea' : 'input');
                        if (it.type === 'textarea') field.rows = 2; else field.type = 'text';
                        if (it.type === 'number') { field.inputMode = 'decimal'; row.classList.add('sr-short'); }
                        field.value = it.value;
                        field.placeholder = it.default || '';
                        field.addEventListener('change', function () { save(it, field.value.trim(), status, row).then(function () { updateSub(sec); }); });
                    }
                    field.classList.add('set-field');
                    row.appendChild(field);
                }
                sec.body.appendChild(row);
                sec.rows.push({ el: row, hay: (it.label + ' ' + (it.description || '') + ' ' + it.key.replace(/_/g, ' ')).toLowerCase() });
            });
            updateSub(sec);
            panel.appendChild(sec.det);
        });
        // The look and the start cards are settings too: shown here, written once (their own renderers).
        var lookSec = section('appearance', daText('Appearance', 'Udseende'), 0, false);
        var pair = themePair();
        embedRendered(lookSec.body, renderAppearance, { kind: 'appearance', theme: themeChoice(), theme_dark: pair.dark, theme_light: pair.light });
        lookSec.hay = 'appearance theme dark light look udseende tema mørk lys';
        lookSec.sub.textContent = daText('Theme, light / dark', 'Tema, lys / mørk');
        panel.appendChild(lookSec.det);
        var startSec = section('startcards', daText('Start cards', 'Startkort'), 0, false);
        embedRendered(startSec.body, renderHomeCards, { kind: 'home_cards', chosen: homeCards.slice() });
        startSec.hay = 'start cards home screen startkort forside';
        startSec.sub.textContent = daText('What opens at start', 'Hvad der åbner ved start');
        panel.appendChild(startSec.det);
        panel.appendChild(none);

        function applySearch() {
            var terms = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
            qx.hidden = !terms.length;
            if (terms.length && !restore) restore = sections.map(function (x) { return x.det.open; });
            var any = false;
            sections.forEach(function (sec, i) {
                if (!terms.length) {
                    sec.det.hidden = false;
                    sec.rows.forEach(function (r) { r.el.hidden = false; });
                    if (restore) sec.det.open = !!restore[i];
                    return;
                }
                var titleHit = terms.every(function (t) { return (sec.title + ' ' + (sec.hay || '')).indexOf(t) !== -1; });
                var hits = 0;
                sec.rows.forEach(function (r) {
                    var m = titleHit || terms.every(function (t) { return r.hay.indexOf(t) !== -1; });
                    r.el.hidden = !m;
                    if (m) hits++;
                });
                var show = hits > 0 || titleHit;
                sec.det.hidden = !show;
                if (show) { sec.det.open = true; any = true; }
            });
            if (!terms.length) restore = null;
            none.hidden = !terms.length || any;
        }
        q.addEventListener('input', applySearch);
        qx.addEventListener('click', function () { q.value = ''; applySearch(); q.focus(); });
    }

    function settingsAccounts(panel, card) {
        var acc = card.accounts || { calendar: { connected: false }, email: [] };
        var cal = setEl('div', 'set-acc-block');
        cal.appendChild(setEl('div', 'set-label', daText('Google Calendar', 'Google Kalender')));
        var calRow = setEl('div', 'set-acc-row');
        calRow.appendChild(setEl('span', 'set-acc-name', acc.calendar.connected ? daText('Connected', 'Forbundet') : daText('Not connected', 'Ikke forbundet')));
        var calBtn = setEl('a', 'sched-btn', acc.calendar.connected ? daText('Reconnect', 'Forbind igen') : daText('Connect', 'Forbind'));
        calBtn.href = 'index.php?action=connect_google';
        calRow.appendChild(calBtn);
        cal.appendChild(calRow);
        panel.appendChild(cal);

        var mail = setEl('div', 'set-acc-block');
        mail.appendChild(setEl('div', 'set-label', daText('Email', 'Mail')));
        if (!(acc.email || []).length) mail.appendChild(setEl('div', 'plan-empty', daText('No mailbox connected yet.', 'Ingen postkasse forbundet endnu.')));
        (acc.email || []).forEach(function (m) {
            var row = setEl('div', 'set-acc-row');
            row.appendChild(setEl('span', 'set-acc-name', m.email + ' · ' + m.provider));
            var x = setEl('button', 'set-reset', daText('Disconnect', 'Frakobl'));
            x.type = 'button';
            x.addEventListener('click', function () {
                if (!window.confirm(daText('Disconnect ' + m.email + '? Kachow will no longer read or send from it.', 'Frakobl ' + m.email + '? Kachow læser og sender ikke længere fra den.'))) return;
                x.disabled = true;
                fetch('/api/email-disconnect.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ id: m.id }) })
                    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                    .then(function (r) {
                        if (r.ok && r.j && r.j.ok) { row.remove(); toast(daText('Disconnected.', 'Frakoblet.')); }
                        else { x.disabled = false; toast((r.j && r.j.error) || daText('Could not disconnect.', 'Kunne ikke frakoble.')); }
                    })
                    .catch(function () { x.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
            });
            row.appendChild(x);
            mail.appendChild(row);
        });
        var add = setEl('div', 'set-links');
        [['Gmail', 'index.php?action=connect_gmail'], ['Hotmail / Outlook', 'index.php?action=connect_outlook']].forEach(function (l) {
            var a = setEl('a', 'sched-btn', '+ ' + l[0]);
            a.href = l[1];
            add.appendChild(a);
        });
        var imap = setEl('button', 'sched-btn', '+ ' + daText('Other mailbox (IMAP)', 'Anden postkasse (IMAP)'));
        imap.type = 'button';
        imap.addEventListener('click', function () { var b = document.querySelector('[data-imap-preset="custom"]'); if (b) b.click(); });
        add.appendChild(imap);
        mail.appendChild(add);
        panel.appendChild(mail);
    }

    function settingsPeople(panel, card) {
        var people = card.people || { connections: [], scopes: [], is_admin: false };
        var box = setEl('div', 'set-people');
        panel.appendChild(box);
        var scopeLabel = { workouts: 'Workouts', wishlist: 'Wishlist', calendar: 'Calendar', cycle: 'Cycle', home: 'Home devices', vinyls: 'Vinyls', work_hours: 'Work hours' };
        function post(body) {
            box.classList.add('loading');
            return fetch('/api/connections.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
                .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
                .then(function (res) {
                    box.classList.remove('loading');
                    if (res.ok && res.j && res.j.people) { people = res.j.people; draw(res.j); return res.j; }
                    toast((res.j && res.j.error) || daText('That did not work.', 'Det virkede ikke.'));
                    return null;
                })
                .catch(function () { box.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); return null; });
        }
        function scopeBoxes(parent, checked) {
            var wrapS = setEl('div', 'set-scopes');
            (people.scopes || []).forEach(function (sc) {
                var lab = setEl('label', 'set-scope');
                lab.title = sc.help;
                var cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.value = sc.key;
                cb.checked = (checked || []).indexOf(sc.key) !== -1;
                lab.appendChild(cb);
                lab.appendChild(document.createTextNode(' ' + (scopeLabel[sc.key] || sc.key)));
                wrapS.appendChild(lab);
            });
            parent.appendChild(wrapS);
            return function () { return Array.prototype.filter.call(wrapS.querySelectorAll('input'), function (i) { return i.checked; }).map(function (i) { return i.value; }); };
        }
        function draw(extra) {
            box.innerHTML = '';
            var list = people.connections || [];
            if (!list.length) box.appendChild(setEl('div', 'plan-empty', daText('You are not connected to anyone yet.', 'Du er ikke forbundet med nogen endnu.')));
            list.forEach(function (c) {
                var row = setEl('div', 'set-person');
                var who = (c.person && (c.person.name || c.person.email)) || '?';
                var head = setEl('div', 'set-person-head');
                head.appendChild(setEl('span', 'set-label', who));
                if (c.person && c.person.name) head.appendChild(setEl('span', 'set-desc', c.person.email));
                row.appendChild(head);
                if (c.status === 'pending' && c.direction === 'incoming') {
                    row.appendChild(setEl('div', 'set-desc', daText('wants to connect. Choose what you share back:', 'vil forbindes. Vælg hvad du deler tilbage:')));
                    var picked = scopeBoxes(row, ['workouts']);
                    var act = setEl('div', 'set-links');
                    var ok = setEl('button', 'sched-btn', daText('Accept', 'Accepter')); ok.type = 'button';
                    ok.addEventListener('click', function () { post({ action: 'accept', connection_id: c.connection_id, share: picked() }); });
                    var no = setEl('button', 'sched-btn', daText('Decline', 'Afvis')); no.type = 'button';
                    no.addEventListener('click', function () { post({ action: 'remove', connection_id: c.connection_id }); });
                    act.appendChild(ok); act.appendChild(no);
                    row.appendChild(act);
                } else if (c.status === 'pending') {
                    row.appendChild(setEl('div', 'set-desc', daText('Request sent — waiting for them.', 'Anmodning sendt — venter på dem.')));
                    var cn = setEl('button', 'set-reset', daText('Cancel request', 'Annuller anmodning')); cn.type = 'button';
                    cn.addEventListener('click', function () { post({ action: 'remove', connection_id: c.connection_id }); });
                    row.appendChild(cn);
                } else {
                    row.appendChild(setEl('div', 'set-desc', daText('You share (tap to change):', 'Du deler (tryk for at ændre):')));
                    var cur = scopeBoxes(row, c.you_share || []);
                    row.querySelectorAll('.set-scope input').forEach(function (i) {
                        i.addEventListener('change', function () { post({ action: 'sharing', connection_id: c.connection_id, share: cur() }); });
                    });
                    row.appendChild(setEl('div', 'set-desc', daText('They share with you: ', 'De deler med dig: ') + ((c.they_share || []).map(function (k) { return scopeLabel[k] || k; }).join(', ') || daText('nothing', 'ingenting'))));
                    var rm = setEl('button', 'set-reset', daText('Remove connection', 'Fjern forbindelse')); rm.type = 'button';
                    rm.addEventListener('click', function () {
                        if (rm.getAttribute('data-sure') !== '1') { rm.setAttribute('data-sure', '1'); rm.textContent = daText('Really remove?', 'Fjern helt?'); setTimeout(function () { if (rm.isConnected) { rm.removeAttribute('data-sure'); rm.textContent = daText('Remove connection', 'Fjern forbindelse'); } }, 4000); return; }
                        post({ action: 'remove', connection_id: c.connection_id });
                    });
                    row.appendChild(rm);
                }
                box.appendChild(row);
            });
            // Connect with someone who has an account.
            var add = setEl('div', 'set-person');
            add.appendChild(setEl('div', 'set-label', daText('Connect with someone', 'Forbind med nogen')));
            var em = document.createElement('input');
            em.type = 'email'; em.className = 'set-field'; em.placeholder = daText('Their account email', 'Deres konto-mail'); em.autocomplete = 'off';
            add.appendChild(em);
            add.appendChild(setEl('div', 'set-desc', daText('What you share with them:', 'Hvad du deler med dem:')));
            var chosen = scopeBoxes(add, []);
            var send = setEl('button', 'sched-btn', daText('Send request', 'Send anmodning')); send.type = 'button';
            send.addEventListener('click', function () {
                if (!em.value.trim()) return;
                post({ action: 'request', email: em.value.trim(), share: chosen() }).then(function (j) { if (j) toast(daText('Request sent.', 'Anmodning sendt.')); });
            });
            add.appendChild(send);
            box.appendChild(add);
            if (people.is_admin) {
                var inv = setEl('div', 'set-person');
                inv.appendChild(setEl('div', 'set-label', daText('Invite a new person (admin)', 'Inviter en ny person (admin)')));
                var ie = document.createElement('input');
                ie.type = 'email'; ie.className = 'set-field'; ie.placeholder = daText('Their email — they get a link to create an account', 'Deres mail — de får et link til at oprette en konto'); ie.autocomplete = 'off';
                inv.appendChild(ie);
                var ib = setEl('button', 'sched-btn', daText('Send invite', 'Send invitation')); ib.type = 'button';
                var out = setEl('div', 'set-desc');
                ib.addEventListener('click', function () {
                    if (!ie.value.trim()) return;
                    post({ action: 'invite', email: ie.value.trim() }).then(function (j) { if (j) { toast(daText('Invitation created.', 'Invitation oprettet.')); } });
                });
                inv.appendChild(ib);
                inv.appendChild(out);
                if (extra && extra.invite_url) {
                    var link = setEl('a', 'set-desc', extra.invite_url);
                    link.href = extra.invite_url;
                    inv.appendChild(link);
                }
                box.appendChild(inv);
            }
        }
        draw(null);
    }

    function settingsDevices(panel) {
        panel.appendChild(setEl('div', 'set-desc', daText('Setup links and tokens are created by Kachow, so these ask it in the chat.', 'Opsætningslinks og tokens laves af Kachow, så disse spørger den i chatten.')));
        var list = setEl('div', 'set-links');
        var kiosk = setEl('a', 'sched-btn', daText('Open the kiosk display', 'Åbn kiosk-skærmen'));
        kiosk.href = 'kiosk.php';
        list.appendChild(kiosk);
        [[daText('Kiosk setup', 'Kiosk-opsætning'), 'Show my kiosk setup'],
         [daText('Location tracking setup', 'Opsætning af positionssporing'), 'Show my location tracking setup'],
         [daText('Home agent setup', 'Opsætning af hjemmeagent'), 'Show my home agent setup'],
         [daText('Radiator / lights gateway script', 'Gateway-script til radiatorer / lys'), 'Show my gateway script'],
         [daText('Sensor setup', 'Sensor-opsætning'), 'Show my sensor setup']].forEach(function (d) {
            var b = trailChev(setEl('button', 'sched-btn', d[0]));
            b.type = 'button';
            b.addEventListener('click', function () { send(d[1]); });
            list.appendChild(b);
        });
        panel.appendChild(list);
    }

    function settingsDeveloper(panel, card) {
        var dev = document.getElementById('devModeToggle');
        var row = setEl('div', 'set-acc-row');
        row.appendChild(setEl('span', 'set-acc-name', daText('Developer mode (shows diagnostics under replies)', 'Udviklertilstand (viser diagnostik under svar)')));
        var tg = setEl('button', 'sched-btn', dev && dev.getAttribute('aria-pressed') === 'true' ? daText('On — turn off', 'Til — slå fra') : daText('Off — turn on', 'Fra — slå til'));
        tg.type = 'button';
        tg.addEventListener('click', function () { if (dev) dev.click(); setTimeout(function () { tg.textContent = dev && dev.getAttribute('aria-pressed') === 'true' ? daText('On — turn off', 'Til — slå fra') : daText('Off — turn on', 'Fra — slå til'); }, 50); });
        row.appendChild(tg);
        panel.appendChild(row);
        var list = setEl('div', 'set-links');
        var ins = trailChev(setEl('button', 'sched-btn', daText('Insights (usage)', 'Indsigt (forbrug)')));
        ins.type = 'button';
        ins.addEventListener('click', function () { var b = document.getElementById('insightsBtn'); if (b) b.click(); });
        list.appendChild(ins);
        [['feedback', daText('Reports', 'Rapporter')], ['dev_ideas', daText('Dev ideas', 'Udviklingsidéer')], ['recruiter', daText('Recruiter', 'Rekruttering')]].forEach(function (c) {
            if (!HOME_CARDS[c[0]]) return;
            var b = trailChev(setEl('button', 'sched-btn', c[1]));
            b.type = 'button';
            b.addEventListener('click', function () { openHomeCard(c[0]); });
            list.appendChild(b);
        });
        panel.appendChild(list);
    }

