    // Read-only work-log summary: hours per job + what was done, day by day.
    function renderWorkLog(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card worklog-card';
        buildWorkLog(wrap, card, { job: null });
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // The work log: a week at a time (arrows) when the card is the weekly one, and a tap on a job chip filters the entries to it (tap again: all).
    function buildWorkLog(wrap, card, st) {
        wrap.innerHTML = '';
        var head = document.createElement('div');
        head.className = 'tr-head';
        var title = document.createElement('div');
        title.className = 'tr-title';
        var tb = document.createElement('b');
        tb.textContent = card.title || 'Work log';
        title.appendChild(tb);
        if (card.weekly && card.from) {
            var fmt = function (d) { return new Date(d + 'T12:00:00').toLocaleDateString(daText('en-GB', 'da-DK'), { day: 'numeric', month: 'short' }); };
            var sub = document.createElement('span');
            sub.className = 'tr-sub';
            sub.textContent = daText('Wk ', 'Uge ') + card.week + ' · ' + fmt(card.from) + ' – ' + fmt(card.to);
            title.appendChild(sub);
        }
        if (card.weekly) {
            var go = function (delta) {
                wrap.classList.add('loading');
                fetch('/api/card.php?for=work_log&offset=' + encodeURIComponent((card.offset || 0) + delta), { credentials: 'same-origin' })
                    .then(function (r) { return r.json(); })
                    .then(function (j) {
                        wrap.classList.remove('loading');
                        if (j && j.card) {
                            if (panelCard && panelCard.kind === 'work_log') { panelCard = j.card; if (cardPanelSub) cardPanelSub.textContent = cardSubFor(j.card); }
                            railRecents.forEach(function (r) { if (r.kind === 'work_log') r.card = j.card; });
                            buildWorkLog(wrap, j.card, st);
                        } else toast(daText('Could not load.', 'Kunne ikke hente.'));
                    })
                    .catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
            };
            var prev = document.createElement('button'); prev.type = 'button'; prev.className = 'tr-nav'; prev.innerHTML = icon('chevron-left'); prev.setAttribute('aria-label', daText('Previous week', 'Forrige uge'));
            var next = document.createElement('button'); next.type = 'button'; next.className = 'tr-nav'; next.innerHTML = icon('chevron-right'); next.setAttribute('aria-label', daText('Next week', 'Næste uge'));
            prev.addEventListener('click', function () { go(-1); });
            next.addEventListener('click', function () { go(1); });
            next.disabled = (card.offset || 0) >= 0;
            head.appendChild(prev); head.appendChild(title); head.appendChild(next);
        } else {
            head.appendChild(title);
        }
        wrap.appendChild(head);

        var byJob = card.by_job || [];
        if (card.jobs && card.jobs.length > 1) {   // every job there is, with this week's count (0 when none)
            byJob = card.jobs.map(function (n) { var f = byJob.filter(function (j) { return j.job === n; })[0]; return { job: n, entries: f ? f.entries : 0 }; });
        }
        if (st.job && !byJob.some(function (j) { return j.job === st.job; })) st.job = null;
        if (byJob.length > 1 || st.job) {
            var chips = document.createElement('div');
            chips.className = 'worklog-jobs';
            byJob.forEach(function (j) {
                var chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'worklog-job' + (st.job === j.job ? ' on' : '');
                chip.textContent = j.job + ' (' + j.entries + ')';
                chip.addEventListener('click', function () { st.job = st.job === j.job ? null : j.job; buildWorkLog(wrap, card, st); });
                chips.appendChild(chip);
            });
            wrap.appendChild(chips);
        } else if (byJob.length) {
            var one = document.createElement('div');
            one.className = 'worklog-jobs';
            byJob.forEach(function (j) {
                var chip = document.createElement('span');
                chip.className = 'worklog-job';
                chip.textContent = j.job + ' (' + j.entries + ')';
                one.appendChild(chip);
            });
            wrap.appendChild(one);
        }

        var items = (card.items || []).filter(function (it) { return !st.job || it.job === st.job; });
        if (!items.length) {
            var empty = document.createElement('div');
            empty.className = 'email-empty';
            empty.textContent = daText('Nothing logged for this period yet.', 'Intet logget for denne periode endnu.');
            wrap.appendChild(empty);
        }
        items.forEach(function (it) {
            var row = document.createElement('div');
            row.className = 'worklog-entry';
            var meta = document.createElement('div');
            meta.className = 'worklog-entry-meta';
            var when = new Date(it.date);
            var dateLabel = isNaN(when.getTime()) ? it.date
                : when.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
            meta.textContent = dateLabel + ' · ' + it.job;
            var desc = document.createElement('div');
            desc.className = 'worklog-entry-desc';
            desc.textContent = it.description || '';
            row.appendChild(meta);
            row.appendChild(desc);
            wrap.appendChild(row);
        });
    }

    // Read-only expenses summary: total, VAT, per-category breakdown, receipt list.
    function renderExpenses(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card expenses-card';

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = card.paid_privately ? daText('Expenses · paid privately', 'Udgifter · udlæg') : (card.title || 'Expenses');
        wrap.appendChild(head);

        // Per-currency totals (never blended). Keep DOM refs so a row delete updates them.
        var currencies = card.currencies || [];
        var curState = {};
        var totals = document.createElement('div');
        totals.className = 'exp-totals';
        function subText(count, vat, cur) {
            return count + (count === 1 ? ' expense' : ' expenses') + ' · incl. VAT ' + fmtMoney(vat, cur);
        }
        if (!currencies.length) {
            var zrow = document.createElement('div');
            zrow.className = 'exp-cur';
            var zt = document.createElement('div'); zt.className = 'exp-total'; zt.textContent = fmtMoney(0, 'DKK');
            zrow.appendChild(zt);
            totals.appendChild(zrow);
        }
        currencies.forEach(function (c) {
            var row = document.createElement('div');
            row.className = 'exp-cur';
            var t = document.createElement('div'); t.className = 'exp-total'; t.textContent = fmtMoney(c.total, c.currency);
            var s = document.createElement('div'); s.className = 'exp-sub'; s.textContent = subText(c.count, c.vat, c.currency);
            row.appendChild(t); row.appendChild(s);
            totals.appendChild(row);
            curState[c.currency] = { total: Number(c.total) || 0, vat: Number(c.vat) || 0, count: c.count || 0, totalEl: t, subEl: s, rowEl: row };
        });
        wrap.appendChild(totals);

        // Category chips, keyed by category+currency so a delete can update them.
        var catChips = {};
        if ((card.by_category || []).length) {
            var bd = document.createElement('div');
            bd.className = 'exp-breakdown';
            card.by_category.forEach(function (c) {
                var chip = document.createElement('span');
                chip.className = 'exp-cat';
                chip.textContent = c.category + ' · ' + fmtMoney(c.total, c.currency);
                bd.appendChild(chip);
                catChips[c.category + '|' + c.currency] = { el: chip, total: Number(c.total) || 0, category: c.category, currency: c.currency };
            });
            wrap.appendChild(bd);
        }

        var items = card.items || [];
        var expFilter = card.filter || 'all';
        var expChips = null, expRows = [];
        function applyExpFilter() {
            expRows.forEach(function (r) { r.li.hidden = !(expFilter === 'all' || r.it.udlaeg === expFilter); });
            if (!expChips) return;
            var owed = items.filter(function (i) { return i.udlaeg === 'owed'; }).length;
            var rep = items.filter(function (i) { return i.udlaeg === 'reimbursed'; }).length;
            var counts = { all: items.length, owed: owed, reimbursed: rep };
            Array.prototype.forEach.call(expChips.children, function (b) {
                b.className = 'books-period' + (b.getAttribute('data-f') === expFilter ? ' is-active' : '');
                b.textContent = b.getAttribute('data-l') + ' ' + counts[b.getAttribute('data-f')];
            });
        }
        if (items.some(function (i) { return i.udlaeg; })) {   // only when some were paid with private money
            expChips = document.createElement('div');
            expChips.className = 'books-chips exp-filter';
            [['all', daText('All', 'Alle')], ['owed', daText('Paid privately · owed', 'Udlæg · til gode')], ['reimbursed', daText('Paid privately · repaid', 'Udlæg · tilbagebetalt')]].forEach(function (c) {
                var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-f', c[0]); b.setAttribute('data-l', c[1]);
                b.addEventListener('click', function () { expFilter = c[0]; applyExpFilter(); });
                expChips.appendChild(b);
            });
            wrap.appendChild(expChips);
        }
        if (items.length) {
            var list = document.createElement('ul');
            list.className = 'exp-list';
            items.forEach(function (it) {
                var li = document.createElement('li');
                expRows.push({ li: li, it: it });
                var left = document.createElement('div');
                left.className = 'exp-when';
                var main = document.createElement('div');
                main.className = 'exp-main';
                rowDateName(main, it.date, it.vendor || '');
                udlaegTag(main, it);
                left.appendChild(main);
                if (it.note) {
                    var noteEl = document.createElement('div');
                    noteEl.className = 'exp-note';
                    noteEl.textContent = it.note;
                    left.appendChild(noteEl);
                }
                var right = document.createElement('span');
                right.className = 'exp-amt';
                right.textContent = fmtMoney(it.total, it.currency);

                var del = deleteButton('Delete expense');
                del.addEventListener('click', function () {
                    if (!window.confirm('Delete this expense?')) return;
                    del.disabled = true;
                    receiptAction({ action: 'discard', id: it.id }).then(function (res) {
                        if (res && res.deleted) {
                            var st = curState[it.currency];
                            if (st) {
                                st.total -= Number(it.total) || 0;
                                st.vat -= Number(it.vat) || 0;
                                st.count -= 1;
                                if (st.count <= 0) { st.rowEl.remove(); delete curState[it.currency]; }
                                else {
                                    st.totalEl.textContent = fmtMoney(st.total, it.currency);
                                    st.subEl.textContent = subText(st.count, st.vat, it.currency);
                                }
                            }
                            var ck = catChips[it.category + '|' + it.currency];
                            if (ck) {
                                ck.total -= Number(it.total) || 0;
                                if (ck.total <= 0.005) { ck.el.remove(); delete catChips[it.category + '|' + it.currency]; }
                                else { ck.el.textContent = ck.category + ' · ' + fmtMoney(ck.total, ck.currency); }
                            }
                            li.remove();
                        } else { del.disabled = false; }
                    }).catch(function () { del.disabled = false; });
                });

                li.appendChild(left);
                li.appendChild(right);
                if (it.udlaeg) {   // paid with private money: mark it paid back once the company has transferred it (or undo)
                    var pay = document.createElement('button');
                    pay.type = 'button';
                    pay.className = 'udl-act';
                    var setPay = function () {
                        pay.textContent = it.udlaeg === 'owed' ? daText('Paid back', 'Tilbagebetalt') : daText('Undo', 'Fortryd');
                        pay.title = it.udlaeg === 'owed' ? daText('Mark as paid back today', 'Markér som tilbagebetalt i dag') : daText('Mark as owed again', 'Markér som til gode igen');
                    };
                    setPay();
                    pay.addEventListener('click', function () {
                        if (it.udlaeg === 'owed' && !window.confirm(daText('Mark as paid back today? Do it only after the transfer.', 'Markér som tilbagebetalt i dag? Gør det først efter overførslen.'))) return;
                        pay.disabled = true;
                        fetch('/api/udlaeg.php', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: it.udlaeg === 'owed' ? 'reimburse' : 'undo', id: it.id }) })
                            .then(function (r) { return r.json(); })
                            .then(function (j) {
                                pay.disabled = false;
                                if (j && j.ok) {
                                    it.udlaeg = it.udlaeg === 'owed' ? 'reimbursed' : 'owed';
                                    var old = main.querySelector('.udl-tag'); if (old) old.remove();
                                    udlaegTag(main, it);
                                    setPay();
                                    applyExpFilter();
                                } else { toast((j && j.error) || daText('Could not do that.', 'Kunne ikke det.')); }
                            }).catch(function () { pay.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
                    });
                    li.appendChild(pay);
                }
                li.appendChild(del);
                list.appendChild(li);
            });
            wrap.appendChild(list);
            applyExpFilter();
        } else {
            var empty = document.createElement('div');
            empty.className = 'plan-empty';
            empty.textContent = 'No expenses in this period.';
            wrap.appendChild(empty);
        }

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // Full-screen image preview. Click anywhere or press Esc to close.
    function openLightbox(url) {
        var box = document.createElement('div');
        box.className = 'lightbox';
        var img = document.createElement('img');
        img.src = url;
        img.alt = 'receipt';
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'lightbox-close';
        close.setAttribute('aria-label', 'Close');
        close.innerHTML = icon('x');
        box.appendChild(img);
        box.appendChild(close);

        function dismiss() {
            box.remove();
            document.removeEventListener('keydown', onKey);
        }
        function onKey(e) { if (e.key === 'Escape') dismiss(); }
        box.addEventListener('click', dismiss);
        document.addEventListener('keydown', onKey);
        document.body.appendChild(box);
    }

