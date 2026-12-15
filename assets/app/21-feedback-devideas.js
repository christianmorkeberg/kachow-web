    // ---- Feedback report card (admin) -------------------------------------------
    function fbPretty(t) {
        try { return JSON.stringify(JSON.parse(t), null, 2); } catch (e) { return String(t); }
    }

    function fbDate(s) {
        if (!s) return '';
        var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
        if (!m) return String(s);
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return parseInt(m[3], 10) + ' ' + months[parseInt(m[2], 10) - 1] + ' ' + m[1] + ' · ' + m[4] + ':' + m[5];
    }

    function renderFeedback(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card feedback-card';
        var title = document.createElement('div');
        title.className = 'plan-card-title';
        var n = (card.reports || []).length;
        var status = card.status || 'open';
        title.textContent = 'Feedback · ' + status + ' (' + n + ')';
        wrap.appendChild(title);

        // Filter chips — unresolved reports first in every view; a chip re-reads the list with that filter.
        var counts = card.counts || {};
        var chips = document.createElement('div');
        chips.className = 'di-chips';
        function drawChips() {
            var c = card.counts || {};
            chips.innerHTML = '';
            [['open', 'Open', c.open], ['resolved', 'Resolved', c.resolved], ['all', 'All', c.all]].forEach(function (f) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'di-chip' + (status === f[0] ? ' on' : '');
                b.textContent = f[1] + (f[2] != null ? ' ' + f[2] : '');
                b.addEventListener('click', function () {
                    if (status === f[0]) return;
                    b.disabled = true;
                    fetch('/api/feedback.php?status=' + encodeURIComponent(f[0]) + (card.limit ? '&limit=' + encodeURIComponent(card.limit) : ''), { credentials: 'same-origin' })
                        .then(function (r) { return r.ok ? r.json() : null; })
                        .then(function (j) {
                            if (j && j.card && panelCard === card) refreshPanelCard(j.card);
                            else if (!j) { b.disabled = false; toast('Could not load the reports.'); }
                        })
                        .catch(function () { b.disabled = false; toast('Could not load the reports.'); });
                });
                chips.appendChild(b);
            });
        }
        if (counts.all != null) { drawChips(); wrap.appendChild(chips); }

        if (!n) {
            var empty = document.createElement('div');
            empty.className = 'prog-empty';
            empty.textContent = status === 'open' ? 'No open reports. 🎉' : 'No reports.';
            wrap.appendChild(empty);
        } else {
            card.reports.forEach(function (r) {
                wrap.appendChild(fbReport(r, function () {
                    // A report was resolved from the card: keep the chip numbers right.
                    if (card.counts) { card.counts.open = Math.max(0, card.counts.open - 1); card.counts.resolved++; drawChips(); }
                }, n === 1));
            });
        }
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // Compact by default: id · from · status · date, the note (two lines) and the buttons; a tap on the header unfolds the thread and diagnostics.
    function fbReport(r, onResolved, startOpen) {
        var box = document.createElement('div');
        box.className = 'fb-report is-compact' + (startOpen ? ' is-open' : '');

        var head = document.createElement('div');
        head.className = 'fb-head';
        head.innerHTML = '<span class="fb-chev" aria-hidden="true">' + icon('chevron-right') + '</span><span class="fb-id">#' + r.id + '</span>'
            + '<span class="fb-from">' + progEsc(r.from || '') + '</span>'
            + '<span class="fb-status ' + progEsc(r.status || '') + '">' + progEsc(r.status || '') + '</span>'
            + '<span class="fb-when">' + progEsc(fbDate(r.when)) + '</span>';
        box.appendChild(head);
        head.setAttribute('role', 'button');
        head.tabIndex = 0;
        function toggle() { box.classList.toggle('is-open'); head.setAttribute('aria-expanded', box.classList.contains('is-open') ? 'true' : 'false'); }
        head.setAttribute('aria-expanded', startOpen ? 'true' : 'false');
        head.addEventListener('click', toggle);
        head.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });

        if (r.note) {
            var note = document.createElement('div');
            note.className = 'fb-note';
            note.textContent = '“' + r.note + '”';
            note.addEventListener('click', toggle);
            box.appendChild(note);
        }

        var more = document.createElement('div');   // everything long: the conversation and the diagnostics
        more.className = 'fb-more';
        var conv = r.conversation || [];
        if (conv.length) {
            var thread = document.createElement('div');
            thread.className = 'fb-thread';
            conv.forEach(function (m) {
                // Tool results are raw JSON — keep them for debugging but collapsed, so
                // the thread reads like a normal conversation.
                if (m.role === 'tool') {
                    var d = document.createElement('details');
                    d.className = 'fb-tool';
                    var s = document.createElement('summary');
                    setIconText(s, 'wrench', (m.tool || 'tool') + ' — result');
                    var pre = document.createElement('pre');
                    pre.className = 'fb-tool-json';
                    pre.textContent = fbPretty(m.text || '');
                    d.appendChild(s);
                    d.appendChild(pre);
                    thread.appendChild(d);
                    return;
                }
                var el = document.createElement('div');
                el.className = 'fb-msg ' + (m.role || '') + (m.reported ? ' reported' : '');
                var lbl = document.createElement('div');
                lbl.className = 'fb-msg-role';
                lbl.textContent = (m.role === 'user' ? 'User' : 'Assistant') + (m.reported ? ' · reported' : '');
                var txt = document.createElement('div');
                txt.className = 'fb-msg-text';
                txt.textContent = m.text || '';
                el.appendChild(lbl);
                el.appendChild(txt);
                thread.appendChild(el);
            });
            more.appendChild(thread);
        }

        var det = document.createElement('details');
        det.className = 'fb-diag';
        var sum = document.createElement('summary');
        setIconText(sum, 'settings', 'diagnostics');
        det.appendChild(sum);
        var db = document.createElement('div');
        db.className = 'fb-diag-body';
        var parts = [];
        parts.push('<div><b>routing:</b> ' + progEsc((r.routing || []).join(', ') || '—')
            + (r.model ? ' · <b>model:</b> ' + progEsc(r.model) : '') + '</div>');
        if (r.tool_calls && r.tool_calls.length) {
            parts.push('<ul class="diag-calls">' + r.tool_calls.map(function (c) {
                return '<li><code>' + progEsc(c.name) + '</code> '
                    + (c.ok === false ? '<span class="diag-err">✗ ' + progEsc(c.error || '') + '</span>' : '✓')
                    + (c.args ? ' <span class="diag-args">' + progEsc(c.args) + '</span>' : '') + '</li>';
            }).join('') + '</ul>');
        }
        if (r.thoughts && r.thoughts.length) {
            parts.push('<div class="diag-thoughts-h"><b>thoughts:</b></div>'
                + r.thoughts.map(function (t) { return '<div class="diag-thought">' + progEsc(t) + '</div>'; }).join(''));
        }
        db.innerHTML = parts.join('');
        det.appendChild(db);
        more.appendChild(det);
        box.appendChild(more);

        var actions = document.createElement('div');
        actions.className = 'fb-actions';

        // Download the full report as a Markdown bundle to hand to the developer/Claude.
        var dl = document.createElement('button');
        dl.type = 'button';
        dl.className = 'fb-download';
        dl.textContent = '⬇ Download for dev';
        dl.addEventListener('click', function () { downloadUrl('/api/report-export.php?id=' + r.id); });
        actions.appendChild(dl);

        if (r.status !== 'resolved') {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'fb-resolve';
            btn.textContent = 'Mark resolved';
            btn.addEventListener('click', function () {
                btn.disabled = true;
                btn.textContent = '…';
                fetch('/api/feedback.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({ action: 'resolve', id: r.id })
                }).then(function (x) { return x.json(); }).then(function (res) {
                    if (res && res.ok) {
                        r.status = 'resolved';   // the stored card too, so reopening it doesn't offer the button again
                        var pill = head.querySelector('.fb-status');
                        if (pill) { pill.className = 'fb-status resolved'; pill.textContent = 'resolved'; }
                        btn.remove();   // keep the download button available after resolving
                        if (onResolved) onResolved();
                    } else {
                        btn.disabled = false;
                        btn.textContent = 'Mark resolved';
                        toast((res && res.error) || 'Could not update.');
                    }
                }).catch(function () {
                    btn.disabled = false;
                    btn.textContent = 'Mark resolved';
                    toast('Network error.');
                });
            });
            actions.appendChild(btn);
        }
        box.appendChild(actions);

        return box;
    }

    // Dev-ideas backlog: filter chips by status, and (for the developer) a status picker per
    // idea that saves straight away. The card object is updated in place so the panel snapshot
    // and the header count stay right without a refetch.
    var DEV_STATUS_LABELS = {
        new:         ['New', 'Ny'],
        in_progress: ['In progress', 'I gang'],
        done:        ['Done', 'Færdig']
    };
    function devStatusLabel(s) {
        var l = DEV_STATUS_LABELS[s] || [s, s];
        return daText(l[0], l[1]);
    }

    function renderDevIdeas(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card dev-ideas-card';
        var filter = card.filter || 'open';
        var items = card.items || [];

        var chips = document.createElement('div');
        chips.className = 'di-chips';
        var list = document.createElement('div');
        list.className = 'di-list';
        // Export: the ticked ideas, or — with nothing ticked — everything the current filter shows.
        var picked = {};
        var exportBar = document.createElement('div');
        exportBar.className = 'di-exportbar';
        var exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'di-export';
        exportBar.appendChild(exportBtn);
        wrap.appendChild(chips);
        wrap.appendChild(exportBar);
        wrap.appendChild(list);

        function exportLabel(n, shown) {
            var sel = Object.keys(picked).length;
            setIconText(exportBtn, 'download', sel
                ? daText('Export selected (' + sel + ')', 'Eksporter valgte (' + sel + ')')
                : daText('Export all shown (' + shown + ')', 'Eksporter alle viste (' + shown + ')'));
            exportBtn.disabled = !shown && !sel;
        }
        exportBtn.addEventListener('click', function () {
            var ids = Object.keys(picked);
            if (!ids.length) ids = items.filter(visible).map(function (i) { return i.id; });
            if (ids.length) downloadUrl('/api/dev-ideas-export.php?ids=' + ids.join(','));
        });

        // Delete one or several ideas (the row's ✕, or every ticked one): gone for good, so a first tap only asks.
        function deleteIdeas(ids, onDone) {
            fetch('/api/dev-ideas.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify({ action: 'delete', ids: ids })
            }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (res) {
                if (res && res.ok) {
                    items = items.filter(function (it) { return ids.indexOf(it.id) === -1; });
                    card.items = items;
                    ids.forEach(function (id) { delete picked[id]; });
                    draw();
                    if (panelCard === card && cardPanelSub) cardPanelSub.textContent = cardSubFor(card);
                    toast(daText('Deleted.', 'Slettet.'));
                } else {
                    toast((res && res.error) || daText('Could not delete.', 'Kunne ikke slette.'));
                }
                if (onDone) onDone();
            }).catch(function () { toast(daText('Network error.', 'Netværksfejl.')); if (onDone) onDone(); });
        }
        function askFirst(btn, label, run) {
            if (btn.getAttribute('data-sure') !== '1') {
                btn.setAttribute('data-sure', '1');
                btn.textContent = daText('Delete?', 'Slet?');
                btn.classList.add('is-sure');
                setTimeout(function () { if (btn.isConnected) { btn.removeAttribute('data-sure'); btn.textContent = label; btn.classList.remove('is-sure'); } }, 4000);
                return;
            }
            btn.disabled = true;
            run();
        }
        var delSel = document.createElement('button');
        delSel.type = 'button';
        delSel.className = 'di-export di-delete-sel';
        exportBar.appendChild(delSel);
        function delSelLabel() {
            var n = Object.keys(picked).length;
            delSel.hidden = !n;
            delSel.removeAttribute('data-sure');
            delSel.classList.remove('is-sure');
            delSel.disabled = false;
            delSel.textContent = daText('Delete selected (' + n + ')', 'Slet valgte (' + n + ')');
        }
        delSel.addEventListener('click', function () {
            askFirst(delSel, delSel.textContent, function () { deleteIdeas(Object.keys(picked).map(Number)); });
        });

        function counts() {
            var c = { new: 0, in_progress: 0, done: 0 };
            items.forEach(function (i) { if (c[i.status] != null) c[i.status]++; });
            card.counts = c;
            return c;
        }

        function drawChips() {
            var c = counts();
            chips.innerHTML = '';
            [
                ['open', daText('Open', 'Åbne'), c.new + c.in_progress],
                ['new', devStatusLabel('new'), c.new],
                ['in_progress', devStatusLabel('in_progress'), c.in_progress],
                ['done', devStatusLabel('done'), c.done],
                ['all', daText('All', 'Alle'), items.length]
            ].forEach(function (f) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'di-chip' + (filter === f[0] ? ' on' : '');
                b.textContent = f[1] + ' ' + f[2];
                b.addEventListener('click', function () { filter = f[0]; card.filter = filter; draw(); });
                chips.appendChild(b);
            });
        }

        function visible(i) {
            if (filter === 'all') return true;
            if (filter === 'open') return i.status !== 'done';
            return i.status === filter;
        }

        function drawList() {
            list.innerHTML = '';
            var shown = items.filter(visible);
            if (!shown.length) {
                var empty = document.createElement('div');
                empty.className = 'prog-empty';
                empty.textContent = daText('Nothing here.', 'Intet her.');
                list.appendChild(empty);
                return;
            }
            shown.forEach(function (i) {
                var row = document.createElement('div');
                row.className = 'di-row ' + i.status + (i.priority === 'high' ? ' high' : '');

                var pick = document.createElement('input');
                pick.type = 'checkbox';
                pick.className = 'di-pick';
                pick.checked = !!picked[i.id];
                pick.setAttribute('aria-label', daText('Select idea #', 'Vælg idé #') + i.id);
                pick.addEventListener('change', function () {
                    if (pick.checked) picked[i.id] = true; else delete picked[i.id];
                    exportLabel(0, items.filter(visible).length);
                    delSelLabel();
                });
                row.appendChild(pick);

                var main = document.createElement('div');
                main.className = 'di-main';
                var text = document.createElement('div');
                text.className = 'di-text';
                text.textContent = i.idea;
                var meta = document.createElement('div');
                meta.className = 'di-meta';
                meta.textContent = '#' + i.id + (i.noted ? ' · ' + i.noted : '') + (i.from ? ' · ' + i.from : '');
                if (i.priority === 'high') {
                    var pri = document.createElement('span');
                    pri.className = 'di-pri';
                    pri.textContent = daText('High priority', 'Høj prioritet');
                    meta.appendChild(pri);
                }
                main.appendChild(text);
                main.appendChild(meta);
                if (i.details) {
                    var det = document.createElement('details');
                    det.className = 'di-details';
                    var sm = document.createElement('summary');
                    sm.textContent = daText('Details', 'Detaljer');
                    var body = document.createElement('div');
                    body.className = 'di-details-body';
                    appendLinkified(body, i.details);
                    det.appendChild(sm);
                    det.appendChild(body);
                    main.appendChild(det);
                }
                row.appendChild(main);

                if (card.can_edit) {
                    var sel = document.createElement('select');
                    sel.className = 'di-status ' + i.status;
                    sel.setAttribute('aria-label', daText('Status of idea #', 'Status for idé #') + i.id);
                    Object.keys(DEV_STATUS_LABELS).forEach(function (s) {
                        var o = document.createElement('option');
                        o.value = s;
                        o.textContent = devStatusLabel(s);
                        if (s === i.status) o.selected = true;
                        sel.appendChild(o);
                    });
                    sel.addEventListener('change', function () {
                        var before = i.status, next = sel.value;
                        sel.disabled = true;
                        fetch('/api/dev-ideas.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'same-origin',
                            body: JSON.stringify({ id: i.id, status: next })
                        }).then(function (x) { return x.json(); }).then(function (res) {
                            if (res && res.ok) {
                                i.status = next;
                                draw();
                                if (panelCard === card && cardPanelSub) cardPanelSub.textContent = cardSubFor(card);
                            } else {
                                sel.value = before;
                                sel.disabled = false;
                                toast((res && res.error) || daText('Could not update.', 'Kunne ikke opdatere.'));
                            }
                        }).catch(function () {
                            sel.value = before;
                            sel.disabled = false;
                            toast(daText('Network error.', 'Netværksfejl.'));
                        });
                    });
                    row.appendChild(sel);
                } else {
                    var pill = document.createElement('span');
                    pill.className = 'di-pill ' + i.status;
                    pill.textContent = devStatusLabel(i.status);
                    row.appendChild(pill);
                }
                var del = document.createElement('button');
                del.type = 'button';
                del.className = 'shop-item-btn';
                del.title = daText('Delete this idea', 'Slet denne idé');
                del.setAttribute('aria-label', daText('Delete idea #', 'Slet idé #') + i.id);
                del.textContent = '🗑';
                del.addEventListener('click', function () { askFirst(del, '🗑', function () { deleteIdeas([i.id]); }); });
                row.appendChild(del);
                list.appendChild(row);
            });
        }

        function draw() { drawChips(); drawList(); exportLabel(0, items.filter(visible).length); delSelLabel(); }
        draw();

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

