    // ---- Moms (quarterly VAT settlement) card ----------------------------------
    // salgsmoms − købsmoms = tilsvar for a quarter, with the filing deadline. Pages
    // between quarters in place via /api/moms.php (like the books cockpit).
    function renderMoms(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card moms-card';
        drawMoms(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function momsFetch(wrap, offset) {
        fetch('/api/moms.php?offset=' + (offset || 0), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawMoms(wrap, j.card); })
            .catch(function () {});
    }

    function drawMoms(wrap, card) {
        wrap.innerHTML = '';
        var cur = card.currency || 'DKK';
        var pay = !!card.pay;
        var tilsvar = Number(card.tilsvar) || 0;
        var days = Number(card.days_left);

        // Header: title + prev/next quarter navigation.
        var head = document.createElement('div');
        head.className = 'books-head';
        var title = document.createElement('div');
        title.className = 'books-title';
        title.textContent = daText('Moms', 'Moms');
        head.appendChild(title);

        var nav = document.createElement('div');
        nav.className = 'books-nav';
        var prev = document.createElement('button');
        prev.type = 'button'; prev.className = 'books-navbtn'; chevBtn(prev, -1);
        prev.setAttribute('aria-label', daText('Previous quarter', 'Forrige kvartal'));
        prev.addEventListener('click', function () { momsFetch(wrap, (card.offset || 0) - 1); });
        var lbl = document.createElement('span');
        lbl.className = 'books-navlabel'; lbl.textContent = card.period_label || '';
        var next = document.createElement('button');
        next.type = 'button'; next.className = 'books-navbtn'; chevBtn(next, 1);
        next.setAttribute('aria-label', daText('Next quarter', 'Næste kvartal'));
        next.disabled = !card.can_next;
        next.addEventListener('click', function () { if (card.can_next) momsFetch(wrap, (card.offset || 0) + 1); });
        nav.appendChild(prev); nav.appendChild(lbl); nav.appendChild(next);
        head.appendChild(nav);
        wrap.appendChild(head);

        // Hero: the tilsvar (what you pay, or get back).
        var hero = document.createElement('div');
        hero.className = 'moms-hero ' + (pay ? 'is-pay' : 'is-refund');
        var heroLabel = document.createElement('div');
        heroLabel.className = 'moms-hero-label';
        heroLabel.textContent = pay
            ? daText('Moms to pay', 'Moms at betale')
            : daText('Moms to reclaim', 'Moms til gode');
        var heroVal = document.createElement('div');
        heroVal.className = 'moms-hero-val';
        heroVal.textContent = fmtMoney(Math.abs(tilsvar), cur);
        hero.appendChild(heroLabel); hero.appendChild(heroVal);
        wrap.appendChild(hero);

        // The salgs − købs = tilsvar breakdown.
        var calc = document.createElement('div');
        calc.className = 'moms-calc';
        function row(label, value, op, strong) {
            var r = document.createElement('div');
            r.className = 'moms-row' + (strong ? ' is-total' : '');
            var o = document.createElement('span'); o.className = 'moms-op'; o.textContent = op || '';
            var l = document.createElement('span'); l.className = 'moms-row-label'; l.textContent = label;
            var v = document.createElement('span'); v.className = 'moms-row-val'; v.textContent = fmtMoney(value, cur);
            r.appendChild(o); r.appendChild(l); r.appendChild(v);
            return r;
        }
        calc.appendChild(row(daText('Salgsmoms (on sales)', 'Salgsmoms (af salg)'), card.salgsmoms, ''));
        calc.appendChild(row(daText('Købsmoms (on expenses)', 'Købsmoms (af udgifter)'), card.kobsmoms, '−'));
        calc.appendChild(row(daText('Tilsvar', 'Tilsvar'), Math.abs(tilsvar), '=', true));
        wrap.appendChild(calc);

        // Deadline line, colour-coded by urgency.
        var dl = document.createElement('div');
        var dlTone = days < 0 ? 'is-overdue' : (days <= 14 ? 'is-soon' : '');
        dl.className = 'moms-deadline ' + dlTone;
        var when;
        if (days < 0) {
            when = daText('overdue by ', 'overskredet med ') + Math.abs(days) + daText(' days', ' dage');
        } else if (days === 0) {
            when = daText('due today', 'frist i dag');
        } else {
            when = daText('in ', 'om ') + days + daText(' days', ' dage');
        }
        setIconText(dl, 'calendar', daText('File & pay by ', 'Angiv & betal senest ') + card.deadline + ' (' + when + ')');
        wrap.appendChild(dl);

        // Record the moms payment (or refund) as a bank movement, so the cash balance
        // stays right. Answers "I paid this moms back" in one tap.
        if (Math.abs(tilsvar) > 0) {
            var rec = document.createElement('button');
            rec.type = 'button'; rec.className = 'moms-record';
            rec.textContent = pay
                ? daText('✓ Record moms payment', '✓ Registrér momsbetaling')
                : daText('✓ Record moms refund', '✓ Registrér momsrefusion');
            rec.addEventListener('click', function () {
                var msg = (pay ? daText('Record a moms payment of ', 'Registrér en momsbetaling på ')
                              : daText('Record a moms refund of ', 'Registrér en momsrefusion på '))
                    + fmtMoney(Math.abs(tilsvar), cur) + ' → ' + daText('Cash?', 'Likviditet?');
                if (!window.confirm(msg)) return;
                rec.disabled = true;
                fetch('/api/cash.php', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'add', direction: pay ? 'out' : 'in', amount: Math.abs(tilsvar), category: 'moms', note: (card.period_label || '') + ' moms' })
                })
                    .then(function (r) { return r.json(); })
                    .then(function () { openCashFresh(); })
                    .catch(function () { rec.disabled = false; });
            });
            wrap.appendChild(rec);
        }

        // Caveats: period still open, or unbooked drafts not yet included.
        var notes = [];
        if (card.period_open) {
            notes.push(daText(
                'This quarter is still open — figures will keep changing until it ends.',
                'Kvartalet er stadig åbent — tallene ændrer sig indtil det slutter.'));
        }
        var drafts = (Number(card.draft_income) || 0) + (Number(card.draft_expense) || 0);
        if (drafts > 0) {
            notes.push(daText(
                drafts + ' unbooked draft' + (drafts === 1 ? '' : 's') + ' not yet counted — book them for the real figure.',
                drafts + ' ikke-bogført' + (drafts === 1 ? ' kladde' : 'e kladder') + ' tælles ikke med endnu — bogfør dem for det rigtige tal.'));
        }
        if (!card.sales_count && !card.expense_count) {
            notes.push(daText(
                'No booked activity this quarter — a zero return may still be required.',
                'Ingen bogført aktivitet i kvartalet — en nul-angivelse kan stadig være påkrævet.'));
        }
        notes.forEach(function (n) {
            var el = document.createElement('div');
            el.className = 'moms-note';
            setIconText(el, 'triangle-alert', n);
            wrap.appendChild(el);
        });

        // Footer: this is an estimate to help you file, not a filed figure.
        var foot = document.createElement('div');
        foot.className = 'moms-foot';
        foot.textContent = daText(
            'An estimate to help you file in TastSelv Erhverv — Kachow is your bookkeeping assistant, not the system of record.',
            'Et estimat der hjælper dig med at angive i TastSelv Erhverv — Kachow er din bogføringsassistent, ikke det officielle system.');
        wrap.appendChild(foot);
    }

    // ---- Cash position (kind: cash) — expected bank balance + free-to-spend ----
    // "How much should be in my account." Interactive: log/delete manual movements
    // (moms payments, fees, deposits) in place via /api/cash.php.
    var CASH_CAT_LABELS = {
        moms:    { en: 'Moms payment', da: 'Momsbetaling' },
        tax:     { en: 'Tax payment',  da: 'Skattebetaling' },
        fee:     { en: 'Bank fee',     da: 'Bankgebyr' },
        deposit: { en: 'Money in',     da: 'Indskud' },
        other:   { en: 'Other',        da: 'Andet' }
    };
    function cashCatLabel(c) { var m = CASH_CAT_LABELS[c] || CASH_CAT_LABELS.other; return daText(m.en, m.da); }

    function renderCash(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card cash-card';
        drawCash(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function cashPost(wrap, body) {
        fetch('/api/cash.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawCash(wrap, j.card); })
            .catch(function () {});
    }

    function drawCash(wrap, card) {
        wrap.innerHTML = '';
        var cur = card.currency || 'DKK';
        var reserve = card.reserve || {};
        var mIn = card.money_in || {}, mOut = card.money_out || {};

        var head = document.createElement('div');
        head.className = 'books-head';
        var title = document.createElement('div');
        title.className = 'books-title';
        title.textContent = daText('Cash position', 'Likviditet');
        head.appendChild(title);
        wrap.appendChild(head);

        // Two heroes: expected bank balance, and free-to-spend after the reserve.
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
        heroes.appendChild(hero(daText('Expected balance', 'Forventet saldo'), card.expected, 'is-expected',
            daText('what the bank should show', 'hvad banken bør vise')));
        var free = Number(card.free_to_spend) || 0;
        heroes.appendChild(hero(daText('Free to spend', 'Frit at bruge'), free, free < 0 ? 'is-negative' : 'is-free',
            daText('after moms + tax set aside', 'efter moms + skat er hensat')));
        wrap.appendChild(heroes);

        // Reserve note (why free < expected).
        var res = document.createElement('div');
        res.className = 'cash-reserve';
        setIconText(res, 'lock', daText('Set aside since the start: ', 'Hensat siden start: ') + fmtMoney(reserve.total, cur)
            + ' (' + daText('moms ', 'moms ') + fmtMoney(reserve.moms, cur)
            + ' + ' + daText('tax ', 'skat ') + fmtMoney(reserve.tax, cur) + ', ' + (reserve.pct || 0) + '%)');
        wrap.appendChild(res);

        // Expected moms refund SKAT owes you (not yet in the balance) — shown so it's not
        // forgotten, with the "free once it lands" figure.
        var refund = Number(card.refund_expected) || 0;
        if (refund > 0) {
            var rf = document.createElement('div');
            rf.className = 'cash-refund';
            setIconText(rf, 'repeat', daText('SKAT owes you ', 'SKAT skylder dig ') + fmtMoney(refund, cur)
                + daText(' (moms refund, not yet received) → ', ' (momsrefusion, ikke modtaget endnu) → ')
                + fmtMoney(card.free_incl_refund, cur) + daText(' free once paid', ' frit når det er betalt'));
            wrap.appendChild(rf);
        }

        // In / out breakdown.
        var flow = document.createElement('div');
        flow.className = 'cash-flow';
        function flowCol(titleTxt, cls, rows, total) {
            var col = document.createElement('div'); col.className = 'cash-col ' + cls;
            var h = document.createElement('div'); h.className = 'cash-col-head';
            h.textContent = titleTxt + '  ' + fmtMoney(total, cur);
            col.appendChild(h);
            rows.forEach(function (r) {
                if (!r[1]) return;
                var line = document.createElement('div'); line.className = 'cash-col-row';
                var l = document.createElement('span'); l.textContent = r[0];
                var v = document.createElement('span'); v.className = 'books-amt'; v.textContent = fmtMoney(r[1], cur);
                line.appendChild(l); line.appendChild(v); col.appendChild(line);
            });
            return col;
        }
        flow.appendChild(flowCol(daText('Money in', 'Ind'), 'cash-in', [
            [daText('Invoices paid', 'Fakturaer betalt'), mIn.invoices_paid],
            [daText('Other in', 'Andet ind'), mIn.other]
        ], mIn.total));
        flow.appendChild(flowCol(daText('Money out', 'Ud'), 'cash-out', [
            [daText('Expenses', 'Udgifter'), mOut.expenses],
            [daText('Owner draws', 'Hævninger'), mOut.draws],
            [daText('Moms / other', 'Moms / andet'), mOut.other]
        ], mOut.total));
        if (card.opening) {
            var op = document.createElement('div'); op.className = 'cash-opening';
            op.textContent = daText('Opening balance: ', 'Startsaldo: ') + fmtMoney(card.opening, cur);
            wrap.appendChild(op);
        }
        wrap.appendChild(flow);

        // Manual movements list (with delete) — moms payments, fees, deposits.
        var moves = card.movements || [];
        if (moves.length) {
            var mh = document.createElement('div'); mh.className = 'cash-moves-head';
            mh.textContent = daText('Logged movements', 'Registrerede bevægelser');
            wrap.appendChild(mh);
            var list = document.createElement('ul'); list.className = 'books-list';
            moves.forEach(function (it) {
                var li = document.createElement('li'); li.className = 'books-row';
                var left = document.createElement('div'); left.className = 'books-row-main';
                var sign = it.direction === 'in' ? '+' : '−';
                rowDateName(left, it.date, cashCatLabel(it.category) + (it.note ? ' · ' + it.note : ''));
                var amt = document.createElement('span');
                amt.className = 'books-amt cash-' + (it.direction === 'in' ? 'pos' : 'neg');
                amt.textContent = sign + ' ' + fmtMoney(it.amount, cur);
                var del = deleteButton(daText('Delete movement', 'Slet bevægelse'));
                del.className += ' books-row-del';
                del.addEventListener('click', function () {
                    if (!window.confirm(daText('Delete this movement?', 'Slet denne bevægelse?'))) return;
                    del.disabled = true;
                    cashPost(wrap, { action: 'delete', id: it.id });
                });
                li.appendChild(left); li.appendChild(amt); li.appendChild(del);
                list.appendChild(li);
            });
            wrap.appendChild(list);
        }

        // Inline "log a movement" form.
        var form = document.createElement('div');
        form.className = 'books-addform cash-addform';
        form.style.display = 'none';
        var dir = document.createElement('select'); dir.className = 'books-addinput';
        [['out', daText('Out', 'Ud')], ['in', daText('In', 'Ind')]].forEach(function (o) {
            var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; dir.appendChild(op);
        });
        var catSel = document.createElement('select'); catSel.className = 'books-addinput';
        (card.categories || ['moms', 'tax', 'fee', 'deposit', 'other']).forEach(function (c) {
            var op = document.createElement('option'); op.value = c; op.textContent = cashCatLabel(c); catSel.appendChild(op);
        });
        var amt2 = document.createElement('input'); amt2.type = 'number'; amt2.step = '0.01'; amt2.min = '0';
        amt2.className = 'books-addinput'; amt2.placeholder = daText('Amount (kr)', 'Beløb (kr)');
        var note2 = document.createElement('input'); note2.type = 'text'; note2.className = 'books-addinput';
        note2.placeholder = daText('Note (optional)', 'Note (valgfri)');
        var save = document.createElement('button'); save.type = 'button'; save.className = 'books-addsave';
        save.textContent = daText('Add', 'Tilføj');
        function submit() {
            var v = parseFloat(amt2.value);
            if (!(v > 0)) { amt2.focus(); return; }
            save.disabled = true;
            cashPost(wrap, { action: 'add', direction: dir.value, amount: v, category: catSel.value, note: note2.value || '' });
        }
        save.addEventListener('click', submit);
        amt2.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
        note2.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
        form.appendChild(dir); form.appendChild(catSel); form.appendChild(amt2); form.appendChild(note2); form.appendChild(save);

        var addBtn = document.createElement('button');
        addBtn.type = 'button'; addBtn.className = 'books-add cash-add';
        addBtn.textContent = '+ ' + daText('Log a movement', 'Registrér bevægelse');
        addBtn.addEventListener('click', function () {
            var show = form.style.display === 'none';
            form.style.display = show ? 'flex' : 'none';
            if (show) amt2.focus();
        });
        wrap.appendChild(addBtn);
        wrap.appendChild(form);

        var foot = document.createElement('div');
        foot.className = 'moms-foot';
        foot.textContent = daText(
            'Expected balance from paid invoices, expenses, draws and the movements you log — a cash estimate, not your live bank feed.',
            'Forventet saldo ud fra betalte fakturaer, udgifter, hævninger og de bevægelser du registrerer — et likviditetsestimat, ikke din live bankkonto.');
        wrap.appendChild(foot);
    }

    // ---- Profit & loss (kind: pl) — resultatopgørelse, ex-VAT ----
    function renderPl(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card pl-card';
        drawPl(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function plFetch(wrap, gran, offset) {
        fetch('/api/pl.php?granularity=' + encodeURIComponent(gran) + '&offset=' + (offset || 0), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawPl(wrap, j.card); })
            .catch(function () {});
    }

    function drawPl(wrap, card) {
        wrap.innerHTML = '';
        var cur = card.currency || 'DKK';

        // Header: title + granularity chips + prev/next period nav (mirrors the cockpit).
        var head = document.createElement('div');
        head.className = 'books-head';
        var title = document.createElement('div');
        title.className = 'books-title';
        title.textContent = daText('Profit & loss', 'Resultatopgørelse');
        head.appendChild(title);

        var controls = document.createElement('div');
        controls.className = 'books-controls';
        var grans = document.createElement('div');
        grans.className = 'books-periods';
        (card.granularities || []).forEach(function (g) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'books-period' + (g.key === card.granularity ? ' is-active' : '');
            b.textContent = g.label;
            b.addEventListener('click', function () { plFetch(wrap, g.key, 0); });
            grans.appendChild(b);
        });
        controls.appendChild(grans);
        var nav = document.createElement('div');
        nav.className = 'books-nav';
        if (card.granularity !== 'all') {
            var prev = document.createElement('button');
            prev.type = 'button'; prev.className = 'books-navbtn'; chevBtn(prev, -1);
            prev.setAttribute('aria-label', daText('Previous period', 'Forrige periode'));
            prev.addEventListener('click', function () { plFetch(wrap, card.granularity, (card.offset || 0) - 1); });
            var lbl = document.createElement('span'); lbl.className = 'books-navlabel'; lbl.textContent = card.period_label || '';
            var next = document.createElement('button');
            next.type = 'button'; next.className = 'books-navbtn'; chevBtn(next, 1);
            next.setAttribute('aria-label', daText('Next period', 'Næste periode'));
            next.disabled = !card.can_next;
            next.addEventListener('click', function () { if (card.can_next) plFetch(wrap, card.granularity, (card.offset || 0) + 1); });
            nav.appendChild(prev); nav.appendChild(lbl); nav.appendChild(next);
        } else {
            var allLbl = document.createElement('span'); allLbl.className = 'books-navlabel'; allLbl.textContent = card.period_label || '';
            nav.appendChild(allLbl);
        }
        controls.appendChild(nav);
        head.appendChild(controls);
        wrap.appendChild(head);

        // Statement rows.
        var stmt = document.createElement('div');
        stmt.className = 'pl-statement';
        function line(label, value, cls) {
            var row = document.createElement('div');
            row.className = 'pl-line' + (cls ? ' ' + cls : '');
            var l = document.createElement('span'); l.className = 'pl-line-label'; l.textContent = label;
            var v = document.createElement('span'); v.className = 'pl-line-val'; v.textContent = fmtMoney(value, cur);
            row.appendChild(l); row.appendChild(v);
            return row;
        }
        stmt.appendChild(line(daText('Revenue', 'Omsætning'), card.revenue, 'pl-revenue'));

        // Expenses, by category (indented), then a subtotal.
        var cats = card.expense_categories || [];
        if (cats.length) {
            var eh = document.createElement('div'); eh.className = 'pl-subhead';
            eh.textContent = daText('Expenses', 'Udgifter');
            stmt.appendChild(eh);
            cats.forEach(function (c) {
                stmt.appendChild(line('   ' + (c.category || 'Other') + ' (' + (c.count || 0) + ')', -c.ex, 'pl-cat'));
            });
        }
        stmt.appendChild(line(daText('Total expenses', 'Udgifter i alt'), -card.expenses, 'pl-expenses'));
        if (card.mileage) {
            stmt.appendChild(line(daText('Driving (business)', 'Kørsel (erhverv)'), -card.mileage, 'pl-cat'));
        }

        // Profit.
        stmt.appendChild(line(daText('Profit', 'Resultat'), card.profit, 'pl-profit ' + ((card.profit || 0) < 0 ? 'is-loss' : 'is-profit')));
        wrap.appendChild(stmt);

        // Desktop summary (hidden on a phone): profit, margin, after the tax reserve, and
        // where the money went — all from the numbers above, no extra data.
        var tr = card.tax_reserve || {};
        var side = document.createElement('div');
        side.className = 'pl-side';
        var rev = card.revenue || 0, profit = card.profit || 0;
        var margin = rev > 0 ? Math.round(profit / rev * 100) : null;
        side.innerHTML = '<div class="pl-kpis">'
            + '<div class="pl-kpi"><div class="pl-kpi-label">' + progEsc(daText('Profit', 'Resultat')) + '</div><div class="pl-kpi-val' + (profit < 0 ? ' is-loss' : '') + '">' + progEsc(fmtMoney(profit, cur)) + '</div></div>'
            + '<div class="pl-kpi"><div class="pl-kpi-label">' + progEsc(daText('Margin', 'Margin')) + '</div><div class="pl-kpi-val">' + (margin == null ? '—' : margin + '%') + '</div></div>'
            + '<div class="pl-kpi"><div class="pl-kpi-label">' + progEsc(daText('After tax reserve', 'Efter skattehensættelse')) + '</div><div class="pl-kpi-val">' + progEsc(fmtMoney(profit - (tr.amount || 0), cur)) + '</div></div>'
            + '</div>';
        var parts = (card.expense_categories || []).map(function (c) { return { label: c.category || 'Other', value: c.ex || 0 }; });
        if (card.mileage) parts.push({ label: daText('Driving (business)', 'Kørsel (erhverv)'), value: card.mileage });
        var costTotal = parts.reduce(function (a, b) { return a + b.value; }, 0);
        if (parts.length && costTotal > 0) {
            parts.sort(function (a, b) { return b.value - a.value; });
            var bars = '<div class="pl-bars-head">' + progEsc(daText('Where the costs went', 'Hvor udgifterne gik hen')) + '</div>';
            parts.forEach(function (x, i) {
                var pct = Math.round(x.value / costTotal * 100);
                bars += '<div class="wpb-row"><span class="wpb-name">' + progEsc(x.label) + '</span>'
                    + '<span class="wpb-track"><span class="wpb-fill" style="width:' + pct + '%;background:' + seriesColor(i) + '"></span></span>'
                    + '<span class="wpb-val">' + pct + '%</span></div>';
            });
            side.innerHTML += '<div class="pl-bars">' + bars + '</div>';
        }
        wrap.appendChild(side);

        // Tax reserve note.
        var note = document.createElement('div');
        note.className = 'pl-note';
        setIconText(note, 'lock', daText('Set aside for tax (est. ', 'Hensæt til skat (ca. ') + (tr.pct || 0) + '%): '
            + fmtMoney(tr.amount, cur));
        wrap.appendChild(note);

        var foot = document.createElement('div');
        foot.className = 'moms-foot';
        foot.textContent = daText(
            'Accrual, ex-VAT — booked income and confirmed expenses by their own date. An estimate, not a filed annual account.',
            'Periodiseret, ekskl. moms — bogført indtægt og bekræftede udgifter efter egen dato. Et estimat, ikke et indberettet årsregnskab.');
        wrap.appendChild(foot);
    }

