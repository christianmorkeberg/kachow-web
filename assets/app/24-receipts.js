    // Expense/receipt card: editable draft with a single Confirm, or a saved view.
    function renderReceipt(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card receipt-card';
        buildReceipt(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // Extra files on an income or expense entry (a timesheet behind an invoice, a contract, a spreadsheet …) — next to, not instead of, its invoice/receipt file.
    function buildAttachments(parent, kind, id) {
        if (!id) return;
        var box = document.createElement('div');
        box.className = 'att-box';
        var head = document.createElement('div');
        head.className = 'att-head';
        head.textContent = daText('Attachments', 'Vedhæftninger');
        box.appendChild(head);
        var list = document.createElement('ul');
        list.className = 'att-list';
        box.appendChild(list);
        var add = document.createElement('button');
        add.type = 'button';
        add.className = 'ghost att-add';
        add.title = daText('A timesheet, contract, spreadsheet …', 'En timeseddel, kontrakt, regneark …');
        setIconText(add, 'paperclip', daText('Add file', 'Tilføj fil'));
        box.appendChild(add);

        function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
        function draw(items) {
            list.innerHTML = '';
            (items || []).forEach(function (a) {
                var li = document.createElement('li');
                var link = document.createElement('a');
                link.href = '/api/attachments.php?id=' + a.id;
                link.target = '_blank'; link.rel = 'noopener';
                setIconText(link, /^image\//.test(a.mime) ? 'image' : 'file-text', a.name);
                li.appendChild(link);
                var meta = document.createElement('span'); meta.className = 'att-size'; meta.textContent = size(a.size);
                li.appendChild(meta);
                var x = document.createElement('button');
                x.type = 'button'; x.className = 'att-x'; x.textContent = '×';
                x.setAttribute('aria-label', daText('Remove', 'Fjern')); x.title = daText('Remove', 'Fjern');
                x.addEventListener('click', function () {
                    if (!window.confirm(daText('Remove this file?', 'Fjern denne fil?'))) return;
                    fetch('/api/attachments.php', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', id: a.id }) })
                        .then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok) draw(j.items); else toast((j && j.error) || daText('Could not remove it.', 'Kunne ikke fjerne den.')); })
                        .catch(function () { toast(daText('Network error.', 'Netværksfejl.')); });
                });
                li.appendChild(x);
                list.appendChild(li);
            });
        }
        add.addEventListener('click', function () {
            pickFile('.pdf,.jpg,.jpeg,.png,.webp,.heic,.csv,.txt,.xlsx,.xls,.docx,.doc,.ods,.odt,image/*,application/pdf', function (f) {
                add.disabled = true;
                setIconText(add, 'paperclip', daText('Uploading…', 'Uploader…'));
                var fd = new FormData(); fd.append('kind', kind); fd.append('entry_id', String(id)); fd.append('file', f);
                fetch('/api/attachments.php', { method: 'POST', credentials: 'same-origin', body: fd })
                    .then(function (r) { return r.json(); })
                    .then(function (j) {
                        if (j && j.ok) draw(j.items); else toast((j && j.error) || daText('Upload failed — try again', 'Upload mislykkedes — prøv igen'));
                    }).catch(function () { toast(daText('Upload failed — try again', 'Upload mislykkedes — prøv igen')); })
                    .then(function () { add.disabled = false; setIconText(add, 'paperclip', daText('Add file', 'Tilføj fil')); });
            });
        });
        parent.appendChild(box);
        fetch('/api/attachments.php?kind=' + encodeURIComponent(kind) + '&entry_id=' + encodeURIComponent(id), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok) draw(j.items); }).catch(function () { /* the add button still works */ });
    }

    function buildReceipt(wrap, card, onChange) {
        wrap.innerHTML = '';
        var confirmed = card.status === 'confirmed';

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = confirmed ? 'Expense saved ✓' : 'New expense — check & confirm';
        wrap.appendChild(head);

        if (card.image_url) {
            var img = document.createElement('img');
            img.className = 'receipt-thumb';
            img.src = card.image_url;
            img.alt = 'receipt';
            img.addEventListener('click', function () { openLightbox(card.image_url); });
            wrap.appendChild(img);
        }

        if (card.id) buildAttachments(wrap, 'expense', card.id);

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
            el.disabled = confirmed;
            row.appendChild(el);
            fields.appendChild(row);
            inputs[key] = el;
        }

        // Currency options — common ones, plus whatever was read (so a mis-read value
        // is still selectable/correctable rather than lost).
        var curOpts = ['DKK', 'EUR', 'USD', 'GBP', 'SEK', 'NOK', 'CHF'];
        if (card.currency && curOpts.indexOf(card.currency) === -1) curOpts.unshift(card.currency);

        field('Vendor', 'vendor', 'text', card.vendor);
        field('Date', 'date', 'date', card.date);
        field('Total', 'total', 'number', card.total != null ? card.total : '');
        field('Currency', 'currency', 'select', card.currency || 'DKK', curOpts);
        field('VAT / moms', 'vat', 'number', card.vat != null ? card.vat : '');
        field('Category', 'category', 'select', card.category, card.categories);
        field('Note', 'note', 'text', card.note);
        wrap.appendChild(fields);

        function num(v) { return parseFloat(String(v).replace(',', '.')); }
        function round2(n) { return Math.round(n * 100) / 100; }

        // Editable line items: the AI can misread a description/amount, or miss a line
        // entirely — so the user can edit each field, remove a bad row, or add a missing
        // one. Total & VAT follow the items' sum automatically (VAT keeps its effective
        // rate) UNTIL the user edits Total/VAT by hand, which "unlinks" them — for the odd
        // receipt whose lines don't sum to the printed total (deposit, discount, fee).
        // The list is saved on Confirm.
        var lineItems = (card.line_items || []).map(function (li) {
            return {
                description: li.description || '',
                qty: (li.qty != null ? li.qty : null),
                amount: (li.amount != null ? li.amount : null),
            };
        });

        // Effective VAT rate, derived once, so we can preserve it when the total changes.
        var vatRate = null;
        (function () {
            var t = num(inputs.total.value), v = num(inputs.vat.value);
            if (!isNaN(t) && t > 0 && !isNaN(v) && v > 0) vatRate = v / t;
        })();

        function itemsSum() {
            return lineItems.reduce(function (s, li) {
                var a = (li.amount == null) ? 0 : li.amount;
                return s + (isNaN(a) ? 0 : a);
            }, 0);
        }

        // Total tracks the items' sum only while "linked". Start linked when there are
        // items and their sum already matches the read total (so we never clobber a good
        // total that includes a fee/deposit the lines don't itemise).
        var totalLinked = (function () {
            if (!lineItems.length) return false;
            var t = num(inputs.total.value);
            return !isNaN(t) && Math.abs(round2(itemsSum()) - t) < 0.01;
        })();

        var itemsWrap = document.createElement('div');
        itemsWrap.className = 'receipt-items';
        wrap.appendChild(itemsWrap);
        var sumEl = null, mismatchEl = null;

        function refreshItemsInfo() {
            if (sumEl) sumEl.textContent = 'Sum ' + fmtMoney(round2(itemsSum()), card.currency || 'DKK');
            if (mismatchEl) {
                var t = num(inputs.total.value);
                var diff = !isNaN(t) && Math.abs(round2(itemsSum()) - t) >= 0.01;
                mismatchEl.hidden = !(diff && lineItems.length && !totalLinked);
            }
        }

        function syncTotals() {
            if (totalLinked) {
                var sum = round2(itemsSum());
                inputs.total.value = sum;
                if (vatRate != null) inputs.vat.value = round2(sum * vatRate);
                checkVat();
            }
            refreshItemsInfo();
        }

        function renderItems() {
            itemsWrap.innerHTML = '';
            sumEl = null; mismatchEl = null;
            if (!lineItems.length && confirmed) { itemsWrap.hidden = true; return; }
            itemsWrap.hidden = false;

            var head = document.createElement('div');
            head.className = 'receipt-items-head';
            var lbl = document.createElement('span');
            lbl.textContent = 'Items';
            sumEl = document.createElement('span');
            sumEl.className = 'receipt-items-sum';
            head.appendChild(lbl);
            head.appendChild(sumEl);
            itemsWrap.appendChild(head);

            lineItems.forEach(function (li, idx) {
                var row = document.createElement('div');
                row.className = 'receipt-item' + (confirmed ? ' is-confirmed' : '');

                if (confirmed) {
                    var name = document.createElement('span');
                    name.className = 'receipt-item-name';
                    var q = (li.qty != null && li.qty !== 1) ? (li.qty + '× ') : '';
                    name.textContent = q + (li.description || '');
                    var amt = document.createElement('span');
                    amt.className = 'receipt-item-amt';
                    amt.textContent = li.amount != null ? fmtMoney(li.amount, card.currency || 'DKK') : '';
                    row.appendChild(name);
                    row.appendChild(amt);
                } else {
                    var desc = document.createElement('input');
                    desc.type = 'text'; desc.className = 'receipt-item-desc';
                    desc.placeholder = 'Item'; desc.value = li.description || '';
                    desc.addEventListener('input', function () { lineItems[idx].description = desc.value; });

                    var qtyIn = document.createElement('input');
                    qtyIn.type = 'number'; qtyIn.className = 'receipt-item-qty';
                    qtyIn.step = 'any'; qtyIn.inputMode = 'decimal'; qtyIn.title = 'Qty';
                    qtyIn.value = (li.qty != null ? li.qty : '');
                    qtyIn.addEventListener('input', function () {
                        var q = num(qtyIn.value); lineItems[idx].qty = isNaN(q) ? null : q;
                    });

                    var amtIn = document.createElement('input');
                    amtIn.type = 'number'; amtIn.className = 'receipt-item-amt-in';
                    amtIn.step = '0.01'; amtIn.inputMode = 'decimal'; amtIn.title = 'Amount';
                    amtIn.value = (li.amount != null ? li.amount : '');
                    amtIn.addEventListener('input', function () {
                        var a = num(amtIn.value); lineItems[idx].amount = isNaN(a) ? null : a; syncTotals();
                    });

                    var rm = document.createElement('button');
                    rm.type = 'button'; rm.className = 'receipt-item-rm';
                    rm.title = 'Remove line'; rm.setAttribute('aria-label', 'Remove line'); rm.textContent = '×';
                    rm.addEventListener('click', function () {
                        lineItems.splice(idx, 1); renderItems(); syncTotals();
                    });

                    row.appendChild(desc); row.appendChild(qtyIn); row.appendChild(amtIn); row.appendChild(rm);
                }
                itemsWrap.appendChild(row);
            });

            if (!confirmed) {
                mismatchEl = document.createElement('div');
                mismatchEl.className = 'receipt-items-mismatch';
                mismatchEl.hidden = true;
                var mText = document.createElement('span');
                mText.textContent = 'Items don’t add up to the total. ';
                var mLink = document.createElement('button');
                mLink.type = 'button'; mLink.className = 'receipt-items-relink'; mLink.textContent = 'Use items sum';
                mLink.addEventListener('click', function () { totalLinked = true; syncTotals(); });
                mismatchEl.appendChild(mText); mismatchEl.appendChild(mLink);
                itemsWrap.appendChild(mismatchEl);

                var add = document.createElement('button');
                add.type = 'button'; add.className = 'receipt-add-line'; add.textContent = '+ Add line';
                add.addEventListener('click', function () {
                    lineItems.push({ description: '', qty: null, amount: null });
                    renderItems();
                    var descs = itemsWrap.querySelectorAll('.receipt-item-desc');
                    if (descs.length) descs[descs.length - 1].focus();
                });
                itemsWrap.appendChild(add);
            }

            refreshItemsInfo();
        }
        renderItems();

        // Possible-duplicate note (non-blocking) — same vendor/date/amount exists.
        if (card.duplicate) {
            var dup = document.createElement('div');
            dup.className = 'receipt-dup-hint';
            dup.textContent = 'Possible duplicate — you already logged '
                + (card.duplicate.vendor || 'this') + ' on ' + (card.duplicate.date || '')
                + (card.duplicate.confirmed ? '' : ' (a draft)') + '.';
            dup.insertBefore(iconEl('triangle-alert', 'ic-lead'), dup.firstChild);
            wrap.appendChild(dup);
        }

        // Danish moms is 25% → VAT on a gross total should be total × 0.20. Just
        // state it when it doesn't match (never blocks saving); updates live.
        var vatHint = document.createElement('div');
        vatHint.className = 'receipt-vat-hint';
        vatHint.hidden = true;
        wrap.appendChild(vatHint);

        function checkVat() {
            var cur = inputs.currency ? inputs.currency.value : (card.currency || 'DKK');
            var total = num(inputs.total.value);
            var vat = num(inputs.vat.value);
            // 25% moms is a Danish (DKK) rule — only check then.
            if (cur !== 'DKK' || !(total > 0) || isNaN(vat)) { vatHint.hidden = true; return; }
            var expected = total * 0.20;
            if (Math.abs(vat - expected) > 1) {
                vatHint.hidden = false;
                vatHint.textContent = 'VAT isn\'t 25% — 25% of this total would be '
                    + fmtMoney(expected, cur) + '.';
                vatHint.insertBefore(iconEl('triangle-alert', 'ic-lead'), vatHint.firstChild);
            } else {
                vatHint.hidden = true;
            }
        }
        checkVat();

        // A booked/confirmed expense stays deletable (corrections, test cleanup) — the
        // delete is trailed server-side. No edit fields, just a Delete action.
        if (confirmed) {
            var cactions = document.createElement('div');
            cactions.className = 'receipt-actions';
            var delOnly = document.createElement('button');
            delOnly.type = 'button'; delOnly.className = 'receipt-discard'; delOnly.textContent = 'Delete';
            cactions.appendChild(delOnly);
            wrap.appendChild(cactions);
            delOnly.addEventListener('click', function () {
                if (!window.confirm('Delete this expense?')) return;
                delOnly.disabled = true;
                receiptAction({ action: 'discard', id: card.id }).then(function (res) {
                    if (res && res.deleted) { if (onChange) onChange(); else wrap.remove(); }
                    else delOnly.disabled = false;
                }).catch(function () { delOnly.disabled = false; });
            });
            return;
        }

        // Editing Total/VAT by hand takes manual control (unlinks from the items sum).
        inputs.total.addEventListener('input', function () {
            totalLinked = false;
            // Re-derive the VAT rate from the hand-typed total so future line edits keep it.
            var t = num(inputs.total.value), v = num(inputs.vat.value);
            vatRate = (!isNaN(t) && t > 0 && !isNaN(v) && v > 0) ? v / t : vatRate;
            checkVat(); refreshItemsInfo();
        });
        inputs.vat.addEventListener('input', function () {
            totalLinked = false;
            var t = num(inputs.total.value), v = num(inputs.vat.value);
            vatRate = (!isNaN(t) && t > 0 && !isNaN(v) && v > 0) ? v / t : vatRate;
            checkVat();
        });
        if (inputs.currency) inputs.currency.addEventListener('change', checkVat);

        var actions = document.createElement('div');
        actions.className = 'receipt-actions';
        var confirmBtn = document.createElement('button');
        confirmBtn.type = 'button'; confirmBtn.className = 'receipt-confirm'; confirmBtn.textContent = 'Confirm';
        var discardBtn = document.createElement('button');
        discardBtn.type = 'button'; discardBtn.className = 'receipt-discard'; discardBtn.textContent = 'Discard';
        actions.appendChild(confirmBtn);
        actions.appendChild(discardBtn);
        wrap.appendChild(actions);

        confirmBtn.addEventListener('click', function () {
            confirmBtn.disabled = true; discardBtn.disabled = true;
            var body = { action: 'confirm', id: card.id };
            Object.keys(inputs).forEach(function (k) { body[k] = inputs[k].value; });
            body.line_items = lineItems;
            receiptAction(body).then(function (res) {
                if (res && res.card) { if (onChange) onChange(); else buildReceipt(wrap, res.card); }
                else { confirmBtn.disabled = false; discardBtn.disabled = false; }
            }).catch(function () { confirmBtn.disabled = false; discardBtn.disabled = false; });
        });
        discardBtn.addEventListener('click', function () {
            if (!window.confirm('Discard this expense?')) return;
            receiptAction({ action: 'discard', id: card.id }).then(function (res) {
                if (res && res.deleted) { if (onChange) onChange(); else wrap.remove(); }
            }).catch(function () {});
        });
    }

    function receiptAction(body) {
        return fetch('/api/receipt.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body),
        }).then(function (r) { return r.json(); });
    }

