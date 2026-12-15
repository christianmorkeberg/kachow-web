    // ---- Train: one programme day, done by one person or two on one phone. A tick saves that set to that person's own log at once. The weight is the plan's percentage of the
    // person's training max; tap it to change % or kg (either one moves the other) for the remaining sets or just this one. Changing it never changes the plan. ----
    var trainKeep = null;
    function trainRound(kg) { return Math.round(kg / 2.5) * 2.5; }
    function trainNum(v) { return v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v); }
    function trainFmt(v) { return v === null || v === undefined ? '—' : String(Math.round(v * 100) / 100); }
    function trainPct(v) { return v === null || v === undefined ? '' : (Math.round(v * 10) / 10) + '%'; }

    function renderTrain(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card train-card';
        // Coming back from the timer: the day's own adjustments (changed weights, hidden person, typed notes) are still there.
        var st = trainKeep && trainKeep.card && trainKeep.card.date === card.date ? trainKeep : { off: {}, ov: {}, pend: {}, edit: null };
        trainKeep = null;
        buildTrain(wrap, card, st);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function trainLoad(wrap, st, date) {
        wrap.classList.add('loading');
        return fetch('/api/train.php?date=' + encodeURIComponent(date || ''), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                wrap.classList.remove('loading');
                if (j && j.card) {
                    if (date && st.card && st.card.date !== j.card.date) { st.ov = {}; st.pend = {}; st.edit = null; }
                    buildTrain(wrap, j.card, st);
                } else {
                    toast((j && j.error) || daText('Could not load.', 'Kunne ikke hente.'));
                }
            })
            .catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
    }

    function trainPost(wrap, st, body) {
        wrap.classList.add('loading');
        body.date = st.card.date;
        return fetch('/api/train.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
            .then(function (r) { return r.json().catch(function () { return {}; }); })
            .then(function (j) {
                wrap.classList.remove('loading');
                if (j && j.ok && j.card) { buildTrain(wrap, j.card, st); return j; }
                toast((j && j.error) || daText('That did not work.', 'Det virkede ikke.'));
                buildTrain(wrap, st.card, st);
                return null;
            })
            .catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); buildTrain(wrap, st.card, st); return null; });
    }

    function buildTrain(wrap, card, st) {
        st.card = card;
        if (panelCard && panelCard.kind === 'train') {
            panelCard = card;
            if (cardPanelSub) cardPanelSub.textContent = cardSubFor(card);
        }
        railRecents.forEach(function (r) { if (r.kind === 'train') r.card = card; });
        var scroll = cardPanelBody ? cardPanelBody.scrollTop : 0;
        wrap.innerHTML = '';

        // ---- title + day navigation ----
        var head = setEl('div', 'tr-head');
        var prev = setEl('button', 'tr-nav'); prev.type = 'button'; prev.innerHTML = icon('chevron-left'); prev.setAttribute('aria-label', daText('Previous day', 'Forrige dag'));
        var next = setEl('button', 'tr-nav'); next.type = 'button'; next.innerHTML = icon('chevron-right'); next.setAttribute('aria-label', daText('Next day', 'Næste dag'));
        prev.addEventListener('click', function () { trainLoad(wrap, st, card.prev); });
        next.addEventListener('click', function () { trainLoad(wrap, st, card.next); });
        var dd = new Date(card.date + 'T12:00:00');
        var dlabel = dd.toLocaleDateString(daText('en-GB', 'da-DK'), { weekday: 'short', day: 'numeric', month: 'short' });
        var title = setEl('div', 'tr-title');
        title.appendChild(setEl('b', null, card.empty ? daText('Train', 'Træning') : (card.title || card.program.name)));
        title.appendChild(setEl('span', 'tr-sub', dlabel + (card.empty ? '' : ' · ' + daText('wk ', 'uge ') + card.program.week)));
        head.appendChild(prev); head.appendChild(title); head.appendChild(next);
        wrap.appendChild(head);
        if (card.date !== card.today) {
            var tb = setEl('button', 'tr-today', daText('Today', 'I dag')); tb.type = 'button';
            tb.addEventListener('click', function () { trainLoad(wrap, st, card.today); });
            wrap.appendChild(tb);
        }
        if (card.empty) {
            wrap.appendChild(setEl('div', 'plan-empty', daText('Nothing planned.', 'Intet planlagt.')));
            return;
        }

        var people = card.people || [];
        var shown = people.filter(function (p) { return !st.off[p.id]; });
        if (!shown.length) { shown = people.slice(0, 1); delete st.off[shown[0].id]; }
        function lane(p) { var i = people.indexOf(p); return i === 0 ? 'tr-p0' : 'tr-p1'; }

        if (people.length > 1) {
            var seg = setEl('div', 'prog-seg tr-people');
            people.forEach(function (p) {
                var on = !st.off[p.id];
                var b = setEl('button', 'prog-seg-btn ' + lane(p) + (on ? ' on' : '')); b.type = 'button';
                if (on) b.innerHTML = icon('check');
                b.appendChild(document.createTextNode(p.first));
                b.addEventListener('click', function () {
                    if (on && shown.length === 1) return;
                    st.off[p.id] = on; st.edit = null; buildTrain(wrap, card, st);
                });
                seg.appendChild(b);
            });
            wrap.appendChild(seg);
        }

        // ---- effective values of a set: what the server has, with the day's own adjustments on top (not saved until ticked) ----
        function cellOf(ln, c) {
            var o = st.ov[ln.person_id + '|' + ln.exercise + '|' + c.n];
            var out = { weight: c.weight, reps: c.reps, percent: c.percent, ghost: c.ghost };
            if (!c.done && o) {
                if (o.weight !== undefined) { out.weight = o.weight; out.ghost = false; out.percent = ln.max ? Math.round(o.weight / ln.max * 1000) / 10 : c.target_pct; }
                if (o.reps !== undefined) out.reps = o.reps;
            }
            return out;
        }

        var gridCols = '28px ' + shown.map(function () { return '1fr'; }).join(' ');
        card.exercises.forEach(function (ex, exIdx) {
            var blk = setEl('div', 'tr-ex');
            var eh = setEl('div', 'tr-exh');
            eh.appendChild(setEl('span', 'tr-exn', ex.name));
            eh.appendChild(setEl('span', 'tr-plan', ex.label));
            blk.appendChild(eh);
            var lanes = ex.lanes.filter(function (l) { return shown.some(function (p) { return p.id === l.person_id; }); });
            var grid = setEl('div', 'tr-grid');
            grid.style.gridTemplateColumns = gridCols;
            grid.appendChild(setEl('span'));
            lanes.forEach(function (l) {
                var p = people.filter(function (x) { return x.id === l.person_id; })[0];
                grid.appendChild(setEl('span', 'tr-lh ' + lane(p), p.first));
            });
            var nSets = lanes[0] ? lanes[0].sets.length : 0;
            for (var i = 0; i < nSets; i++) {
                // The set number ticks the whole row: every shown person who can log, done together (all done already: it unticks them).
                var rowBtn = setEl('button', 'tr-n'); rowBtn.type = 'button';
                var rowDone = lanes.length > 1 && lanes.every(function (l) { return l.sets[i].done; });
                rowBtn.classList.toggle('done', rowDone);
                if (rowDone) rowBtn.innerHTML = icon('check'); else rowBtn.textContent = String(i + 1);
                (function (idx, btnEl) {
                    var able = lanes.filter(function (l) { var p = people.filter(function (x) { return x.id === l.person_id; })[0]; return p && p.can_log; });
                    if (able.length < 2) { btnEl.disabled = true; return; }
                    btnEl.setAttribute('aria-label', daText('Tick both', 'Afkryds begge')); btnEl.title = daText('Tick both', 'Afkryds begge'); btnEl.classList.add('all');
                    btnEl.addEventListener('click', function () {
                        var allDone = able.every(function (l) { return l.sets[idx].done; });
                        var jobs = [];
                        able.forEach(function (l) {
                            var c2 = l.sets[idx];
                            if (allDone) { delete st.ov[l.person_id + '|' + l.exercise + '|' + c2.n]; jobs.push({ action: 'untick', person_id: l.person_id, workout_id: c2.workout_id }); return; }
                            if (c2.done) return;
                            var e2 = cellOf(l, c2);
                            if (e2.weight === null && l.sets.some(function (x) { return x.target_pct !== null; })) return;   // a percentage with no max: that one needs its weight set first
                            jobs.push({ action: 'tick', person_id: l.person_id, exercise: ex.name, set_no: c2.n, weight: e2.weight, reps: e2.reps, planned_percent: c2.target_pct, planned_weight: c2.planned_weight, note: st.pend[l.person_id + '|' + ex.name] || undefined });
                        });
                        if (!jobs.length) return;
                        wrap.classList.add('loading');
                        jobs.reduce(function (pr, body) { return pr.then(function () { return trainPost(wrap, st, body); }); }, Promise.resolve());
                    });
                })(i, rowBtn);
                grid.appendChild(rowBtn);
                lanes.forEach(function (l) {
                    var p = people.filter(function (x) { return x.id === l.person_id; })[0];
                    var c = l.sets[i];
                    var e = cellOf(l, c);
                    var editing = st.edit && st.edit.person === l.person_id && st.edit.ex === exIdx && st.edit.n === c.n;
                    var cell = setEl('div', 'tr-cell ' + lane(p) + (c.done ? ' done' : '') + (editing ? ' edit' : '') + (p.can_log ? '' : ' locked'));
                    var cb = setEl('button', 'tr-cb'); cb.type = 'button'; cb.innerHTML = c.done ? icon('check') : '';
                    cb.setAttribute('aria-label', daText('Done', 'Færdig'));
                    cb.disabled = !p.can_log;
                    cb.addEventListener('click', function () {
                        if (c.done) { delete st.ov[l.person_id + '|' + l.exercise + '|' + c.n]; trainPost(wrap, st, { action: 'untick', person_id: l.person_id, workout_id: c.workout_id }); return; }
                        if (e.weight === null && l.sets.some(function (x) { return x.target_pct !== null; })) { st.edit = { person: l.person_id, ex: exIdx, n: c.n }; buildTrain(wrap, card, st); return; }   // a percentage with no max to take it of: set the weight first
                        cell.classList.add('done'); cb.innerHTML = icon('check');
                        var key = l.person_id + '|' + ex.name;
                        trainPost(wrap, st, {
                            action: 'tick', person_id: l.person_id, exercise: ex.name, set_no: c.n, weight: e.weight, reps: e.reps, planned_percent: c.target_pct, planned_weight: c.planned_weight,
                            note: st.pend[key] || undefined
                        });
                    });
                    var val = setEl('button', 'tr-val' + (e.ghost || e.weight === null ? ' ghost' : '')); val.type = 'button';
                    val.appendChild(setEl('b', null, trainFmt(e.weight)));
                    val.appendChild(setEl('span', 'tr-pct', e.percent !== null && e.percent !== undefined ? trainPct(e.percent) : (e.weight !== null ? 'kg' : '')));
                    val.disabled = !p.can_log;
                    val.addEventListener('click', function () { st.edit = editing ? null : { person: l.person_id, ex: exIdx, n: c.n }; buildTrain(wrap, card, st); });
                    cell.appendChild(cb); cell.appendChild(val);
                    grid.appendChild(cell);
                });
            }
            blk.appendChild(grid);

            // under the sets: today's note, else what each person did LAST TIME (weight × reps, and the note they left then)
            var infos = [];
            lanes.forEach(function (l) {
                var p = people.filter(function (x) { return x.id === l.person_id; })[0];
                var today = st.pend[l.person_id + '|' + ex.name] || l.comment || '';
                var bits = [];
                if (today) bits.push(today);
                else if (l.last) {
                    var lw = l.last.weight !== null && l.last.weight !== undefined ? trainFmt(l.last.weight) + ' kg' : '';
                    var lr = l.last.reps ? '× ' + l.last.reps : '';
                    var ld = l.last.date ? new Date(l.last.date + 'T12:00:00').toLocaleDateString(daText('en-GB', 'da-DK'), { day: 'numeric', month: 'short' }) : '';
                    bits.push((daText('last ', 'sidst ')) + [lw, lr].filter(Boolean).join(' ') + (ld ? ' (' + ld + ')' : ''));
                    if (l.last.note) bits.push('“' + l.last.note + '”');
                }
                if (bits.length) infos.push({ who: people.length > 1 ? p.first : '', text: bits.join(' · '), lane: lane(p) });
            });
            infos.forEach(function (n) {
                var cm = setEl('div', 'tr-cm ' + n.lane);
                cm.innerHTML = icon('history');
                var sp = setEl('span');
                if (n.who) sp.appendChild(setEl('b', 'tr-cm-who', n.who + ' '));
                sp.appendChild(document.createTextNode(n.text));
                cm.appendChild(sp);
                blk.appendChild(cm);
            });

            if (st.edit && st.edit.ex === exIdx && lanes.some(function (l) { return l.person_id === st.edit.person; })) {
                blk.appendChild(trainEditor(wrap, card, st, ex, lanes.filter(function (l) { return l.person_id === st.edit.person; })[0], people, cellOf));
            }
            wrap.appendChild(blk);
        });

        // ---- footer: progress, the timer, Start ----
        var foot = setEl('div', 'tr-foot');
        if (card.started) {
            foot.appendChild(setEl('span', 'tr-count', card.progress.done + '/' + card.progress.total));
            var bar = setEl('span', 'tr-bar'); var fill = setEl('i'); fill.style.width = (card.progress.total ? Math.round(card.progress.done / card.progress.total * 100) : 0) + '%'; bar.appendChild(fill); foot.appendChild(bar);
        } else {
            var go = setEl('button', 'sched-btn primary tr-start', daText('Start training', 'Start træning')); go.type = 'button';
            go.addEventListener('click', function () { trainPost(wrap, st, { action: 'start' }); });
            foot.appendChild(go);
            foot.appendChild(setEl('span', 'tr-bar'));
        }
        var tm = setEl('button', 'sched-btn tr-timer'); tm.type = 'button'; tm.innerHTML = icon('timer'); tm.title = 'EMOM'; tm.setAttribute('aria-label', 'EMOM');
        tm.addEventListener('click', function () { trainKeep = st; openLoadedCard('workout_timer', Promise.resolve({ kind: 'workout_timer', back: 'train' })); });   // the timer, with a way back
        foot.appendChild(tm);
        wrap.appendChild(foot);

        if (cardPanelBody) cardPanelBody.scrollTop = scroll;
        // The panel's own ↻ asks the card to read itself again (the day's adjustments stay).
        if (!wrap._trainBound) {
            wrap._trainBound = true;
            var onRefresh = function () {
                if (!wrap.isConnected) { document.removeEventListener('kachow-train-refresh', onRefresh); return; }
                trainLoad(wrap, st, st.card.date);
            };
            document.addEventListener('kachow-train-refresh', onRefresh);
        }
    }

    // The editor under an exercise: % and kg are one control — typing either moves the other; "remaining sets" carries the same step to the sets not yet done, "this set" only this one.
    function trainEditor(wrap, card, st, ex, ln, people, cellOf) {
        var p = people.filter(function (x) { return x.id === ln.person_id; })[0];
        var c = ln.sets[st.edit.n - 1];
        var e = cellOf(ln, c);
        var box = setEl('div', 'tr-editor');
        var top = setEl('div', 'tr-etop');
        top.appendChild(setEl('b', null, ex.name + ' · ' + daText('set ', 'sæt ') + c.n + ' · ' + p.first));
        var mx = setEl('label', 'tr-max'); mx.appendChild(document.createTextNode(daText('max', 'max') + ' '));
        var mi = setEl('input', 'tr-in'); mi.type = 'text'; mi.inputMode = 'decimal'; mi.value = ln.max !== null ? String(ln.max) : ''; mi.placeholder = '—';
        mx.appendChild(mi);
        top.appendChild(mx);
        box.appendChild(top);

        var max = ln.max, pct = e.percent, kg = e.weight, reps = e.reps;
        var row = setEl('div', 'tr-erow');
        var dec = setEl('button', 'tr-step'); dec.type = 'button'; dec.innerHTML = icon('minus');
        var inc = setEl('button', 'tr-step'); inc.type = 'button'; inc.innerHTML = icon('plus');
        var pin = setEl('input', 'tr-in tr-in-big'); pin.type = 'text'; pin.inputMode = 'decimal'; pin.value = pct !== null && pct !== undefined ? String(pct) : ''; pin.placeholder = '%';
        var kin = setEl('input', 'tr-in tr-in-big'); kin.type = 'text'; kin.inputMode = 'decimal'; kin.value = kg !== null ? String(kg) : ''; kin.placeholder = 'kg';
        var pu = setEl('span', 'tr-unit', '%'), ku = setEl('span', 'tr-unit', 'kg');
        row.appendChild(dec); row.appendChild(pin); row.appendChild(pu); row.appendChild(inc); row.appendChild(kin); row.appendChild(ku);
        box.appendChild(row);

        function fromPct(v) { pct = v; pin.value = v === null ? '' : String(Math.round(v * 10) / 10); if (max && v !== null) { kg = trainRound(max * v / 100); kin.value = String(kg); } drawQuick(); }
        function fromKg(v) { kg = v; if (max && v !== null) { pct = Math.round(v / max * 1000) / 10; pin.value = String(pct); } drawQuick(); }
        pin.addEventListener('input', function () { fromPct(trainNum(pin.value.replace(',', '.'))); });
        kin.addEventListener('input', function () { fromKg(trainNum(kin.value.replace(',', '.'))); });
        dec.addEventListener('click', function () { fromPct((pct === null ? 0 : pct) - 2.5); });
        inc.addEventListener('click', function () { fromPct((pct === null ? 0 : pct) + 2.5); });
        mi.addEventListener('change', function () {
            var v = trainNum(mi.value.replace(',', '.'));
            trainPost(wrap, st, { action: 'max', person_id: ln.person_id, exercise: ex.name, max: v === null ? 0 : v });
        });

        var quick = setEl('div', 'prog-seg tr-quick');
        function drawQuick() {
            quick.innerHTML = '';
            if (pct === null || !max) return;
            var base = Math.round(pct / 2.5) * 2.5;
            [-5, -2.5, 0, 2.5, 5].forEach(function (d) {
                var v = base + d;
                var b = setEl('button', 'prog-seg-btn' + (Math.abs(v - pct) < 0.05 ? ' on' : ''), String(v)); b.type = 'button';
                b.addEventListener('click', function () { fromPct(v); });
                quick.appendChild(b);
            });
        }
        drawQuick();
        box.appendChild(quick);

        var scope = 'rest';
        var sg = setEl('div', 'prog-seg tr-scope');
        var s1 = setEl('button', 'prog-seg-btn on', daText('Remaining sets', 'Resterende sæt')); s1.type = 'button';
        var s2 = setEl('button', 'prog-seg-btn', daText('This set', 'Dette sæt')); s2.type = 'button';
        s1.addEventListener('click', function () { scope = 'rest'; s1.classList.add('on'); s2.classList.remove('on'); });
        s2.addEventListener('click', function () { scope = 'one'; s2.classList.add('on'); s1.classList.remove('on'); });
        sg.appendChild(s1); sg.appendChild(s2);
        var rin = setEl('input', 'tr-in tr-in-reps'); rin.type = 'text'; rin.inputMode = 'numeric'; rin.value = reps !== null && reps !== undefined ? String(reps) : ''; rin.placeholder = daText('reps', 'gentagelser');
        var nin = setEl('input', 'tr-in tr-in-note'); nin.type = 'text'; nin.value = st.pend[ln.person_id + '|' + ex.name] || ln.comment || ''; nin.placeholder = daText('Note', 'Note');
        var line = setEl('div', 'tr-eline'); line.appendChild(sg); line.appendChild(rin);
        box.appendChild(line);
        box.appendChild(nin);

        var acts = setEl('div', 'tr-acts');
        var cancel = setEl('button', 'sched-btn', daText('Cancel', 'Annullér')); cancel.type = 'button';
        var apply = setEl('button', 'sched-btn primary', daText('Apply', 'Anvend')); apply.type = 'button';
        cancel.addEventListener('click', function () { st.edit = null; buildTrain(wrap, card, st); });
        apply.addEventListener('click', function () {
            var key = ln.person_id + '|' + ln.exercise + '|';
            var oldPct = e.percent, oldKg = e.weight;
            var r = trainNum(rin.value);
            if (kg !== null && kg !== oldKg) {
                st.ov[key + c.n] = Object.assign(st.ov[key + c.n] || {}, { weight: kg });
                if (scope === 'rest') {
                    ln.sets.forEach(function (o) {
                        if (o.n <= c.n || o.done) return;
                        var oe = cellOf(ln, o), w;
                        if (max && pct !== null && oldPct !== null && oe.percent !== null) { w = trainRound(max * (oe.percent + (pct - oldPct)) / 100); }
                        else if (oe.weight !== null && oldKg !== null) { w = Math.max(0, oe.weight + (kg - oldKg)); }
                        else { w = kg; }
                        st.ov[key + o.n] = Object.assign(st.ov[key + o.n] || {}, { weight: w });
                    });
                }
            }
            if (r !== null && r !== e.reps) { st.ov[key + c.n] = Object.assign(st.ov[key + c.n] || {}, { reps: r }); }
            var note = nin.value.trim();
            var pk = ln.person_id + '|' + ex.name;
            var noteChanged = note !== (st.pend[pk] || ln.comment || '');
            if (noteChanged) st.pend[pk] = note;
            st.edit = null;
            var after = [];
            // weights / reps changed on sets that are not ticked yet are saved at once too (they survive a reload, the timer trip, another device)
            var changed = [];
            Object.keys(st.ov).forEach(function (k) {
                if (k.indexOf(key) !== 0) return;
                var n = parseInt(k.slice(key.length), 10), set = ln.sets[n - 1];
                if (!set || set.done) return;
                var oe = cellOf(ln, set);
                changed.push({ person_id: ln.person_id, exercise: ex.name, set_no: n, weight: oe.weight, reps: oe.reps });
            });
            if (changed.length) after.push({ action: 'override', items: changed });
            if (c.done) {   // a set already ticked: the correction is saved at once
                var ee = cellOf(ln, c);
                after.push({ action: 'tick', person_id: ln.person_id, exercise: ex.name, set_no: c.n, weight: ee.weight, reps: ee.reps, planned_percent: c.target_pct, planned_weight: c.planned_weight, note: note || undefined });
                delete st.ov[key + c.n];
            } else if (noteChanged) {
                after.push({ action: 'comment', person_id: ln.person_id, exercise: ex.name, text: note });
            }
            if (!after.length) { buildTrain(wrap, card, st); return; }
            after.reduce(function (pr, body) {
                return pr.then(function () {
                    return trainPost(wrap, st, body).then(function (j) {
                        if (j && body.action === 'override') body.items.forEach(function (it) { delete st.ov[key + it.set_no]; });   // the server has them now
                        return j;
                    });
                });
            }, Promise.resolve());
        });
        acts.appendChild(cancel); acts.appendChild(apply);
        box.appendChild(acts);
        return box;
    }

