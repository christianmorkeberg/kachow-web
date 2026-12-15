    // ---- Income (invoices / revenue) — the income-side sibling of the receipt card ----

    function renderIncome(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card receipt-card income-card';
        buildIncome(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function buildIncome(wrap, card, onChange) {
        wrap.innerHTML = '';
        var booked = card.status === 'booked';

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = booked
            ? daText('Income booked ✓', 'Indtægt bogført ✓')
            : daText('New income — check & confirm', 'Ny indtægt — tjek & bekræft');
        wrap.appendChild(head);

        // The attached bilag (invoice). PDFs open in a new tab; images show a thumb.
        if (card.has_image && card.image_url) {
            if ((card.mime || '').indexOf('pdf') !== -1) {
                var pdfLink = document.createElement('a');
                pdfLink.className = 'income-bilag';
                pdfLink.href = card.image_url;
                pdfLink.target = '_blank';
                pdfLink.rel = 'noopener';
                setIconText(pdfLink, 'file-text', daText('View invoice (PDF)', 'Åbn faktura (PDF)'));
                wrap.appendChild(pdfLink);
            } else {
                var img = document.createElement('img');
                img.className = 'receipt-thumb';
                img.src = card.image_url;
                img.alt = 'invoice';
                img.addEventListener('click', function () { openLightbox(card.image_url); });
                wrap.appendChild(img);
            }
        }

        // Attach (or replace) the invoice file on an entry that already exists — e.g. one
        // created in chat, where the PDF only arrives afterwards.
        if (card.id) {
            var attach = document.createElement('button');
            attach.type = 'button';
            attach.className = 'ghost income-attach';
            setIconText(attach, 'file-plus', card.has_image
                ? daText('Replace invoice file', 'Erstat fakturafil')
                : daText('Attach invoice (PDF or photo)', 'Vedhæft faktura (PDF eller foto)'));
            attach.addEventListener('click', function () {
                pickFile('image/*,application/pdf', function (f) {
                    attach.disabled = true;
                    setIconText(attach, 'file-plus', daText('Uploading…', 'Uploader…'));
                    incomeAttachFile(card.id, f).then(function (j) {
                        if (j && j.card) {
                            buildIncome(wrap, j.card, onChange);
                            if (onChange) onChange(j.card);
                        } else {
                            attach.disabled = false;
                            setIconText(attach, 'file-plus', daText('Upload failed — try again',
                                                                    'Upload mislykkedes — prøv igen'));
                        }
                    });
                });
            });
            wrap.appendChild(attach);
            buildAttachments(wrap, 'income', card.id);   // extra files: the timesheet behind the invoice, a contract …
        }

        // Generated (private) invoice: a printable document link + the line items.
        if (card.invoice_url) {
            var docLink = document.createElement('a');
            docLink.className = 'income-bilag income-invoice-doc';
            docLink.href = card.invoice_url;
            docLink.target = '_blank';
            docLink.rel = 'noopener';
            setIconText(docLink, 'file-text', daText('Open / print invoice', 'Åbn / print faktura')
                + (card.doc_number ? ' · ' + card.doc_number : ''));
            wrap.appendChild(docLink);

            var lines = card.line_items || [];
            if (lines.length) {
                var ul = document.createElement('ul');
                ul.className = 'income-lines';
                lines.forEach(function (l) {
                    var li = document.createElement('li');
                    var d = document.createElement('span'); d.className = 'income-line-desc';
                    d.textContent = (l.qty && l.qty !== 1 ? l.qty + '× ' : '') + (l.description || '');
                    var a = document.createElement('span'); a.className = 'books-amt';
                    a.textContent = fmtMoney(l.amount, card.currency || 'DKK');
                    li.appendChild(d); li.appendChild(a); ul.appendChild(li);
                });
                wrap.appendChild(ul);
            }
        }

        var fields = document.createElement('div');
        fields.className = 'receipt-fields';
        var inputs = {};
        function field(label, key, type, value, options) {
            var row = document.createElement('label');
            row.className = 'receipt-field rf-' + key;
            var l = document.createElement('span');
            l.className = 'receipt-label';
            l.textContent = label;
            row.appendChild(l);
            var el;
            if (type === 'select') {
                el = document.createElement('select');
                (options || []).forEach(function (c) {
                    var o = document.createElement('option');
                    o.value = c; o.textContent = c;
                    if (c === value) o.selected = true;
                    el.appendChild(o);
                });
            } else {
                el = document.createElement('input');
                el.type = type;
                if (value !== null && value !== undefined) el.value = value;
                if (type === 'number') { el.step = '0.01'; el.inputMode = 'decimal'; }
            }
            el.disabled = booked;
            row.appendChild(el);
            fields.appendChild(row);
            inputs[key] = el;
        }

        var curOpts = ['DKK', 'EUR', 'USD', 'GBP', 'SEK', 'NOK', 'CHF'];
        if (card.currency && curOpts.indexOf(card.currency) === -1) curOpts.unshift(card.currency);

        field(daText('Customer', 'Kunde'), 'customer', 'text', card.customer);
        field(daText('Invoice no.', 'Fakturanr.'), 'doc_number', 'text', card.doc_number);
        field(daText('Date', 'Dato'), 'date', 'date', card.date);
        field(daText('Amount (ex moms)', 'Beløb (ekskl. moms)'), 'amount_ex_vat', 'number', card.ex != null ? card.ex : '');
        field(daText('Moms (25%)', 'Moms (25%)'), 'vat', 'number', card.vat != null ? card.vat : '');
        field(daText('Total (incl. moms)', 'Total (inkl. moms)'), 'total', 'number', card.total != null ? card.total : '');
        field(daText('Currency', 'Valuta'), 'currency', 'select', card.currency || 'DKK', curOpts);
        field(daText('Category', 'Kategori'), 'category', 'select', card.category, card.categories);
        field(daText('Note', 'Note'), 'note', 'text', card.note);
        wrap.appendChild(fields);

        function num(v) { return parseFloat(String(v).replace(',', '.')); }
        function round2(n) { return Math.round(n * 100) / 100; }

        // Live moms derivation (DKK 25%): the three amounts stay consistent as the user
        // edits, without forcing them to do the arithmetic. Editing one recomputes the others.
        var vatable = (inputs.currency.value === 'DKK');
        function fromTotal() {
            var t = num(inputs.total.value);
            if (isNaN(t)) return;
            var v = vatable ? round2(t / 5) : 0;
            inputs.vat.value = v;
            inputs.amount_ex_vat.value = round2(t - v);
        }
        function fromEx() {
            var ex = num(inputs.amount_ex_vat.value);
            if (isNaN(ex)) return;
            var v = vatable ? round2(ex * 0.25) : 0;
            inputs.vat.value = v;
            inputs.total.value = round2(ex + v);
        }
        function fromVat() {
            var ex = num(inputs.amount_ex_vat.value);
            var v = num(inputs.vat.value);
            if (isNaN(ex) || isNaN(v)) return;
            inputs.total.value = round2(ex + v);
        }

        // ---- Booked entry: the payment date is directly editable (set / change / clear,
        // freely backdatable), plus the invoice document/mark-paid controls. ----
        if (booked) {
            var payRow = document.createElement('div');
            payRow.className = 'receipt-field income-paid';
            var pLabel = document.createElement('span');
            pLabel.className = 'receipt-label';
            pLabel.textContent = daText('Payment date', 'Betalingsdato');
            var pWrap = document.createElement('span');
            pWrap.className = 'income-paid-controls';
            var pDate = document.createElement('input');
            pDate.type = 'date';
            pDate.value = card.paid_at || '';
            var pBtn = document.createElement('button');
            pBtn.type = 'button'; pBtn.className = 'receipt-confirm income-pay-btn';
            pBtn.textContent = card.paid ? daText('Update', 'Opdatér') : daText('Mark paid', 'Markér betalt');
            pWrap.appendChild(pDate);
            pWrap.appendChild(pBtn);
            if (card.paid) {
                var unpaidBtn = document.createElement('button');
                unpaidBtn.type = 'button'; unpaidBtn.className = 'mileage-link';
                unpaidBtn.textContent = daText('mark unpaid', 'markér ubetalt');
                pWrap.appendChild(unpaidBtn);
                unpaidBtn.addEventListener('click', function () {
                    incomeAction({ action: 'update', id: card.id, paid_at: '' }).then(function (res) {
                        if (res && res.card) { if (onChange) onChange(); else buildIncome(wrap, res.card); }
                    });
                });
            }
            payRow.appendChild(pLabel);
            payRow.appendChild(pWrap);
            wrap.appendChild(payRow);
            pBtn.addEventListener('click', function () {
                pBtn.disabled = true;
                var d = pDate.value || new Date().toISOString().slice(0, 10);
                incomeAction({ action: 'mark_paid', id: card.id, date: d }).then(function (res) {
                    if (res && res.card) { if (onChange) onChange(); else buildIncome(wrap, res.card); }
                    else pBtn.disabled = false;
                }).catch(function () { pBtn.disabled = false; });
            });

            // Delete a booked entry (soft-delete: trailed in the audit log, like expenses).
            var delRow = document.createElement('div');
            delRow.className = 'receipt-actions';
            var delBtn = document.createElement('button');
            delBtn.type = 'button'; delBtn.className = 'receipt-discard';
            delBtn.textContent = daText('Delete', 'Slet');
            delRow.appendChild(delBtn);
            wrap.appendChild(delRow);
            delBtn.addEventListener('click', function () {
                if (!window.confirm(daText('Delete this income entry?', 'Slet denne indtægt?'))) return;
                delBtn.disabled = true;
                incomeAction({ action: 'discard', id: card.id }).then(function (res) {
                    if (res && res.deleted) { if (onChange) onChange(); else wrap.remove(); }
                    else delBtn.disabled = false;
                }).catch(function () { delBtn.disabled = false; });
            });
            return;
        }

        // ---- Draft entry: "Paid" toggle (records/clears the date on confirm). ----
        var paidRow = document.createElement('label');
        paidRow.className = 'receipt-field income-paid';
        var paidLabel = document.createElement('span');
        paidLabel.className = 'receipt-label';
        paidLabel.textContent = daText('Paid', 'Betalt');
        var paidWrap = document.createElement('span');
        paidWrap.className = 'income-paid-controls';
        var paidChk = document.createElement('input');
        paidChk.type = 'checkbox';
        paidChk.checked = !!card.paid;
        var paidDate = document.createElement('input');
        paidDate.type = 'date';
        paidDate.value = card.paid_at || card.date || '';
        paidDate.hidden = !paidChk.checked;
        paidWrap.appendChild(paidChk);
        paidWrap.appendChild(paidDate);
        paidRow.appendChild(paidLabel);
        paidRow.appendChild(paidWrap);
        wrap.appendChild(paidRow);
        paidChk.addEventListener('change', function () { paidDate.hidden = !paidChk.checked; });

        inputs.total.addEventListener('input', fromTotal);
        inputs.amount_ex_vat.addEventListener('input', fromEx);
        inputs.vat.addEventListener('input', fromVat);
        inputs.currency.addEventListener('change', function () { vatable = (inputs.currency.value === 'DKK'); });

        var actions = document.createElement('div');
        actions.className = 'receipt-actions';
        var confirmBtn = document.createElement('button');
        confirmBtn.type = 'button'; confirmBtn.className = 'receipt-confirm';
        confirmBtn.textContent = daText('Confirm', 'Bekræft');
        var discardBtn = document.createElement('button');
        discardBtn.type = 'button'; discardBtn.className = 'receipt-discard';
        discardBtn.textContent = daText('Discard', 'Kassér');
        actions.appendChild(confirmBtn);
        actions.appendChild(discardBtn);
        wrap.appendChild(actions);

        confirmBtn.addEventListener('click', function () {
            confirmBtn.disabled = true; discardBtn.disabled = true;
            var body = { action: 'confirm', id: card.id };
            Object.keys(inputs).forEach(function (k) { body[k] = inputs[k].value; });
            body.paid_at = paidChk.checked ? (paidDate.value || body.date) : '';
            incomeAction(body).then(function (res) {
                if (res && res.card) { if (onChange) onChange(); else buildIncome(wrap, res.card); }
                else { confirmBtn.disabled = false; discardBtn.disabled = false; }
            }).catch(function () { confirmBtn.disabled = false; discardBtn.disabled = false; });
        });
        discardBtn.addEventListener('click', function () {
            if (!window.confirm(daText('Discard this income entry?', 'Kassér denne indtægt?'))) return;
            incomeAction({ action: 'discard', id: card.id }).then(function (res) {
                if (res && res.deleted) { if (onChange) onChange(); else wrap.remove(); }
            }).catch(function () {});
        });
    }

    function incomeAction(body) {
        return fetch('/api/income.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body),
        }).then(function (r) { return r.json(); });
    }

    // Income summary for a period — read-only (net / moms / gross per currency,
    // outstanding invoices, per-customer breakdown). Mirrors the expenses summary.
    // ---- Bookkeeping cockpit (kind: bookkeeping) — a modular dashboard ----
    // Composed of KPI tiles + income/expense/draw modules, with overview→detail drill-in
    // and period switching. Interactive on its own via /api/books.php (no chat turn).
    // Re-draws mutate the same container in place, so it works in the card panel or the
    // message stream (the panel-redirect only applies on the first render).

    function renderBooks(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card books';
        drawBooksOverview(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function booksFetch(wrap, gran, offset) {
        fetch('/api/books.php?granularity=' + encodeURIComponent(gran) + '&offset=' + (offset || 0), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawBooksOverview(wrap, j.card); })
            .catch(function () {});
    }

    function booksEntry(wrap, id, backGran, backOffset) {
        fetch('/api/books.php?action=entry&id=' + id, { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawBooksIncomeDetail(wrap, j.card, backGran, backOffset); })
            .catch(function () {});
    }

    function booksExpenseEntry(wrap, id, backGran, backOffset) {
        fetch('/api/books.php?action=expense&id=' + id, { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawBooksExpenseDetail(wrap, j.card, backGran, backOffset); })
            .catch(function () {});
    }

    function booksTile(label, value, sub, tone, help) {
        var t = document.createElement('div');
        t.className = 'books-kpi' + (tone ? ' books-kpi-' + tone : '');
        if (help) t.title = help;
        var l = document.createElement('div'); l.className = 'books-kpi-label'; l.textContent = label;
        var v = document.createElement('div'); v.className = 'books-kpi-val'; v.textContent = value;
        t.appendChild(l); t.appendChild(v);
        if (sub) { var s = document.createElement('div'); s.className = 'books-kpi-sub'; s.textContent = sub; t.appendChild(s); }
        return t;
    }

    function drawBooksOverview(wrap, card) {
        wrap.innerHTML = '';
        var cur = card.currency || 'DKK';
        var k = card.kpis || {};

        // Header: title, granularity chips, and prev/next period navigation.
        var head = document.createElement('div');
        head.className = 'books-head';
        var title = document.createElement('div');
        title.className = 'books-title';
        title.textContent = daText('Books', 'Regnskab');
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
            b.addEventListener('click', function () { booksFetch(wrap, g.key, 0); });
            grans.appendChild(b);
        });
        controls.appendChild(grans);

        // Prev ‹ [period] › next — paging back through periods (hidden for "All").
        var nav = document.createElement('div');
        nav.className = 'books-nav';
        if (card.granularity !== 'all') {
            var prev = document.createElement('button');
            prev.type = 'button'; prev.className = 'books-navbtn'; chevBtn(prev, -1);
            prev.setAttribute('aria-label', daText('Previous period', 'Forrige periode'));
            prev.addEventListener('click', function () { booksFetch(wrap, card.granularity, (card.offset || 0) - 1); });
            var lbl = document.createElement('span');
            lbl.className = 'books-navlabel'; lbl.textContent = card.period_label || '';
            var next = document.createElement('button');
            next.type = 'button'; next.className = 'books-navbtn'; chevBtn(next, 1);
            next.setAttribute('aria-label', daText('Next period', 'Næste periode'));
            next.disabled = !card.can_next;
            next.addEventListener('click', function () { if (card.can_next) booksFetch(wrap, card.granularity, (card.offset || 0) + 1); });
            nav.appendChild(prev); nav.appendChild(lbl); nav.appendChild(next);
        } else {
            var allLbl = document.createElement('span');
            allLbl.className = 'books-navlabel'; allLbl.textContent = card.period_label || '';
            nav.appendChild(allLbl);
        }
        controls.appendChild(nav);
        head.appendChild(controls);
        wrap.appendChild(head);

        // KPI tiles.
        var kpis = document.createElement('div');
        kpis.className = 'books-kpis';
        var reserve = k.reserve || {};
        var momsTone = (k.net_moms || 0) > 0 ? 'warn' : 'ok';
        var momsSub  = (k.net_moms || 0) >= 0
            ? daText('to pay · salgs − købs', 'at betale · salgs − købs')
            : daText('to reclaim', 'til gode');
        kpis.appendChild(booksTile(daText('Revenue', 'Omsætning'), fmtMoney(k.revenue, cur), daText('ex. moms', 'ekskl. moms'), null,
            daText('Invoiced in the period, excluding moms (booked invoices only).', 'Faktureret i perioden, ekskl. moms (kun bogførte fakturaer).')));
        kpis.appendChild(booksTile(daText('Net moms', 'Moms (netto)'), fmtMoney(k.net_moms, cur), momsSub, momsTone,
            daText('Sales moms on your invoices minus purchase moms on your receipts. Positive = you owe SKAT. See the Moms card for the quarter and deadline.', 'Salgsmoms på dine fakturaer minus købsmoms på dine bilag. Positiv = du skylder SKAT. Se Moms-kortet for kvartal og frist.')));
        kpis.appendChild(booksTile(daText('Expenses', 'Udgifter'), fmtMoney(k.expenses, cur), daText('incl. moms', 'inkl. moms'), null,
            daText('Confirmed expenses including moms, as on the receipts. The profit and the P&L card use them excluding moms.', 'Bekræftede udgifter inkl. moms, som på bilagene. Overskud og Resultat-kortet bruger dem ekskl. moms.')));
        kpis.appendChild(booksTile(daText('Outstanding', 'Udestående'), fmtMoney(k.outstanding, cur), daText('unpaid invoices', 'ubetalte fakturaer'), null,
            daText('Booked invoices in this period that you have not marked as paid yet (incl. moms).', 'Bogførte fakturaer i perioden, som du endnu ikke har markeret betalt (inkl. moms).')));
        kpis.appendChild(booksTile(daText('Reserve', 'Hensæt'), fmtMoney(reserve.total, cur),
            daText('moms ', 'moms ') + fmtMoney(reserve.moms, cur) + ' + ' + daText('tax ', 'skat ') + fmtMoney(reserve.tax, cur) + ' (' + (reserve.pct || 0) + '%) · ' + daText('this period', 'denne periode'), 'accent',
            daText('What to set aside from this period: the moms you owe plus an estimate of tax on the profit. Only this period — the Cash card shows the total since you started.', 'Hvad du bør lægge til side for denne periode: moms du skylder plus et skøn over skat af overskuddet. Kun denne periode — Likviditet viser det samlede beløb siden start.')));
        wrap.appendChild(kpis);

        // A profit strap line under the tiles.
        var strap = document.createElement('div');
        strap.className = 'books-strap';
        strap.textContent = daText('Profit (revenue − expenses): ', 'Overskud (omsætning − udgifter): ') + fmtMoney(k.profit, cur);
        wrap.appendChild(strap);

        // Modules grid.
        var grid = document.createElement('div');
        grid.className = 'books-modules';
        grid.appendChild(booksIncomeModule(wrap, card, cur));
        grid.appendChild(booksExpenseModule(wrap, card, cur));
        grid.appendChild(booksDrawModule(wrap, card, cur));
        wrap.appendChild(grid);
    }

    function booksModule(titleText, onAdd) {
        var m = document.createElement('div');
        m.className = 'books-module';
        var h = document.createElement('div');
        h.className = 'books-module-head';
        var t = document.createElement('span');
        t.className = 'books-module-title';
        t.textContent = titleText;
        h.appendChild(t);
        if (onAdd) {
            var add = document.createElement('button');
            add.type = 'button';
            add.className = 'books-add';
            add.textContent = '+ ' + daText('Add', 'Tilføj');
            add.title = daText('Add an entry', 'Tilføj en post');
            add.addEventListener('click', onAdd);
            h.appendChild(add);
        }
        m.appendChild(h);
        return m;
    }

    // A small popover under the "+ Add" button offering manual entry vs a photo/PDF read.
    function booksAddChoice(btn, onManual, onPhoto) {
        var head = btn.parentNode;
        var open = head.querySelector('.books-addmenu');
        if (open) { open.remove(); return; }   // toggle off
        var menu = document.createElement('div');
        menu.className = 'books-addmenu';
        function item(label, fn, iconName) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'books-addmenu-item';
            setIconText(b, iconName, label);
            b.addEventListener('click', function () { menu.remove(); fn(); });
            return b;
        }
        menu.appendChild(item(daText('Enter manually', 'Indtast manuelt'), onManual, 'pencil-line'));
        menu.appendChild(item(daText('Photo / PDF', 'Foto / PDF'), onPhoto, 'camera'));
        head.appendChild(menu);
        // Dismiss on the next outside click.
        setTimeout(function () {
            document.addEventListener('click', function off(ev) {
                if (!menu.contains(ev.target) && ev.target !== btn) { menu.remove(); document.removeEventListener('click', off); }
            });
        }, 0);
    }

    // Ephemeral hidden <input type=file> → callback with the chosen file (no DOM left behind).
    function pickFile(accept, cb) {
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = accept; inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.addEventListener('change', function () {
            var f = inp.files && inp.files[0];
            document.body.removeChild(inp);
            if (f) cb(f);
        });
        inp.click();
    }

    // A "reading…" placeholder shown in the card while Gemini parses an uploaded bilag.
    function booksReadingState(wrap, label) {
        wrap.innerHTML = '';
        var body = document.createElement('div');
        body.className = 'books-detail-body books-reading';
        setIconText(body, 'hourglass', label);
        wrap.appendChild(body);
    }

    // Photo/PDF invoice → income-upload.php reads it → open the draft in the cockpit editor.
    function booksUploadIncome(wrap, card, file) {
        booksReadingState(wrap, daText('Reading the invoice…', 'Læser fakturaen…'));
        var fd = new FormData(); fd.append('invoice', file);
        fetch('/api/income-upload.php', { method: 'POST', credentials: 'same-origin', body: fd })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (j && j.card) drawBooksIncomeDetail(wrap, j.card, card.granularity, card.offset);
                else booksFetch(wrap, card.granularity, card.offset);
            })
            .catch(function () { booksFetch(wrap, card.granularity, card.offset); });
    }

    // Photo/PDF receipt → receipt-upload.php reads it → open the draft in the cockpit editor.
    function booksUploadExpense(wrap, card, file) {
        booksReadingState(wrap, daText('Reading the receipt…', 'Læser kvitteringen…'));
        var fd = new FormData(); fd.append('photo', file);
        fetch('/api/receipt-upload.php', { method: 'POST', credentials: 'same-origin', body: fd })
            .then(function (r) { return r.json(); })
            .then(function (j) {
                if (j && j.card) drawBooksExpenseDetail(wrap, j.card, card.granularity, card.offset);
                else booksFetch(wrap, card.granularity, card.offset);
            })
            .catch(function () { booksFetch(wrap, card.granularity, card.offset); });
    }

    // Attach a file to an EXISTING income entry (income_id → the endpoint links it instead
    // of creating a new draft, and does not re-read the amounts).
    function incomeAttachFile(id, file) {
        var fd = new FormData();
        fd.append('invoice', file);
        fd.append('income_id', String(id));
        return fetch('/api/income-upload.php', { method: 'POST', credentials: 'same-origin', body: fd })
            .then(function (r) { return r.json(); })
            .catch(function () { return null; });
    }

    // "+ Add" from the Income module: make a blank draft and open the income editor
    // (customer / amount / VAT / date) — Confirm books it and the cockpit auto-refreshes.
    function booksAddIncome(wrap, card) {
        fetch('/api/income.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'create' })
        })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawBooksIncomeDetail(wrap, j.card, card.granularity, card.offset); })
            .catch(function () {});
    }

    // "+ Add" from the Expenses module: blank draft receipt → the expense editor.
    function booksAddExpense(wrap, card) {
        fetch('/api/receipt.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'create' })
        })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) drawBooksExpenseDetail(wrap, j.card, card.granularity, card.offset); })
            .catch(function () {});
    }

    function booksIncomeModule(wrap, card, cur) {
        var inc = card.income || {};
        var counts = inc.counts || {};
        var m = booksModule(daText('Income', 'Indtægt'), function (e) {
            booksAddChoice(e.currentTarget,
                function () { booksAddIncome(wrap, card); },
                function () { pickFile('image/*,application/pdf', function (f) { booksUploadIncome(wrap, card, f); }); });
        });

        var chips = document.createElement('div');
        chips.className = 'books-chips';
        [['draft', daText('Drafts', 'Kladder')], ['booked', daText('Booked', 'Bogført')],
         ['unpaid', daText('Unpaid', 'Ubetalt')], ['paid', daText('Paid', 'Betalt')]].forEach(function (c) {
            var chip = document.createElement('span');
            chip.className = 'books-chip books-chip-' + c[0];
            chip.textContent = c[1] + ' ' + (counts[c[0]] || 0);
            chips.appendChild(chip);
        });
        m.appendChild(chips);

        var list = document.createElement('ul');
        list.className = 'books-list';
        (inc.items || []).forEach(function (it) {
            var li = document.createElement('li');
            li.className = 'books-row books-row-click';
            li.title = daText('Open', 'Åbn');
            var left = document.createElement('div'); left.className = 'books-row-main';
            rowDateName(left, it.date, it.customer || it.doc_number || '—');
            var badge = document.createElement('span');
            var state = it.status === 'draft' ? 'draft' : (it.paid ? 'paid' : 'unpaid');
            badge.className = 'books-badge books-badge-' + state;
            badge.textContent = state === 'draft' ? daText('draft', 'kladde')
                : (state === 'paid' ? daText('paid', 'betalt') : daText('unpaid', 'ubetalt'));
            var amt = document.createElement('span'); amt.className = 'books-amt'; amt.textContent = fmtMoney(it.total, it.currency || cur);
            left.appendChild(badge);
            li.appendChild(left); li.appendChild(amt);
            li.addEventListener('click', function () { booksEntry(wrap, it.id, card.granularity, card.offset); });
            list.appendChild(li);
        });
        if (!(inc.items || []).length) list.appendChild(booksEmptyRow(daText('No income yet.', 'Ingen indtægt endnu.')));
        m.appendChild(list);
        return m;
    }

    function booksExpenseModule(wrap, card, cur) {
        var exp = card.expenses || {};
        var m = booksModule(daText('Expenses', 'Udgifter'), function (e) {
            booksAddChoice(e.currentTarget,
                function () { booksAddExpense(wrap, card); },
                function () { pickFile('image/*,application/pdf', function (f) { booksUploadExpense(wrap, card, f); }); });
        });
        var tot = document.createElement('div');
        tot.className = 'books-module-total';
        tot.textContent = fmtMoney(exp.total, cur) + '  ·  ' + daText('moms ', 'moms ') + fmtMoney(exp.vat, cur);
        m.appendChild(tot);
        var owed = (exp.udlaeg_owed || {});
        if ((owed.total || 0) > 0) {
            var u = document.createElement('button');
            u.type = 'button';
            u.className = 'books-note books-note-link';
            u.title = daText('Show the full list', 'Vis hele listen');
            u.textContent = daText('Owed to you (paid privately): ', 'Udlæg du har til gode: ') + fmtMoney(owed.total, cur) + ' (' + (owed.count || 0) + ')'; trailChev(u);
            u.addEventListener('click', function () { openUdlaeg(); });
            m.appendChild(u);
        }
        var list = document.createElement('ul');
        list.className = 'books-list';
        (exp.items || []).forEach(function (it) {
            var li = document.createElement('li'); li.className = 'books-row books-row-click';
            li.title = daText('Open', 'Åbn');
            var left = document.createElement('div'); left.className = 'books-row-main';
            rowDateName(left, it.date, it.vendor || '—');
            udlaegTag(left, it);
            var amt = document.createElement('span'); amt.className = 'books-amt'; amt.textContent = fmtMoney(it.total, it.currency || cur);
            li.appendChild(left); li.appendChild(amt);
            li.addEventListener('click', function () { booksExpenseEntry(wrap, it.id, card.granularity, card.offset); });
            list.appendChild(li);
        });
        if (!(exp.items || []).length) list.appendChild(booksEmptyRow(daText('No expenses yet.', 'Ingen udgifter endnu.')));
        m.appendChild(list);
        return m;
    }

    function booksDrawModule(wrap, card, cur) {
        var dr = card.draws || {};
        // Draws have no draft/confirm editor, so "+ Add" reveals a small inline form.
        var m = booksModule(daText('Owner draws', 'Hævninger'), function () { toggleForm(); });
        var tot = document.createElement('div');
        tot.className = 'books-module-total';
        tot.textContent = fmtMoney(dr.total, cur) + '  ·  ' + (dr.count || 0) + ' ' + daText('draws', 'hævninger');
        m.appendChild(tot);

        // Inline add form (hidden until "+ Add"): amount + optional note → records at once.
        var form = document.createElement('div');
        form.className = 'books-addform';
        form.style.display = 'none';
        var amt = document.createElement('input');
        amt.type = 'number'; amt.step = '0.01'; amt.min = '0';
        amt.className = 'books-addinput';
        amt.placeholder = daText('Amount (kr)', 'Beløb (kr)');
        var note = document.createElement('input');
        note.type = 'text'; note.className = 'books-addinput';
        note.placeholder = daText('Note (optional)', 'Note (valgfri)');
        var save = document.createElement('button');
        save.type = 'button'; save.className = 'books-addsave';
        save.textContent = daText('Add', 'Tilføj');
        function submit() {
            var v = parseFloat(amt.value);
            if (!(v > 0)) { amt.focus(); return; }
            save.disabled = true;
            fetch('/api/draws.php', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'create', amount: v, note: note.value || '' })
            })
                .then(function (r) { return r.json(); })
                .then(function () { booksFetch(wrap, card.granularity, card.offset); })
                .catch(function () { save.disabled = false; });
        }
        save.addEventListener('click', submit);
        amt.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
        note.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
        form.appendChild(amt); form.appendChild(note); form.appendChild(save);
        m.appendChild(form);
        function toggleForm() {
            var show = form.style.display === 'none';
            form.style.display = show ? 'flex' : 'none';
            if (show) amt.focus();
        }

        var list = document.createElement('ul');
        list.className = 'books-list';
        (dr.items || []).forEach(function (it) {
            var li = document.createElement('li'); li.className = 'books-row books-row-draw';
            var left = document.createElement('div'); left.className = 'books-row-main';
            rowDateName(left, it.date, it.note || '');
            var amt = document.createElement('span'); amt.className = 'books-amt'; amt.textContent = fmtMoney(it.amount, it.currency || cur);
            var del = deleteButton(daText('Delete draw', 'Slet hævning'));
            del.className += ' books-row-del';
            del.addEventListener('click', function () {
                if (!window.confirm(daText('Delete this drawing?', 'Slet denne hævning?'))) return;
                del.disabled = true;
                fetch('/api/draws.php', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'discard', id: it.id })
                })
                    .then(function (r) { return r.json(); })
                    .then(function () { booksFetch(wrap, card.granularity, card.offset); })
                    .catch(function () { del.disabled = false; });
            });
            li.appendChild(left); li.appendChild(amt); li.appendChild(del);
            list.appendChild(li);
        });
        if (!(dr.items || []).length) list.appendChild(booksEmptyRow(daText('No draws yet.', 'Ingen hævninger endnu.')));
        m.appendChild(list);
        return m;
    }

    function booksEmptyRow(text) {
        var li = document.createElement('li');
        li.className = 'books-row books-empty';
        li.textContent = text;
        return li;
    }

    // Drill-in: one income entry as its full editable card, with a back link to the overview.
    function drawBooksIncomeDetail(wrap, entryCard, backGran, backOffset) {
        wrap.innerHTML = '';
        var bar = document.createElement('div');
        bar.className = 'books-detail-bar';
        var back = document.createElement('button');
        back.type = 'button'; back.className = 'books-back';
        back.textContent = daText('← Back to books', '← Tilbage til regnskab');
        back.addEventListener('click', function () { booksFetch(wrap, backGran, backOffset); });
        bar.appendChild(back);
        wrap.appendChild(bar);
        var body = document.createElement('div');
        body.className = 'books-detail-body';
        wrap.appendChild(body);
        // onChange: any edit/confirm/paid/delete auto-refreshes the cockpit (and returns
        // to the updated overview) so the KPIs and lists reflect the change immediately.
        buildIncome(body, entryCard, function () { booksFetch(wrap, backGran, backOffset); });
    }

    // Drill-in: one expense as its full editable receipt card, with a back link.
    function drawBooksExpenseDetail(wrap, receiptCard, backGran, backOffset) {
        wrap.innerHTML = '';
        var bar = document.createElement('div');
        bar.className = 'books-detail-bar';
        var back = document.createElement('button');
        back.type = 'button'; back.className = 'books-back';
        back.textContent = daText('← Back to books', '← Tilbage til regnskab');
        back.addEventListener('click', function () { booksFetch(wrap, backGran, backOffset); });
        bar.appendChild(back);
        wrap.appendChild(bar);
        var body = document.createElement('div');
        body.className = 'books-detail-body';
        wrap.appendChild(body);
        // onChange: confirm/delete auto-refreshes the cockpit back to the updated overview.
        buildReceipt(body, receiptCard, function () { booksFetch(wrap, backGran, backOffset); });
    }

