    // Render an interactive checklist card. Supports workout plans (days of
    // exercises → /api/workout-plan.php) and shopping lists (items → /api/shopping-list.php).
    function renderCard(card) {
        if (!card || !card.kind) return;

        // Calendar agenda is display-only (read from Google), so it has its own renderer.
        if (card.kind === 'recruiter') { renderRecruiter(card); return; }
        if (card.kind === 'calendar_month') { renderCalendarMonth(card); return; }
        if (card.kind === 'weather') { renderWeather(card); return; }
        if (card.kind === 'work_hours') { renderWorkHours(card); return; }
        if (card.kind === 'receipt') { renderReceipt(card); return; }
        if (card.kind === 'expenses') { renderExpenses(card); return; }
        if (card.kind === 'income') { renderIncome(card); return; }
        if (card.kind === 'bookkeeping') { renderBooks(card); return; }
        if (card.kind === 'moms') { renderMoms(card); return; }
        if (card.kind === 'cash') { renderCash(card); return; }
        if (card.kind === 'pl') { renderPl(card); return; }
        if (card.kind === 'mileage') { renderMileage(card); return; }
        if (card.kind === 'location_day' || card.kind === 'places') { renderLocation(card); return; }
        if (card.kind === 'work_log') { renderWorkLog(card); return; }
        if (card.kind === 'notice') { renderNotice(card); return; }
        if (card.kind === 'email_list') { renderEmailList(card); return; }
        if (card.kind === 'email') { renderEmail(card); return; }
        if (card.kind === 'email_draft') { renderEmailDraft(card); return; }
        if (card.kind === 'cycle') { renderCycle(card); return; }
        if (card.kind === 'progression') { renderProgression(card); return; }
        if (card.kind === 'work_chart') { renderWorkChart(card); return; }
        if (card.kind === 'chart') { renderChart(card); return; }
        if (card.kind === 'power_prices') { renderPowerPrices(card); return; }
        if (card.kind === 'plug_power') { renderPlugPower(card); return; }
        if (card.kind === 'plug_profile') { renderPlugProfile(card); return; }
        if (card.kind === 'feedback') { renderFeedback(card); return; }
        if (card.kind === 'dev_ideas') { renderDevIdeas(card); return; }
        if (card.kind === 'scheduled_tasks') { renderScheduledTasks(card); return; }
        if (card.kind === 'settings') { renderSettings(card); return; }
        if (card.kind === 'appearance') { renderAppearance(card); return; }
        if (card.kind === 'home_cards') { renderHomeCards(card); return; }
        if (card.kind === 'home') { renderHome(card); return; }
        if (card.kind === 'training_program') { renderTrainingProgram(card); return; }
        if (card.kind === 'shopping_list') { renderShopping(card); return; }
        if (card.kind === 'lists') { renderLists(card); return; }
        if (card.kind === 'train') { renderTrain(card); return; }
        if (card.kind === 'reminders') { renderReminders(card); return; }
        if (card.kind === 'loan_pack') { renderLoanPack(card); return; }
        if (card.kind === 'workout_timer') { renderWorkoutTimer(card); return; }
        if (card.kind === 'export_preview') { renderExportPreview(card); return; }

        let sections, endpoint, doneKey;
        if (card.kind === 'workout_plan') {
            endpoint = '/api/workout-plan.php';
            doneKey = 'done';
            sections = (card.days || []).map(function (d) {
                return {
                    head: d.weekday + ' · ' + d.date + (d.plan_title ? ' — ' + d.plan_title : ''),
                    items: d.items || [],
                };
            });
        } else {
            return;
        }

        clearEmptyHint();
        const wrap = document.createElement('div');
        wrap.className = 'plan-card';

        if (card.title) {
            const h = document.createElement('div');
            h.className = 'plan-card-title';
            h.textContent = card.title + (typeof card.remaining === 'number' ? ' · ' + card.remaining + ' left' : '');
            wrap.appendChild(h);
        }
        // Someone else's plan (shared with you): say whose, and keep it look-only below.
        if (card.person && card.person.name) {
            const who = document.createElement('div');
            who.className = 'prog-shared';
            who.textContent = daText('shared by ', 'delt af ') + card.person.name;
            wrap.appendChild(who);
        }

        sections.forEach(function (sec) {
            const secEl = document.createElement('div');
            secEl.className = 'plan-day';
            if (sec.head) {
                const head = document.createElement('div');
                head.className = 'plan-day-head';
                head.textContent = sec.head;
                secEl.appendChild(head);
            }
            if (!sec.items.length) {
                const empty = document.createElement('div');
                empty.className = 'plan-empty';
                empty.textContent = 'Nothing here yet.';
                secEl.appendChild(empty);
            } else {
                const ul = document.createElement('ul');
                ul.className = 'plan-items';
                sec.items.forEach(function (it) {
                    const li = document.createElement('li');
                    if (it.done) li.classList.add('done');
                    const span = document.createElement('span');
                    span.textContent = capFirst(it.label);
                    if (card.readonly) {
                        // A connected person's plan: look, don't tick — it is theirs to change.
                        li.classList.add('ro');
                        const mark = document.createElement('span');
                        mark.className = 'plan-ro-mark';
                        mark.textContent = it.done ? '✓' : '○';
                        mark.setAttribute('aria-label', it.done ? daText('done', 'gjort') : daText('not done yet', 'ikke gjort endnu'));
                        li.appendChild(mark);
                        li.appendChild(span);
                    } else {
                        const label = document.createElement('label');
                        const cb = document.createElement('input');
                        cb.type = 'checkbox';
                        cb.checked = !!it.done;
                        cb.addEventListener('change', function () { toggleCardItem(cb, it.id, endpoint, doneKey); });
                        label.appendChild(cb);
                        label.appendChild(span);
                        li.appendChild(label);
                    }
                    ul.appendChild(li);
                });
                secEl.appendChild(ul);
            }
            wrap.appendChild(secEl);
        });

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // Bilingual helper for small card-UI strings (picks from the device language).
    function daText(en, da) {
        return (navigator.language || '').toLowerCase().indexOf('da') === 0 ? da : en;
    }

    // Shopping list: only OPEN items show by default; recently-ticked items (kept ~24h
    // server-side, then purged) hide behind a reveal toggle; and you can add items right
    // on the card without chatting. The card rebuilds in place after each change — ticking
    // an item moves it into the hidden section, adding appends it.
    function renderShopping(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card shopping-card';
        buildShopping(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function buildShopping(wrap, card) {
        wrap.innerHTML = '';
        var items = card.items || [];
        var open = items.filter(function (it) { return !it.done; });
        var checked = items.filter(function (it) { return it.done; });

        var head = document.createElement('div');
        head.className = 'shop-head';
        var h = document.createElement('div');
        h.className = 'plan-card-title';
        h.textContent = (card.title || 'Shopping list') + (open.length ? ' · ' + open.length + ' left' : '');
        head.appendChild(h);
        var allLists = document.createElement('button');
        allLists.type = 'button';
        allLists.className = 'sched-btn';
        allLists.textContent = ''; allLists.insertAdjacentHTML('beforeend', icon('chevron-left', 'ic-lead')); allLists.appendChild(document.createTextNode(daText('Lists', 'Lister')));
        allLists.title = daText('All lists — create, rename, delete', 'Alle lister — opret, omdøb, slet');
        allLists.addEventListener('click', openListsCard);
        head.appendChild(allLists);
        // Grouped by category ↔ one flat list, saved per list (older cards without the field get no switch).
        if (card.list_id && (card.grouping === 'auto' || card.grouping === 'none')) {
            var grouped = card.grouping === 'auto';
            var gt = document.createElement('button');
            gt.type = 'button';
            gt.className = 'shop-group-toggle' + (grouped ? ' on' : '');
            gt.setAttribute('role', 'switch');
            gt.setAttribute('aria-checked', grouped ? 'true' : 'false');
            gt.title = daText('Group items by category', 'Grupper varer efter kategori');
            gt.innerHTML = '<span class="sgt-track"><span class="sgt-knob"></span></span>';
            gt.appendChild(document.createTextNode(daText('Grouped', 'Grupperet')));
            gt.addEventListener('click', function () {
                shopPost({ action: 'grouping', list_id: card.list_id, grouping: grouped ? 'none' : 'auto' }, wrap, false);
            });
            head.appendChild(gt);
        }
        wrap.appendChild(head);

        if (!open.length) {
            var empty = document.createElement('div');
            empty.className = 'plan-empty';
            empty.textContent = daText('Nothing on the list.', 'Intet på listen.');
            wrap.appendChild(empty);
        } else {
            // Grouped by supermarket aisle (server-side categories, store-walk order). A list
            // that lands in a single group — or an old card without groups — stays flat.
            var groups = (card.groups || []).filter(function (g) {
                return open.some(function (it) { return it.category === g.key; });
            });
            if (groups.length > 1) {
                // Each aisle is one section, so a wide desktop panel can flow them into
                // columns without splitting a group (on a phone they simply stack).
                var secs = document.createElement('div');
                secs.className = 'shop-secs';
                groups.forEach(function (g) {
                    var sec = document.createElement('div');
                    sec.className = 'shop-sec';
                    var gh = document.createElement('div');
                    gh.className = 'shop-group';
                    setIconText(gh, g.icon, daText(g.en, g.da));
                    sec.appendChild(gh);
                    var gul = document.createElement('ul');
                    gul.className = 'plan-items';
                    open.filter(function (it) { return it.category === g.key; })
                        .forEach(function (it) { gul.appendChild(shoppingLi(it, wrap, card)); });
                    sec.appendChild(gul);
                    secs.appendChild(sec);
                });
                wrap.appendChild(secs);
            } else {
                var ul = document.createElement('ul');
                ul.className = 'plan-items';
                open.forEach(function (it) { ul.appendChild(shoppingLi(it, wrap, card)); });
                wrap.appendChild(ul);
            }
        }

        // Add-item row — type + Enter/＋, no chat round-trip.
        var form = document.createElement('form');
        form.className = 'shop-add';
        var inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'shop-add-input';
        inp.placeholder = daText('Add an item…', 'Tilføj en vare…');
        inp.autocomplete = 'off';
        var addBtn = document.createElement('button');
        addBtn.type = 'submit';
        addBtn.className = 'shop-add-btn';
        addBtn.setAttribute('aria-label', daText('Add', 'Tilføj'));
        addBtn.textContent = '＋';
        form.appendChild(inp);
        form.appendChild(addBtn);
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var val = inp.value.trim();
            if (!val) return;
            inp.value = '';
            shopPost({ action: 'add', list_id: card.list_id, item: val }, wrap, true);
        });
        wrap.appendChild(form);

        // Recently-ticked items, hidden behind a reveal toggle (recoverable ~24h).
        if (checked.length) {
            var det = document.createElement('details');
            det.className = 'shop-checked';
            var sum = document.createElement('summary');
            sum.textContent = daText('Show ' + checked.length + ' recently ticked',
                'Vis ' + checked.length + ' krydset af for nylig');
            det.appendChild(sum);
            var cul = document.createElement('ul');
            cul.className = 'plan-items';
            checked.forEach(function (it) { cul.appendChild(shoppingLi(it, wrap, card)); });
            det.appendChild(cul);
            var clr = document.createElement('button');
            clr.type = 'button';
            clr.className = 'sched-btn';
            clr.textContent = daText('Clear ticked', 'Ryd afkrydsede');
            clr.addEventListener('click', function () { shopPost({ action: 'clear_checked', list_id: card.list_id }, wrap, false); });
            det.appendChild(clr);
            wrap.appendChild(det);
        }
    }

    function shoppingLi(it, wrap, card) {
        var li = document.createElement('li');
        if (it.done) li.classList.add('done');
        var label = document.createElement('label');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!it.done;
        cb.addEventListener('change', function () { shopPost({ item_id: it.id, checked: cb.checked }, wrap, false); });
        var span = document.createElement('span');
        span.textContent = capFirst(it.label);
        label.appendChild(cb);
        label.appendChild(span);
        li.appendChild(label);
        // Edit the text / delete the item right on the card.
        var ed = document.createElement('button');
        ed.type = 'button';
        ed.className = 'shop-item-btn';
        ed.title = daText('Edit', 'Redigér');
        ed.setAttribute('aria-label', daText('Edit', 'Redigér'));
        ed.textContent = '✎';
        ed.addEventListener('click', function () {
            var inp = document.createElement('input');
            inp.type = 'text';
            inp.className = 'shop-add-input';
            inp.value = it.label;
            li.replaceChildren(inp);
            inp.focus();
            var done = false;
            function save() {
                if (done) return;
                done = true;
                var v = inp.value.trim();
                if (v && v !== it.label) shopPost({ action: 'rename_item', item_id: it.id, item: v }, wrap, false);
                else buildShopping(wrap, card);
            }
            inp.addEventListener('blur', save);
            inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { done = true; buildShopping(wrap, card); } });
        });
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'shop-item-btn';
        del.title = daText('Delete', 'Slet');
        del.setAttribute('aria-label', daText('Delete', 'Slet'));
        del.textContent = '✕';
        del.addEventListener('click', function () { shopPost({ action: 'delete_item', item_id: it.id }, wrap, false); });
        li.appendChild(ed);
        li.appendChild(del);
        return li;
    }


