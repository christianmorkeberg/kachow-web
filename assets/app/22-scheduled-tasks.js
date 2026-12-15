    // Scheduled tasks card: every task with a switch (pause/resume), its schedule and next run, and what the
    // last run came to (notified / quiet / error, with the run's closing words). The developer also gets the
    // built-in system jobs below, with who starts them (cPanel or the per-minute dispatcher) and their last output.
    function renderScheduledTasks(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card sched-card';

        // A routine action (Run now, Save, Discard, mode, answer a question) from a button: the card comes back and is redrawn.
        function act(body, btn, doneMsg) {
            btn.disabled = true;
            fetch('/api/scheduled-tasks.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify(body)
            }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (res) {
                if (res && res.ok && res.card) {
                    if (doneMsg) toast(doneMsg);
                    if (panelCard === card) refreshPanelCard(res.card);
                } else {
                    btn.disabled = false;
                    toast((res && res.error) || daText('Could not do that.', 'Kunne ikke det.'));
                }
            }).catch(function () { btn.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
        }
        function actBtn(label, cls, onClick) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'sched-btn' + (cls ? ' ' + cls : '');
            b.textContent = label;
            b.addEventListener('click', function () { onClick(b); });
            return b;
        }

        function post(body, sw) {
            sw.disabled = true;
            fetch('/api/scheduled-tasks.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify(body)
            }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (res) {
                if (res && res.ok && res.card) {
                    if (panelCard === card) refreshPanelCard(res.card);
                } else {
                    sw.checked = !sw.checked; sw.disabled = false;
                    toast((res && res.error) || daText('Could not update.', 'Kunne ikke opdatere.'));
                }
            }).catch(function () {
                sw.checked = !sw.checked; sw.disabled = false;
                toast(daText('Network error.', 'Netværksfejl.'));
            });
        }

        function lastRun(t, isSystem) {
            var box = document.createElement('div');
            box.className = 'sched-last';
            if (!t.last_run) {
                box.textContent = daText('Has not run yet.', 'Har ikke kørt endnu.');
                box.classList.add('none');
                return box;
            }
            var res = document.createElement('div');
            res.className = 'sched-last-head';
            var state, cls;
            if (t.last_status === 'error') { state = daText('Error', 'Fejl'); cls = 'err'; }
            else if (isSystem) { state = t.last_status === 'skipped' ? daText('Skipped', 'Sprunget over') : daText('Ran OK', 'Kørte fint'); cls = 'ok'; }
            else if (t.notified) { state = daText('Notified you', 'Gav dig besked') + (t.last_title ? ': ' + t.last_title : ''); cls = 'notified'; }
            else if (t.steps) { state = daText('Ran quietly', 'Kørte stille'); cls = 'ok'; }
            else { state = daText('Quiet — nothing to report', 'Stille — intet at melde'); cls = 'ok'; }
            var dot = document.createElement('span');
            dot.className = 'sched-dot ' + cls;
            res.appendChild(dot);
            res.appendChild(document.createTextNode(' ' + daText('Last run ', 'Sidst kørt ') + t.last_run + ' · ' + state
                + (isSystem && t.last_ms != null ? ' · ' + (t.last_ms >= 1000 ? (t.last_ms / 1000).toFixed(1) + ' s' : t.last_ms + ' ms') : '')));
            box.appendChild(res);
            if (isSystem && t.overdue) {   // it has stopped: the warning is the news, not the last (old) result
                var late = document.createElement('div');
                late.className = 'sched-overdue';
                late.textContent = daText('⚠ Has not run for ' + t.overdue + ' — check the server cron.', '⚠ Har ikke kørt i ' + t.overdue + ' — tjek serverens cron.');
                box.appendChild(late);
            }
            var said = isSystem ? t.last_output : t.last_summary;
            if (said) {
                var det = document.createElement('details');
                det.className = 'sched-said';
                var sm = document.createElement('summary');
                sm.textContent = isSystem ? daText('Output', 'Output') : daText('What it said', 'Hvad den skrev');
                var body = document.createElement('div');
                body.className = 'sched-said-body' + (isSystem ? ' mono' : '');
                appendLinkified(body, said);
                det.appendChild(sm);
                det.appendChild(body);
                box.appendChild(det);
            }
            // What the run actually did (tools it called, whether each worked) — so a run that says "I sent a notification"
            // can be checked against the tool list. Pure information: nothing here changes how a run behaves.
            if (!isSystem && t.last_calls) {
                var did = document.createElement('details');
                did.className = 'sched-said';
                var ds = document.createElement('summary');
                ds.textContent = daText('What it did', 'Hvad den gjorde');
                var db = document.createElement('div');
                db.className = 'sched-said-body';
                var lc = t.last_calls;
                if (!lc.calls || !lc.calls.length) {
                    db.textContent = daText('It called no tools — it only answered in text.', 'Den brugte ingen værktøjer — den svarede kun i tekst.');
                } else {
                    lc.calls.forEach(function (c) {
                        var line = document.createElement('div');
                        line.textContent = (c.ok ? '✓ ' : '✗ ') + c.name + (c.ms != null ? ' · ' + c.ms + ' ms' : '') + (c.error ? ' — ' + c.error : '');
                        if (!c.ok) line.className = 'sched-call-err';
                        db.appendChild(line);
                    });
                }
                var foot = [];
                if (lc.routing) foot.push(/^LEARNED/.test(lc.routing) ? daText('learned tools: ', 'lærte værktøjer: ') + lc.routing.replace(/^LEARNED \(/, '').replace(/ tools\)$/, '') : daText('all tools', 'alle værktøjer'));
                if (lc.model) foot.push(lc.model);
                if (lc.total_ms != null) foot.push((lc.total_ms >= 1000 ? (lc.total_ms / 1000).toFixed(1) + ' s' : lc.total_ms + ' ms') + ' ' + daText('in total', 'i alt'));
                if (foot.length) {
                    var ft = document.createElement('div');
                    ft.className = 'sched-call-foot';
                    ft.textContent = foot.join(' · ');
                    db.appendChild(ft);
                }
                did.appendChild(ds);
                did.appendChild(db);
                box.appendChild(did);
            }
            return box;
        }

        function toggle(label, checked, onChange) {
            var l = document.createElement('label');
            l.className = 'sched-switch';
            l.title = checked ? daText('Active — tap to pause', 'Aktiv — tryk for at sætte på pause') : daText('Paused — tap to resume', 'På pause — tryk for at genoptage');
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = checked;
            cb.setAttribute('role', 'switch');
            cb.setAttribute('aria-label', label);
            var track = document.createElement('span');
            track.className = 'sched-track';
            l.appendChild(cb);
            l.appendChild(track);
            cb.addEventListener('change', function () { onChange(cb); });
            return { el: l, input: cb };
        }

        // The builder: one form for a new routine and for editing one (name, what it does, what starts it, conditions, ask first).
        // It sends the same fields the assistant's create_routine / update_routine take, so the same checks answer.
        function builderForm(t) {
            var editing = !!t;
            var trig = (t && t.trigger) || {};
            var cond = (t && t.conditions) || {};
            var places = card.places || [];
            var form = document.createElement('div');
            form.className = 'sched-form';
            function field(label, el) {
                var l = document.createElement('label');
                l.className = 'sched-field';
                var sp = document.createElement('span');
                sp.textContent = label;
                l.appendChild(sp);
                l.appendChild(el);
                form.appendChild(l);
                return l;
            }
            function input(type, value, ph) {
                var i = document.createElement('input');
                i.type = type;
                i.value = value == null ? '' : value;
                if (ph) i.placeholder = ph;
                return i;
            }
            function select(opts, value) {
                var sel = document.createElement('select');
                opts.forEach(function (o) {
                    var op = document.createElement('option');
                    op.value = o[0]; op.textContent = o[1];
                    if (o[0] === value) op.selected = true;
                    sel.appendChild(op);
                });
                return sel;
            }
            var name = input('text', t ? t.label : '', daText('e.g. Leaving', 'fx Forlader hjemmet'));
            field(daText('Name', 'Navn'), name);
            var instr = document.createElement('textarea');
            instr.rows = 3;
            instr.value = t ? t.instruction : '';
            instr.placeholder = daText('What to do, e.g. “Turn off all lights and set the heating to 17 °C.”', 'Hvad der skal ske, fx “Sluk alle lys og sæt varmen til 17 °C.”');
            field(daText('What it does', 'Hvad den gør'), instr);

            // What starts it. An existing routine keeps its kind (a phrase routine stays a phrase routine).
            var kinds = [['phrase', daText('I say a phrase', 'Jeg siger en sætning')], ['leave', daText('I leave a place', 'Jeg forlader et sted')],
                ['enter', daText('I arrive at a place', 'Jeg ankommer til et sted')], ['sensor', daText('A sensor reads …', 'En sensor måler …')]];
            var kind0 = !editing ? 'phrase' : t.trigger_type === 'place' ? (trig.event === 'enter' ? 'enter' : 'leave') : t.trigger_type;
            if (editing) kinds = kinds.filter(function (k) { return t.trigger_type === 'place' ? k[0] === 'leave' || k[0] === 'enter' : k[0] === t.trigger_type; });
            var kindSel = select(kinds, kind0);
            field(daText('Starts when', 'Starter når'), kindSel);

            var phr = input('text', (t && t.phrases || []).join(', '), daText('I\'m leaving, jeg smutter', 'jeg smutter, I\'m leaving'));
            var phrField = field(daText('Phrases (comma separated)', 'Sætninger (adskilt med komma)'), phr);

            var placeOpts = places.map(function (p) { return [p.name, p.name]; })
                .concat([['type:home', daText('any home place', 'ethvert hjem-sted')], ['type:work', daText('any work place', 'ethvert arbejdssted')]]);
            var placeVal = '';
            if (trig.place_ids && trig.place_ids.length) {
                var pm = places.filter(function (p) { return p.id === trig.place_ids[0]; })[0];
                placeVal = pm ? pm.name : '';
            } else if (trig.place_types && trig.place_types.length) placeVal = 'type:' + trig.place_types[0];
            var placeSel = select(placeOpts, placeVal);
            var placeField = field(daText('Place', 'Sted'), placeSel);

            var sName = input('text', trig.sensor ? String(trig.sensor).replace(/_/g, ' ') : '', daText('kitchen light', 'køkkenlys'));
            var sOp = select([['below', daText('goes below', 'går under')], ['above', daText('goes above', 'går over')], ['is', daText('becomes', 'bliver')]], trig.op || 'below');
            var sVal = input('text', trig.value == null ? '' : trig.value, daText('50 or open', '50 eller åben'));
            var sensorBox = document.createElement('div');
            sensorBox.className = 'sched-sensor';
            [sName, sOp, sVal].forEach(function (e) { sensorBox.appendChild(e); });
            var sensorField = field(daText('Sensor', 'Sensor'), sensorBox);

            function showKind() {
                var k = kindSel.value;
                placeField.hidden = k !== 'leave' && k !== 'enter';
                sensorField.hidden = k !== 'sensor';
            }
            kindSel.addEventListener('change', showKind);
            showKind();

            // Only when …
            var days = document.createElement('div');
            days.className = 'sched-days';
            var dayBtns = [];
            [[1, 'Mon', 'Man'], [2, 'Tue', 'Tir'], [3, 'Wed', 'Ons'], [4, 'Thu', 'Tor'], [5, 'Fri', 'Fre'], [6, 'Sat', 'Lør'], [7, 'Sun', 'Søn']].forEach(function (d) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'sched-day' + ((cond.weekdays || []).indexOf(d[0]) >= 0 ? ' on' : '');
                b.textContent = daText(d[1], d[2]);
                b.dataset.day = d[0];
                b.addEventListener('click', function () { b.classList.toggle('on'); });
                days.appendChild(b);
                dayBtns.push(b);
            });
            field(daText('Only on (none = every day)', 'Kun på (ingen = alle dage)'), days);
            var from = input('time', (cond.between || [])[0] || '');
            var to = input('time', (cond.between || [])[1] || '');
            var win = document.createElement('div');
            win.className = 'sched-window';
            win.appendChild(from); win.appendChild(document.createTextNode(' – ')); win.appendChild(to);
            field(daText('Only between', 'Kun mellem'), win);
            var cool = input('number', cond.cooldown_minutes || '', daText('minutes', 'minutter'));
            cool.min = '0'; cool.max = '1440';
            field(daText('Not again within (minutes)', 'Ikke igen inden for (minutter)'), cool);
            function check(label, on) {
                var l = document.createElement('label');
                l.className = 'sched-check';
                var cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = !!on;
                l.appendChild(cb);
                l.appendChild(document.createTextNode(' ' + label));
                form.appendChild(l);
                return cb;
            }
            var until = input('date', cond.until && /^\d{4}-\d{2}-\d{2}$/.test(cond.until) ? cond.until : '');
            field(daText('Only until (date, optional)', 'Kun til og med (dato, valgfri)'), until);
            var once = check(daText('One-off: finish after the first run', 'Engangs: afslut efter første kørsel'), cond.once);
            var away = check(daText('Only when I am away from home', 'Kun når jeg er væk hjemmefra'), cond.away);
            var others = check(daText('Only if nobody else is home', 'Kun hvis ingen andre er hjemme'), cond.others_away);
            var ask = check(daText('Ask me first, then run', 'Spørg mig først, og kør så'), t && t.run_mode === 'ask');

            var actions = document.createElement('div');
            actions.className = 'sched-actions';
            actions.appendChild(actBtn(daText('Save', 'Gem'), 'primary', function (b) {
                var k = kindSel.value;
                var body = {
                    action: editing ? 'edit' : 'build', name: name.value.trim(), instruction: instr.value.trim(),
                    phrases: phr.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean),
                    mode: ask.checked ? 'ask' : 'auto'
                };
                if (editing) body.id = t.id;
                // keep what the form has no field for (place conditions, a start date, an until time of day) — editing must not drop it
                var c = {};
                ['in_places', 'out_places', 'from'].forEach(function (k) { if (cond[k] && cond[k].length) c[k] = cond[k]; });
                if (until.value) c.until = until.value; else if (cond.until && !/^\d{4}-\d{2}-\d{2}$/.test(cond.until)) c.until = cond.until;
                if (once.checked) c.once = true;
                var wd = dayBtns.filter(function (x) { return x.classList.contains('on'); }).map(function (x) { return parseInt(x.dataset.day, 10); });
                if (wd.length) c.weekdays = wd;
                if (from.value && to.value) c.between = [from.value, to.value];
                if (parseInt(cool.value, 10) > 0) c.cooldown_minutes = parseInt(cool.value, 10);
                if (away.checked) c.away = true;
                if (others.checked) c.others_away = true;
                body.conditions = c;
                if (k === 'leave' || k === 'enter') {
                    body.trigger_event = k;
                    if (placeSel.value.indexOf('type:') === 0) body.trigger_place_type = placeSel.value.slice(5); else body.trigger_place = placeSel.value;
                } else if (k === 'sensor') {
                    body.trigger_sensor = sName.value.trim();
                    body.trigger_sensor_op = sOp.value;
                    body.trigger_sensor_value = sVal.value.trim();
                }
                if (!body.name || !body.instruction) { toast(daText('Give it a name and say what it does.', 'Giv den et navn og skriv hvad den gør.')); return; }
                act(body, b, editing ? daText('Saved.', 'Gemt.') : daText('Routine saved — it is live.', 'Rutine gemt — den er aktiv.'));
            }));
            actions.appendChild(actBtn(daText('Cancel', 'Annullér'), '', function () { if (panelCard === card) refreshPanelCard(card); }));
            form.appendChild(actions);
            return form;
        }

        function row(t, isSystem) {
            var el = document.createElement('div');
            el.className = 'sched-row ' + t.status + (isSystem ? ' system' : '');
            el.dataset.taskId = String(t.id);
            var head = document.createElement('div');
            head.className = 'sched-head';
            var name = document.createElement('div');
            name.className = 'sched-name';
            name.textContent = t.label;
            head.appendChild(name);
            if (t.status === 'done') {
                var done = document.createElement('span');
                done.className = 'sched-pill';
                done.textContent = daText('Done', 'Færdig');
                head.appendChild(done);
            } else if (t.status === 'draft') {
                var dr = document.createElement('span');
                dr.className = 'sched-pill draft';
                dr.textContent = daText('Draft — not saved yet', 'Kladde — ikke gemt endnu');
                head.appendChild(dr);
            } else {
                var sw = toggle(t.label, t.status === 'active', function (cb) {
                    var body = { action: cb.checked ? 'resume' : 'pause' };
                    if (isSystem) body.system_task = t.key; else body.id = t.id;
                    post(body, cb);
                });
                head.appendChild(sw.el);
            }
            if (!isSystem) {
                var del = document.createElement('button');
                del.type = 'button';
                del.className = 'sched-del';
                del.appendChild(iconEl('trash-2'));
                del.title = daText('Delete', 'Slet');
                del.setAttribute('aria-label', daText('Delete ', 'Slet ') + t.label);
                del.addEventListener('click', function () {
                    if (!window.confirm(daText('Delete “' + t.label + '”?', 'Slet “' + t.label + '”?'))) return;
                    act({ id: t.id, action: 'delete' }, del, daText('Deleted.', 'Slettet.'));
                });
                head.appendChild(del);
            }
            el.appendChild(head);

            var meta = document.createElement('div');
            meta.className = 'sched-meta';
            var bits = [t.schedule];
            if (t.status === 'active' && t.next_run) bits.push(daText('next ', 'næste ') + t.next_run);
            else if (t.status === 'paused') bits.push(daText('paused', 'på pause'));
            if (!isSystem && t.tell_always) bits.push(daText('tells you every time', 'melder hver gang'));
            if (!isSystem && t.routine && t.conditions_text) bits.push(t.conditions_text);
            if (!isSystem && t.status === 'active' && !t.once && (t.routine || t.run_mode === 'ask')) bits.push(t.run_mode === 'ask' ? daText('asks you first', 'spørger dig først') : daText('runs by itself', 'kører af sig selv'));
            if (!isSystem && t.steps) bits.push(daText('runs ' + t.steps + ' recorded step' + (t.steps === 1 ? '' : 's'), 'kører ' + t.steps + ' optaget' + (t.steps === 1 ? ' trin' : ' trin')));
            meta.textContent = bits.join(' · ');
            if (isSystem) {
                var trig = document.createElement('span');
                trig.className = 'sched-pill';
                trig.textContent = t.mode === 'dispatcher' ? daText('Dispatcher', 'Dispatcher') : 'cPanel';
                trig.title = t.mode === 'dispatcher' ? daText('Started by the per-minute scheduled-tasks cron', 'Startes af det minutlige cron-job')
                    : daText("Started by the server's own cron entry", 'Startes af serverens egen cron-linje');
                meta.appendChild(trig);
            }
            el.appendChild(meta);

            el.appendChild(lastRun(t, isSystem));

            // Everything beyond name, switch and last result sits behind one "Details" line, so the card stays short.
            var more = document.createElement('details');
            more.className = 'sched-more';
            var moreSum = document.createElement('summary');
            moreSum.textContent = daText('Details & actions', 'Detaljer og handlinger');
            more.appendChild(moreSum);
            var info = isSystem ? t.description : t.instruction;
            if (info) {
                var d = document.createElement('div');
                d.className = 'sched-desc';
                d.textContent = info;
                more.appendChild(d);
            }

            if (!isSystem && t.status === 'draft') {
                var da = document.createElement('div');
                da.className = 'sched-actions';
                da.appendChild(actBtn(daText('Save', 'Gem'), 'primary', function (b) { act({ id: t.id, action: 'save' }, b, daText('Saved — it is live.', 'Gemt — den er aktiv.')); }));
                da.appendChild(actBtn(daText('Edit', 'Rediger'), '', function () { el.replaceWith(builderForm(t)); }));
                da.appendChild(actBtn(daText('Discard', 'Kassér'), '', function (b) { act({ id: t.id, action: 'discard' }, b); }));
                el.appendChild(da);
            } else if (!isSystem && t.status === 'active') {
                var ra = document.createElement('div');
                ra.className = 'sched-actions';
                ra.appendChild(actBtn(daText('Run now', 'Kør nu'), '', function (b) { act({ id: t.id, action: 'run' }, b, daText('Started — you will get a notification when it is done.', 'Startet — du får en besked når den er færdig.')); }));
                if (!t.once) {
                    ra.appendChild(actBtn(t.run_mode === 'ask' ? daText('Run by itself', 'Kør af sig selv') : daText('Ask me first', 'Spørg mig først'), '',
                        function (b) { act({ id: t.id, action: 'mode', value: t.run_mode === 'ask' ? 'auto' : 'ask' }, b); }));
                }
                if (t.can_undo) {
                    ra.appendChild(actBtn(daText('Undo last run', 'Fortryd sidste kørsel'), '', function (b) { act({ id: t.id, action: 'undo' }, b, daText('Put back.', 'Sat tilbage.')); }));
                }
                if (t.steps) {
                    ra.appendChild(actBtn(daText('Re-learn steps', 'Lær trinnene igen'), '', function (b) { act({ id: t.id, action: 'forget' }, b, daText('Forgotten — the next run learns them again.', 'Glemt — næste kørsel lærer dem igen.')); }));
                }
                if (t.routine) {
                    ra.appendChild(actBtn(daText('Edit', 'Rediger'), '', function () { el.replaceWith(builderForm(t)); }));
                }
                more.appendChild(ra);
            }

            if (!isSystem && t.conversation_id) {
                var open = document.createElement('button');
                open.type = 'button';
                open.className = 'sched-open' + (t.unseen ? ' unseen' : '');
                setIconText(open, 'message-square', daText('Open the runs', 'Åbn kørslerne'));
                open.addEventListener('click', function () { loadConversation(t.conversation_id).catch(function () { toast(daText('That conversation is gone.', 'Samtalen findes ikke mere.')); }); });
                more.appendChild(open);
            }
            if (more.children.length > 1) el.appendChild(more);
            return el;
        }

        (card.requests || []).forEach(function (q) {
            var box = document.createElement('div');
            box.className = 'sched-ask';
            var tx = document.createElement('div');
            tx.className = 'sched-ask-text';
            tx.textContent = daText('Run “' + q.label + '”? ', 'Kør “' + q.label + '”? ') + q.trigger_text + ' · ' + q.at;
            box.appendChild(tx);
            var bt = document.createElement('div');
            bt.className = 'sched-actions';
            bt.appendChild(actBtn(daText('Run it', 'Kør den'), 'primary', function (b) { act({ action: 'answer', request_id: q.id, approve: true }, b, daText('Started.', 'Startet.')); }));
            bt.appendChild(actBtn(daText('Skip', 'Spring over'), '', function (b) { act({ action: 'answer', request_id: q.id, approve: false }, b); }));
            box.appendChild(bt);
            wrap.appendChild(box);
        });

        var newBar = document.createElement('div');
        newBar.className = 'sched-actions sched-new';
        newBar.appendChild(actBtn('+ ' + daText('New routine', 'Ny rutine'), 'primary', function () { newBar.replaceWith(builderForm(null)); }));
        wrap.appendChild(newBar);

        var items = card.items || [];
        if (!items.length) {
            var empty = document.createElement('div');
            empty.className = 'prog-empty';
            empty.textContent = daText(
                'No scheduled tasks yet. Ask me, e.g. "every weekday at 8, check my mail for invoices and tell me if there are any".',
                'Ingen planlagte opgaver endnu. Spørg mig fx: "hver hverdag kl. 8, tjek min mail for fakturaer og sig til hvis der er nogen".');
            wrap.appendChild(empty);
        }
        items.forEach(function (t) { wrap.appendChild(row(t, false)); });

        if (card.system && card.system.length) {
            var h = document.createElement('div');
            h.className = 'sched-section';
            h.textContent = daText('System jobs', 'Systemjobs');
            wrap.appendChild(h);
            card.system.forEach(function (t) { wrap.appendChild(row(t, true)); });
        }

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

