    // ---- Reminders: fired ones wait here, emphasized and unticked, until approved (ticked). A nudge is only ever on request. ----
    function renderReminders(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card rem-card';
        buildReminders(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
        if (typeof card.badge === 'number') setAppIconBadge(card.badge);
    }

    function remPost(body, wrap) {
        wrap.classList.add('loading');
        return fetch('/api/reminders.php', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body)
        }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (res) {
            wrap.classList.remove('loading');
            if (res && res.card) {
                buildReminders(wrap, res.card);
                if (panelCard && panelCard.kind === 'reminders') {   // keep the panel's and the rail's copy current
                    panelCard = res.card;
                    railRecents.forEach(function (r) { if (r.kind === 'reminders') r.card = res.card; });
                    if (cardPanelSub) cardPanelSub.textContent = cardSubFor(res.card);
                }
                if (typeof res.badge === 'number') setAppIconBadge(res.badge);
                if (res.stale) toast(daText('That one was already handled.', 'Den var allerede håndteret.'));
            } else {
                toast((res && res.error) || daText('Could not do that.', 'Kunne ikke det.'));
            }
        }).catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
    }

    // Tomorrow 09:00 in Copenhagen as "YYYY-MM-DD HH:MM" (the server reads it as local time).
    function remTomorrowNine() {
        var today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' });
        var d = new Date(today + 'T12:00:00Z');
        d.setUTCDate(d.getUTCDate() + 1);
        return d.toISOString().slice(0, 10) + ' 09:00';
    }

    // Udlæg: every expense paid with private money, owed or paid back.
    function udlaegTag(parent, it) {
        if (!it || !it.udlaeg) return;
        var t = document.createElement('span');
        t.className = 'udl-tag udl-' + it.udlaeg;
        t.textContent = it.udlaeg === 'owed' ? daText('paid privately · owed', 'udlæg · til gode') : daText('paid privately · repaid', 'udlæg · tilbagebetalt');
        t.title = it.udlaeg === 'owed' ? daText('Paid with private money, not paid back yet', 'Betalt med private penge, ikke tilbagebetalt endnu') : daText('Paid with private money, paid back', 'Betalt med private penge, tilbagebetalt');
        parent.appendChild(t);
    }

    function openUdlaeg() {   // the Expenses card, all time, paid-privately ones, opened on what is still owed
        fetch('/api/expenses.php?period=all&paid_privately=any', { credentials: 'same-origin' }).then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) { j.card.filter = 'owed'; presentCard(j.card, 'open'); } })
            .catch(function () { toast(daText('Could not open that.', 'Kunne ikke åbne den.')); });
    }

    // Regnskabspakke (loan pack): year switch, key figures, one tab per statement, downloads, and a form for balance items the books cannot know.
    function renderLoanPack(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card lp-card';
        buildLoanPack(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function lpFetch(wrap, url, body) {
        wrap.classList.add('loading');
        var opts = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) } : { credentials: 'same-origin' };
        return fetch(url, opts).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (res) {
            wrap.classList.remove('loading');
            if (res && res.card) {
                buildLoanPack(wrap, res.card);
                if (panelCard && panelCard.kind === 'loan_pack') {
                    panelCard = res.card;
                    railRecents.forEach(function (r) { if (r.kind === 'loan_pack') r.card = res.card; });
                }
            } else {
                toast((res && res.error) || daText('Could not do that.', 'Kunne ikke det.'));
            }
        }).catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
    }

    function buildLoanPack(wrap, card) {
        var tab = wrap._lpTab || 'result';
        if (!(card.sections || []).some(function (s) { return s.id === tab; })) tab = (card.sections[0] || {}).id;
        wrap._lpTab = tab;
        wrap.innerHTML = '';
        function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
        // Display only: 18000,00 → 18.000,00 (the exports keep the plain form so the sums still parse)
        function money(v) { return String(v).replace(/^(-?)(\d+),/, function (m, sg, int) { return sg + int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ','; }); }

        var head = el('div', 'lp-head');
        var prev = el('button', 'lp-nav'); prev.type = 'button'; chevBtn(prev, -1); prev.setAttribute('aria-label', daText('Previous year', 'Året før'));
        prev.addEventListener('click', function () { lpFetch(wrap, '/api/loanpack.php?year=' + (card.year - 1)); });
        var next = el('button', 'lp-nav'); next.type = 'button'; chevBtn(next, 1); next.setAttribute('aria-label', daText('Next year', 'Året efter'));
        next.disabled = !card.can_next;
        next.addEventListener('click', function () { lpFetch(wrap, '/api/loanpack.php?year=' + (card.year + 1)); });
        head.appendChild(prev); head.appendChild(el('div', 'lp-year', 'Regnskabspakke ' + card.year)); head.appendChild(next);
        wrap.appendChild(head);

        var key = card.key || {};
        var tiles = el('div', 'lp-tiles');
        [['Omsætning ekskl. moms', key.omsaetning], ['Resultat ekskl. moms', key.resultat], ['Egenkapital', key.egenkapital], ['Udestående inkl. moms', key.udestaaende]].forEach(function (t) {
            var d = el('div', 'lp-tile'); d.appendChild(el('div', 'lp-tile-k', t[0])); d.appendChild(el('div', 'lp-tile-v', money(t[1] || '0,00') + ' kr')); tiles.appendChild(d);
        });
        wrap.appendChild(tiles);

        var NAMES = { result: 'Resultat', balance: 'Balance', equity: 'Egenkapital', moms: 'Moms', customers: 'Kunder', invoices: 'Fakturaer', trial: 'Saldobalance', ledger: 'Kassekladde' };
        var tabs = el('div', 'lp-tabs');
        card.sections.forEach(function (s) {
            var b = el('button', 'lp-tab' + (s.id === tab ? ' on' : ''), NAMES[s.id] || s.title); b.type = 'button';
            b.addEventListener('click', function () { wrap._lpTab = s.id; buildLoanPack(wrap, card); });
            tabs.appendChild(b);
        });
        wrap.appendChild(tabs);

        var sec = card.sections.filter(function (s) { return s.id === tab; })[0];
        if (sec) {
            wrap.appendChild(el('div', 'lp-title', sec.title));
            var sc = el('div', 'lp-scroll'), tbl = document.createElement('table'); tbl.className = 'lp-table';
            var tr = document.createElement('tr');
            sec.labels.forEach(function (l) { tr.appendChild(el('th', null, l)); });
            var th = document.createElement('thead'); th.appendChild(tr); tbl.appendChild(th);
            var tb = document.createElement('tbody');
            sec.rows.forEach(function (r) {
                var row = document.createElement('tr');
                if (/^(I alt|Aktiver i alt|Passiver i alt|Gæld i alt|Udgifter i alt|Egenkapital$|Resultat før skat|Egenkapital 1\. januar|Beregnet egenkapital|Egenkapital i balancen|Difference)/.test(r[0]) || /^(Aktiver i alt|Passiver i alt|Gæld i alt|Egenkapital$)/.test(r[1] || '')) row.className = 'lp-sum';
                r.forEach(function (c) { var isNum = /^-?\d+,\d\d$/.test(c); row.appendChild(el('td', isNum ? 'num' : (c.length > 40 ? 'wrap' : null), isNum ? money(c) : c)); });   // dates and short text never break; only long free text wraps
                tb.appendChild(row);
            });
            tbl.appendChild(tb); sc.appendChild(tbl); wrap.appendChild(sc);
        }

        if (tab === 'balance') {
            wrap.appendChild(el('div', 'lp-note', daText('Bank: ', 'Bank: ') + (card.bank_source || '')));
            var items = card.items || [];
            if (items.length) {
                var ul = el('ul', 'lp-items');
                items.forEach(function (it) {
                    var li = el('li', null, (it.kind === 'liability' ? 'Gæld' : 'Aktiv') + ' · ' + it.label + ' · ' + money(String(it.amount.toFixed(2)).replace('.', ',')) + ' kr · ' + daText('from ', 'fra ') + it.as_of.split('-').reverse().join('-'));
                    var x = el('button', 'lp-x', '×'); x.type = 'button'; x.setAttribute('aria-label', daText('Remove', 'Fjern'));
                    x.addEventListener('click', function () { lpFetch(wrap, '/api/loanpack.php', { year: card.year, action: 'set_item', kind: it.kind, label: it.label, amount: 0 }); });
                    li.appendChild(x); ul.appendChild(li);
                });
                wrap.appendChild(ul);
            }
            var form = el('form', 'lp-form');
            var kind = document.createElement('select');
            [['asset', 'Aktiv (ejer)'], ['liability', 'Gæld (skylder)']].forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; kind.appendChild(op); });
            var label = document.createElement('input'); label.placeholder = 'Fx Udstyr, Lån, Bank'; label.maxLength = 80; label.required = true;
            var amount = document.createElement('input'); amount.placeholder = 'Beløb kr'; amount.inputMode = 'decimal'; amount.required = true;
            var go = el('button', 'lp-btn', daText('Save', 'Gem')); go.type = 'submit';
            form.appendChild(kind); form.appendChild(label); form.appendChild(amount); form.appendChild(go);
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                lpFetch(wrap, '/api/loanpack.php', { year: card.year, action: 'set_item', kind: kind.value, label: label.value, amount: amount.value });
            });
            wrap.appendChild(form);
            wrap.appendChild(el('div', 'lp-note', daText('Equipment, loans or a stated bank balance (label "Bank") — things the books cannot know. Valid from the date shown until you change it.', 'Udstyr, lån eller en oplyst banksaldo (navn "Bank") — det bøgerne ikke kan vide. Gælder fra datoen indtil du ændrer det.')));
        }

        var acts = el('div', 'lp-acts');
        [['PDF', card.pdf_url, 'file-down'], ['Excel', card.xlsx_url]].forEach(function (a) {
            var b = el('button', 'ep-btn' + (a[0] === 'PDF' ? ' is-main' : ''), a[0]); b.type = 'button';
            if (a[0] === 'PDF') setIconText(b, 'file-down', 'PDF');
            b.addEventListener('click', function () { downloadUrl(a[1]); });
            acts.appendChild(b);
        });
        var op = el('a', 'ep-btn', daText('Open', 'Åbn')); op.href = card.print_url || '#'; op.target = '_blank'; op.rel = 'noopener';
        acts.appendChild(op);
        wrap.appendChild(acts);
    }

    function buildReminders(wrap, card) {
        wrap.innerHTML = '';
        var open = card.open || [], upcoming = card.upcoming || [];
        var h = document.createElement('div');
        h.className = 'plan-card-title';
        h.textContent = daText('Reminders', 'Påmindelser') + (open.length ? ' · ' + open.length + daText(' waiting', ' venter') : '');
        wrap.appendChild(h);

        function btn(cls, html, label, fn) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = cls;
            b.innerHTML = html;
            b.setAttribute('aria-label', label);
            b.title = label;
            b.addEventListener('click', fn);
            return b;
        }
        function meta(text) {
            var m = document.createElement('div');
            m.className = 'rem-meta';
            m.textContent = text;
            return m;
        }

        var done = card.done || [];
        if (!open.length && !upcoming.length) {
            var none = document.createElement('div');
            none.className = 'rem-empty';
            none.textContent = daText('Nothing waiting for you ✓', 'Intet venter på dig ✓');
            wrap.appendChild(none);
        }

        var ul = document.createElement('ul');
        ul.className = 'rem-list';
        open.forEach(function (it) {
            var li = document.createElement('li');
            li.className = 'rem-item open' + (card.focus === it.id ? ' focus' : '');
            var body = document.createElement('div');
            body.className = 'rem-body';
            var t = document.createElement('div');
            t.className = 'rem-text';
            t.textContent = capFirst(it.text);
            body.appendChild(t);
            body.appendChild(meta((it.place ? daText('At ', 'Ved ') + it.place + ' · ' : '') + it.fired
                + (it.nudge ? ' · ' + daText('nudge ', 'påmindelse ') + it.nudge : '')));
            var chips = document.createElement('div');
            chips.className = 'rem-chips';
            chips.hidden = true;
            [[daText('30 min', '30 min'), { minutes: 30 }], [daText('1 hour', '1 time'), { minutes: 60 }], [daText('3 hours', '3 timer'), { minutes: 180 }],
                [daText('Tomorrow 09:00', 'I morgen 09:00'), { at: remTomorrowNine() }]].forEach(function (c) {
                chips.appendChild(btn('rem-chip', c[0], daText('Nudge me in ', 'Mind mig om ') + c[0], function () {
                    remPost(Object.assign({ action: 'nudge', id: it.id }, c[1]), wrap);
                }));
            });
            body.appendChild(chips);
            li.appendChild(btn('rem-tick', icon('check'), daText('Approve: done', 'Godkend: klaret'), function () { remPost({ action: 'approve', id: it.id }, wrap); }));
            li.appendChild(body);
            li.appendChild(btn('rem-act', icon('bell'), daText('Nudge me again…', 'Mind mig igen…'), function () { chips.hidden = !chips.hidden; }));
            li.appendChild(btn('rem-act', icon('x'), daText('Dismiss without approving', 'Fjern uden at godkende'), function () { remPost({ action: 'cancel', id: it.id }, wrap); }));
            ul.appendChild(li);
        });
        upcoming.forEach(function (it) {
            var li = document.createElement('li');
            li.className = 'rem-item upcoming';
            var body = document.createElement('div');
            body.className = 'rem-body';
            var t = document.createElement('div');
            t.className = 'rem-text';
            t.textContent = capFirst(it.text);
            body.appendChild(t);
            body.appendChild(meta(it.when || (it.place ? daText('Next time at ', 'Næste gang ved ') + it.place : '')));
            li.appendChild(body);
            li.appendChild(btn('rem-act', icon('x'), daText('Cancel the reminder', 'Annuller påmindelsen'), function () { remPost({ action: 'cancel', id: it.id }, wrap); }));
            ul.appendChild(li);
        });
        if (ul.children.length) wrap.appendChild(ul);

        // Ticked by mistake? The last 48 hours stay here; ticking one again puts it back as an open reminder (like a shopping item).
        if (done.length) {
            var det = document.createElement('details');
            det.className = 'rem-done';
            var sum = document.createElement('summary');
            sum.textContent = daText('Recently approved (' + done.length + ')', 'Nylig godkendt (' + done.length + ')');
            det.appendChild(sum);
            var dl = document.createElement('ul');
            dl.className = 'rem-list';
            done.forEach(function (it) {
                var li = document.createElement('li');
                li.className = 'rem-item approved';
                var body = document.createElement('div');
                body.className = 'rem-body';
                var t = document.createElement('div');
                t.className = 'rem-text';
                t.textContent = capFirst(it.text);
                body.appendChild(t);
                body.appendChild(meta(daText('Approved ', 'Godkendt ') + it.approved));
                li.appendChild(btn('rem-tick on', icon('check'), daText('Not done: put it back', 'Ikke klaret: sæt den tilbage'), function () { remPost({ action: 'reopen', id: it.id }, wrap); }));
                li.appendChild(body);
                dl.appendChild(li);
            });
            det.appendChild(dl);
            wrap.appendChild(det);
        }
    }

    // The red number on the app icon = reminders waiting for approval. The service worker sets it when a push arrives (sw.js);
    // here it is kept right when the app opens, comes back to the front, or a reminder is ticked. Unsupported browsers ignore it.
    function setAppIconBadge(n) {
        try {
            if (n > 0 && navigator.setAppBadge) navigator.setAppBadge(n).catch(function () { /* not allowed */ });
            else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function () { /* not allowed */ });
        } catch (e) { /* unsupported */ }
    }
    function syncAppIconBadge() {
        if (!navigator.setAppBadge) return;
        fetch('/api/reminders.php', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) { if (j && typeof j.badge === 'number') setAppIconBadge(j.badge); })
            .catch(function () { /* offline: keep the last number */ });
    }
    syncAppIconBadge();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') syncAppIconBadge(); });

