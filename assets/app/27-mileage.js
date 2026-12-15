    // ---- Mileage (kind: mileage) — kørsel, 60-day rule ----
    function renderMileage(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card mileage-card';
        drawMileage(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function mileageFetch(wrap, offset) {
        fetch('/api/mileage.php?offset=' + (offset || 0), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawMileage(wrap, j.card); })
            .catch(function () {});
    }

    function mileagePost(wrap, body) {
        fetch('/api/mileage.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawMileage(wrap, j.card); })
            .catch(function () {});
    }

    // Address → distance lookup (does NOT save; fills a field the user confirms).
    function mileageLookup(home, dest, cb) {
        fetch('/api/mileage.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'lookup_distance', home: home, dest: dest })
        })
            .then(function (r) { return r.json(); })
            .then(function (j) { cb(j || { ok: false, error: 'No response.' }); })
            .catch(function () { cb({ ok: false, error: daText('Network error.', 'Netværksfejl.') }); });
    }

    function drawMileage(wrap, card) {
        wrap.innerHTML = '';
        var cur = card.currency || 'DKK';
        var biz = card.business || {}, com = card.commuter || {};

        // Header + year nav.
        var head = document.createElement('div');
        head.className = 'books-head';
        var title = document.createElement('div'); title.className = 'books-title';
        title.textContent = daText('Mileage', 'Kørsel');
        head.appendChild(title);
        var nav = document.createElement('div'); nav.className = 'books-nav';
        var prev = document.createElement('button');
        prev.type = 'button'; prev.className = 'books-navbtn'; chevBtn(prev, -1);
        prev.setAttribute('aria-label', daText('Previous year', 'Forrige år'));
        prev.addEventListener('click', function () { mileageFetch(wrap, (card.offset || 0) - 1); });
        var lbl = document.createElement('span'); lbl.className = 'books-navlabel'; lbl.textContent = card.period_label || '';
        var next = document.createElement('button');
        next.type = 'button'; next.className = 'books-navbtn'; chevBtn(next, 1);
        next.disabled = !card.can_next;
        next.setAttribute('aria-label', daText('Next year', 'Næste år'));
        next.addEventListener('click', function () { if (card.can_next) mileageFetch(wrap, (card.offset || 0) + 1); });
        nav.appendChild(prev); nav.appendChild(lbl); nav.appendChild(next);
        head.appendChild(nav);
        wrap.appendChild(head);

        // Two deduction figures.
        var heroes = document.createElement('div');
        heroes.className = 'cash-heroes';
        function hero(label, value, cls, sub) {
            var h = document.createElement('div'); h.className = 'cash-hero ' + cls;
            var l = document.createElement('div'); l.className = 'cash-hero-label'; l.textContent = label;
            var v = document.createElement('div'); v.className = 'cash-hero-val'; v.textContent = fmtMoney(value, cur);
            h.appendChild(l); h.appendChild(v);
            if (sub) { var s = document.createElement('div'); s.className = 'cash-hero-sub'; s.textContent = sub; h.appendChild(s); }
            return h;
        }
        heroes.appendChild(hero(daText('Business deduction', 'Erhvervsfradrag'), biz.amount, 'is-expected',
            (biz.days || 0) + ' ' + daText('days · in your P&L', 'dage · i din resultatopgørelse')));
        heroes.appendChild(hero(daText('Commuter estimate', 'Pendlerfradrag (est.)'), com.amount, 'is-free',
            (com.days || 0) + ' ' + daText('days · personal tax return', 'dage · personlig selvangivelse')));
        wrap.appendChild(heroes);

        // Suggested drives (phase 5) — detected from location, awaiting confirmation.
        var suggestions = card.suggestions || [];
        if (suggestions.length) {
            var sSec = document.createElement('div'); sSec.className = 'mileage-suggest';
            var sHead = document.createElement('div'); sHead.className = 'mileage-suggest-head';
            sHead.textContent = '🚗 ' + daText('Suggested drives', 'Foreslåede ture');
            sSec.appendChild(sHead);
            suggestions.forEach(function (s) { sSec.appendChild(buildSuggestRow(wrap, s, cur, card)); });
            wrap.appendChild(sSec);
        }

        // Destinations — grouped by tax type (business vs commute), compact cards.
        var dests = card.destinations || [];
        var destSec = document.createElement('div');
        destSec.className = 'mileage-dests';

        var destHead = document.createElement('div');
        destHead.className = 'mileage-dests-head';
        var dhTitle = document.createElement('span');
        dhTitle.className = 'mileage-dests-title';
        dhTitle.textContent = daText('Destinations', 'Destinationer');
        var addDestBtn = document.createElement('button');
        addDestBtn.type = 'button'; addDestBtn.className = 'mileage-link';
        addDestBtn.textContent = '+ ' + daText('Add', 'Tilføj');
        destHead.appendChild(dhTitle); destHead.appendChild(addDestBtn);
        destSec.appendChild(destHead);

        [
            { type: 'business', label: daText('Business · in your P&L', 'Erhverv · i dit resultat'),
              items: dests.filter(function (d) { return d.type !== 'commute'; }) },
            { type: 'commute',  label: daText('Commute · personal return', 'Pendling · personlig selvangivelse'),
              items: dests.filter(function (d) { return d.type === 'commute'; }) }
        ].forEach(function (g) {
            if (!g.items.length) return;
            var gl = document.createElement('div');
            gl.className = 'mileage-group-label mileage-group-' + g.type;
            gl.textContent = g.label;
            destSec.appendChild(gl);
            g.items.forEach(function (d) { destSec.appendChild(buildDestRow(wrap, d, cur)); });
        });
        if (!dests.length) {
            var noDest = document.createElement('div');
            noDest.className = 'mileage-dist';
            noDest.textContent = daText('No destinations yet — add one (a customer or a workplace) to start logging.',
                                        'Ingen destinationer endnu — tilføj en (en kunde eller en arbejdsplads) for at logge.');
            destSec.appendChild(noDest);
        }

        var addEditor = buildDestEditor(wrap, null);
        addEditor.style.display = 'none';
        destSec.appendChild(addEditor);
        addDestBtn.addEventListener('click', function () {
            addEditor.style.display = addEditor.style.display === 'none' ? 'block' : 'none';
        });
        wrap.appendChild(destSec);

        // Log a driving day (destination + date + optional km override).
        var form = document.createElement('div');
        form.className = 'books-addform mileage-logform';
        form.style.display = 'none';
        var dSel = document.createElement('select'); dSel.className = 'books-addinput mileage-destsel';
        [
            { label: daText('Business', 'Erhverv'), items: dests.filter(function (d) { return d.type !== 'commute'; }) },
            { label: daText('Commute', 'Pendling'), items: dests.filter(function (d) { return d.type === 'commute'; }) }
        ].forEach(function (g) {
            if (!g.items.length) return;
            var og = document.createElement('optgroup'); og.label = g.label;
            g.items.forEach(function (d) {
                var opt = document.createElement('option'); opt.value = d.id; opt.textContent = d.name;
                og.appendChild(opt);
            });
            dSel.appendChild(og);
        });
        var dDate = document.createElement('input'); dDate.type = 'date'; dDate.className = 'books-addinput';
        dDate.value = new Date().toISOString().slice(0, 10);
        var dKm = document.createElement('input'); dKm.type = 'number'; dKm.step = '0.1'; dKm.min = '0';
        dKm.className = 'books-addinput'; dKm.placeholder = daText('km (optional)', 'km (valgfri)');
        var dSave = document.createElement('button'); dSave.type = 'button'; dSave.className = 'books-addsave';
        dSave.textContent = daText('Log', 'Registrér');
        dSave.addEventListener('click', function () {
            var body = { action: 'log', date: dDate.value };
            if (dSel.value) body.destination_id = parseInt(dSel.value, 10);
            if (dKm.value) body.km = parseFloat(dKm.value);
            mileagePost(wrap, body);
        });
        form.appendChild(dSel); form.appendChild(dDate); form.appendChild(dKm); form.appendChild(dSave);

        var addBtn = document.createElement('button');
        addBtn.type = 'button'; addBtn.className = 'books-add mileage-add';
        setIconText(addBtn, 'car', daText('Log a driving day', 'Registrér en køredag'));
        addBtn.addEventListener('click', function () {
            if (!dests.length) { addEditor.style.display = 'block'; return; }
            form.style.display = form.style.display === 'none' ? 'flex' : 'none';
        });
        wrap.appendChild(addBtn);
        wrap.appendChild(form);

        // Logged days this year.
        var trips = card.trips || [];
        if (trips.length) {
            var list = document.createElement('ul'); list.className = 'books-list';
            trips.forEach(function (t) {
                var li = document.createElement('li'); li.className = 'books-row';
                var left = document.createElement('div'); left.className = 'books-row-main';
                var badge = document.createElement('span');
                badge.className = 'mileage-badge mileage-badge-' + t.bucket;
                badge.textContent = t.bucket === 'business' ? daText('business', 'erhverv') : daText('commute', 'pendling');
                rowDateName(left, t.date, (t.destination ? t.destination + ' · ' : '') + (t.km || 0) + ' km' + (t.note ? ' · ' + t.note : ''));
                left.appendChild(badge);
                var amt = document.createElement('span'); amt.className = 'books-amt'; amt.textContent = fmtMoney(t.amount, cur);
                var del = deleteButton(daText('Delete day', 'Slet dag'));
                del.className += ' books-row-del';
                del.addEventListener('click', function () {
                    if (!window.confirm(daText('Delete this driving day?', 'Slet denne køredag?'))) return;
                    del.disabled = true;
                    mileagePost(wrap, { action: 'delete', id: t.id });
                });
                li.appendChild(left); li.appendChild(amt); li.appendChild(del);
                list.appendChild(li);
            });
            wrap.appendChild(list);
        }

        var foot = document.createElement('div');
        foot.className = 'moms-foot';
        foot.textContent = daText(
            'Business destinations: first 60 days each = business driving (statens takst, in your P&L); day 61+ = commuting. Commute destinations (a fixed workplace) are befordringsfradrag from day 1 — on your personal return, never in the P&L. An estimate — check the year’s rates.',
            'Erhvervsdestinationer: første 60 dage hver = erhvervskørsel (statens takst, i dit resultat); dag 61+ = pendling. Pendlerdestinationer (en fast arbejdsplads) er befordringsfradrag fra dag 1 — på din personlige selvangivelse, aldrig i resultatet. Et estimat — tjek årets satser.');
        wrap.appendChild(foot);
    }

    // One suggested drive awaiting confirmation. Confirm → log_trip; Dismiss → never re-suggest.
    // If the place isn't linked to a destination yet, the same Log it makes / links the destination (pick what it counts as).
    function buildSuggestRow(wrap, s, cur, card) {
        var row = document.createElement('div'); row.className = 'mileage-sug';

        var main = document.createElement('div'); main.className = 'mileage-sug-main';
        var route = document.createElement('div'); route.className = 'mileage-sug-route'; route.textContent = s.route;
        var meta = document.createElement('div'); meta.className = 'mileage-sug-meta';
        var kmTxt = (s.km != null ? s.km + ' km' : daText('km unknown', 'km ukendt'));
        var gps = (s.gps_km ? '  · GPS ' + s.gps_km + ' km' : '');
        meta.textContent = (s.label || s.date) + ' · ' + kmTxt + gps;
        main.appendChild(route); main.appendChild(meta);
        row.appendChild(main);

        var actions = document.createElement('div'); actions.className = 'mileage-sug-actions';
        if (s.needs_link) {
            // ONE step: say what it counts as, then Log it — a new destination is made from the place (or the place is linked to an existing one)
            // in the same go. (Linking used to be a separate button before "Log it" could appear.)
            var sel = document.createElement('select'); sel.className = 'books-addinput mileage-sug-sel';
            var guess = (s.type === 'business') ? 'business' : 'commute';
            [['new:business', daText('Business', 'Erhverv')], ['new:commute', daText('Commute', 'Pendling')]].forEach(function (o) {
                var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (o[0] === 'new:' + guess) op.selected = true; sel.appendChild(op);
            });
            (card.destinations || []).forEach(function (d) {
                var o = document.createElement('option'); o.value = 'dest:' + d.id;
                o.textContent = daText('Same as ', 'Samme som ') + d.name + (d.type === 'commute' ? ' · ' + daText('commute', 'pendling') : '');
                sel.appendChild(o);
            });
            var logIt = document.createElement('button'); logIt.type = 'button'; logIt.className = 'books-addsave';
            logIt.textContent = daText('Log it', 'Registrér');
            logIt.addEventListener('click', function () {
                var body = { action: 'confirm_suggestion', date: s.date, place_id: s.place_id };
                if (s.km != null) body.km = s.km;
                if (sel.value.indexOf('dest:') === 0) { body.destination_id = parseInt(sel.value.slice(5), 10); body.link = true; }
                else body.as_type = sel.value.slice(4);
                mileagePost(wrap, body);
            });
            actions.appendChild(sel); actions.appendChild(logIt);
        } else {
            var conf = document.createElement('button'); conf.type = 'button'; conf.className = 'books-addsave';
            conf.textContent = daText('Log it', 'Registrér');
            conf.addEventListener('click', function () {
                var body = { action: 'confirm_suggestion', date: s.date, destination_id: s.destination_id };
                if (s.km != null) body.km = s.km;
                mileagePost(wrap, body);
            });
            actions.appendChild(conf);
        }
        var dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.className = 'mileage-link mileage-sug-dismiss';
        dismiss.textContent = daText('Dismiss', 'Afvis');
        dismiss.addEventListener('click', function () {
            mileagePost(wrap, { action: 'dismiss_suggestion', date: s.date, place_id: s.place_id });
        });
        actions.appendChild(dismiss);
        row.appendChild(actions);

        return row;
    }

    // One COMPACT destination card: name + distance chip + edit; a slim 60-day bar for
    // business destinations; tiny this-year figures; a toggleable editor. A coloured left
    // border marks business vs commute.
    function buildDestRow(wrap, d, cur) {
        var isCommute = d.type === 'commute';
        var row = document.createElement('div');
        row.className = 'mileage-dest mileage-dest-' + (isCommute ? 'commute' : 'business');

        var top = document.createElement('div'); top.className = 'mileage-dest-top';
        var nameEl = document.createElement('span'); nameEl.className = 'mileage-dest-name';
        nameEl.textContent = d.name;
        var dist = document.createElement('span'); dist.className = 'mileage-dest-dist';
        dist.textContent = (d.round_trip > 0) ? d.round_trip + ' km' : daText('set km', 'sæt km');
        var editLink = document.createElement('button');
        editLink.type = 'button'; editLink.className = 'mileage-link mileage-dest-edit';
        editLink.innerHTML = icon('pencil');
        editLink.title = daText('Edit destination', 'Ret destination');
        editLink.setAttribute('aria-label', editLink.title);
        top.appendChild(nameEl); top.appendChild(dist); top.appendChild(editLink);
        row.appendChild(top);

        if (!isCommute && d.counter) {
            var used = d.counter.business_used || 0, limit = d.counter.limit || 60, rem = d.counter.remaining || 0;
            var mini = document.createElement('div');
            mini.className = 'mileage-mini' + (d.counter.commuting_now ? ' is-over' : '');
            var track = document.createElement('div'); track.className = 'mileage-mini-bar';
            var fill = document.createElement('div'); fill.className = 'mileage-mini-fill';
            fill.style.width = Math.min(100, Math.round((used / limit) * 100)) + '%';
            track.appendChild(fill);
            var mlabel = document.createElement('span'); mlabel.className = 'mileage-mini-label';
            mlabel.textContent = d.counter.commuting_now
                ? daText('60/60 · commuting', '60/60 · pendling')
                : used + '/' + limit + ' · ' + rem + ' ' + daText('left', 'tilbage');
            mini.appendChild(track); mini.appendChild(mlabel);
            row.appendChild(mini);
        }

        var figs = [];
        if (d.business && d.business.days) figs.push(d.business.days + daText('d business · ', 'd erhverv · ') + fmtMoney(d.business.amount, cur));
        if (d.commuter && d.commuter.days) figs.push(d.commuter.days + daText('d commute · ', 'd pendling · ') + fmtMoney(d.commuter.amount, cur));
        if (figs.length) {
            var figEl = document.createElement('div'); figEl.className = 'mileage-dest-figs';
            figEl.textContent = figs.join('   ');
            row.appendChild(figEl);
        }

        var editor = buildDestEditor(wrap, d);
        editor.style.display = 'none';
        row.appendChild(editor);
        editLink.addEventListener('click', function () {
            editor.style.display = editor.style.display === 'none' ? 'block' : 'none';
        });

        return row;
    }

    // The add/edit destination editor (d = null → add-new). Includes an address→distance
    // lookup that only fills the km field; the user still confirms with Save.
    function buildDestEditor(wrap, d) {
        var isNew = !d;
        var box = document.createElement('div'); box.className = 'mileage-dest-editor';

        var nameIn = document.createElement('input'); nameIn.type = 'text'; nameIn.className = 'books-addinput';
        nameIn.placeholder = daText('Name (e.g. Customer, Office)', 'Navn (fx Kunde, Kontor)');
        nameIn.value = isNew ? '' : (d.name || '');

        var typeSel = document.createElement('select'); typeSel.className = 'books-addinput';
        [['business', daText('Business (P&L)', 'Erhverv (resultat)')], ['commute', daText('Commute (personal)', 'Pendling (personlig)')]].forEach(function (o) {
            var opt = document.createElement('option'); opt.value = o[0]; opt.textContent = o[1];
            if (!isNew && d.type === o[0]) opt.selected = true;
            typeSel.appendChild(opt);
        });

        var kmIn = document.createElement('input'); kmIn.type = 'number'; kmIn.step = '0.1'; kmIn.min = '0';
        kmIn.className = 'books-addinput'; kmIn.placeholder = daText('Round-trip km', 'Tur/retur km');
        kmIn.value = isNew ? '' : (d.round_trip || '');

        var homeIn = document.createElement('input'); homeIn.type = 'text'; homeIn.className = 'books-addinput';
        homeIn.placeholder = daText('Home address (for lookup)', 'Hjemmeadresse (til opslag)');
        homeIn.value = isNew ? '' : (d.home_address || '');
        var destIn = document.createElement('input'); destIn.type = 'text'; destIn.className = 'books-addinput';
        destIn.placeholder = daText('Destination address (for lookup)', 'Destinationsadresse (til opslag)');
        destIn.value = isNew ? '' : (d.dest_address || '');

        var lookupBtn = document.createElement('button'); lookupBtn.type = 'button'; lookupBtn.className = 'mileage-link';
        setIconText(lookupBtn, 'map-pin', daText('Look up distance', 'Slå afstand op'));
        var lookupMsg = document.createElement('div'); lookupMsg.className = 'mileage-lookup-msg';
        lookupBtn.addEventListener('click', function () {
            if (!homeIn.value.trim() || !destIn.value.trim()) {
                lookupMsg.textContent = daText('Enter both addresses first.', 'Indtast begge adresser først.');
                return;
            }
            lookupBtn.disabled = true;
            lookupMsg.textContent = daText('Looking up…', 'Slår op…');
            mileageLookup(homeIn.value.trim(), destIn.value.trim(), function (res) {
                lookupBtn.disabled = false;
                if (res && res.ok && res.lookup) {
                    kmIn.value = res.lookup.round_trip_km;
                    lookupMsg.textContent = daText('Round trip ≈ ', 'Tur/retur ≈ ') + res.lookup.round_trip_km + ' km ('
                        + res.lookup.one_way_km + daText(' km each way)', ' km hver vej)');
                } else {
                    lookupMsg.textContent = (res && res.error) || daText('Lookup failed.', 'Opslag mislykkedes.');
                }
            });
        });

        var save = document.createElement('button'); save.type = 'button'; save.className = 'books-addsave';
        save.textContent = daText('Save', 'Gem');
        save.addEventListener('click', function () {
            if (!nameIn.value.trim()) { nameIn.focus(); return; }
            var body = {
                action: isNew ? 'add_destination' : 'update_destination',
                name: nameIn.value.trim(),
                type: typeSel.value,
                km: parseFloat(kmIn.value) || 0,
                home_address: homeIn.value.trim(),
                dest_address: destIn.value.trim()
            };
            if (!isNew) body.id = d.id;
            mileagePost(wrap, body);
        });

        var row1 = document.createElement('div'); row1.className = 'mileage-editrow';
        row1.appendChild(nameIn); row1.appendChild(typeSel); row1.appendChild(kmIn);
        var row2 = document.createElement('div'); row2.className = 'mileage-editrow';
        row2.appendChild(homeIn); row2.appendChild(destIn);
        var row3 = document.createElement('div'); row3.className = 'mileage-editrow';
        row3.appendChild(lookupBtn);
        if (!isNew) {
            var arch = document.createElement('button'); arch.type = 'button'; arch.className = 'mileage-link mileage-archive';
            arch.textContent = daText('archive', 'arkivér');
            arch.addEventListener('click', function () {
                if (!window.confirm(daText('Archive this destination? Its logged days stay.', 'Arkivér denne destination? Loggede dage bevares.'))) return;
                mileagePost(wrap, { action: 'archive_destination', id: d.id });
            });
            row3.appendChild(arch);
        }
        row3.appendChild(save);

        box.appendChild(row1); box.appendChild(row2); box.appendChild(lookupMsg); box.appendChild(row3);
        return box;
    }

    function uploadReceipt(file) {
        clearEmptyHint();
        var bubble = addMessage('', 'user');
        var media = document.createElement('span');
        media.className = 'receipt-media';
        bubble.appendChild(media);
        showReceiptPreview(media, URL.createObjectURL(file)); // falls back to a tile if undecodable (e.g. HEIC)

        var typing = addMessage('Reading the receipt…', 'assistant');
        typing.classList.add('typing');
        var av = typing.querySelector('.avatar');
        if (av) av.src = AVATAR_FLYING;

        var fd = new FormData();
        fd.append('photo', file);
        fetch('/api/receipt-upload.php', { method: 'POST', credentials: 'same-origin', body: fd })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (res) {
                typing.remove();
                if (!res.ok || !res.j || res.j.error) {
                    addMessage((res.j && res.j.error) || 'Could not read that receipt.', 'error');
                    return;
                }
                // Swap the preview for the server's converted JPEG (always displayable).
                if (res.j.card && res.j.card.image_url) showReceiptPreview(media, res.j.card.image_url);
                addMessage("Here's what I read — check and confirm:", 'assistant');
                if (res.j.card) renderReceipt(res.j.card);
            })
            .catch(function () { typing.remove(); addMessage('Network error uploading the receipt.', 'error'); });
    }

