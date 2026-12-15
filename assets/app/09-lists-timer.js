    // ---- Lists: every list of the household; create, rename and delete here, tap one to open it (the shopping_list card) ----
    function openListsCard() {
        fetch('/api/shopping-list.php?all=1', { credentials: 'same-origin' }).then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) presentCard(j.card, 'open'); else toast((j && j.error) || daText('Could not open that.', 'Kunne ikke åbne den.')); })
            .catch(function () { toast(daText('Could not open that.', 'Kunne ikke åbne den.')); });
    }
    function openListByName(name) {
        fetch('/api/shopping-list.php?list=' + encodeURIComponent(name), { credentials: 'same-origin' }).then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.card) presentCard(j.card, 'open'); else toast((j && j.error) || daText('Could not open that.', 'Kunne ikke åbne den.')); })
            .catch(function () { toast(daText('Could not open that.', 'Kunne ikke åbne den.')); });
    }
    function renderLists(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card lists-card';
        buildLists(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }
    function listsPost(body, wrap) {
        wrap.classList.add('loading');
        return fetch('/api/shopping-list.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (res) {
                wrap.classList.remove('loading');
                if (res.ok && res.j && res.j.card) {
                    if (panelCard && panelCard.kind === 'lists') panelCard = res.j.card;
                    buildLists(wrap, res.j.card);
                } else {
                    toast((res.j && res.j.error) || daText('That did not work.', 'Det virkede ikke.'));
                }
            })
            .catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
    }
    function buildLists(wrap, card) {
        wrap.innerHTML = '';
        var head = document.createElement('div');
        head.className = 'shop-head';
        var h = document.createElement('div');
        h.className = 'plan-card-title';
        h.textContent = daText('Lists', 'Lister');
        head.appendChild(h);
        wrap.appendChild(head);
        var lists = card.lists || [];
        if (!lists.length) {
            var empty = document.createElement('div');
            empty.className = 'plan-empty';
            empty.textContent = daText('No lists yet — create the first one below.', 'Ingen lister endnu — opret den første herunder.');
            wrap.appendChild(empty);
        }
        var ul = document.createElement('ul');
        ul.className = 'plan-items lists-rows';
        lists.forEach(function (l) {
            var li = document.createElement('li');
            li.className = 'lists-row';
            var open = document.createElement('button');
            open.type = 'button';
            open.className = 'lists-open';
            var nm = document.createElement('span');
            nm.className = 'lists-name';
            nm.textContent = l.name;
            var ct = document.createElement('span');
            ct.className = 'lists-count';
            ct.textContent = l.remaining + (l.total > l.remaining ? ' / ' + l.total : '') + ' ' + daText('left', 'tilbage');
            open.appendChild(nm);
            open.appendChild(ct);
            open.addEventListener('click', function () { openListByName(l.name); });
            li.appendChild(open);
            var ren = document.createElement('button');
            ren.type = 'button';
            ren.className = 'shop-item-btn';
            ren.title = daText('Rename', 'Omdøb');
            ren.setAttribute('aria-label', daText('Rename', 'Omdøb'));
            ren.textContent = '✎';
            ren.addEventListener('click', function () {
                var inp = document.createElement('input');
                inp.type = 'text';
                inp.className = 'shop-add-input';
                inp.value = l.name;
                li.replaceChildren(inp);
                inp.focus();
                inp.select();
                var done = false;
                function save() {
                    if (done) return;
                    done = true;
                    var v = inp.value.trim();
                    if (v && v !== l.name) listsPost({ action: 'rename_list', list_id: l.id, name: v }, wrap);
                    else buildLists(wrap, card);
                }
                inp.addEventListener('blur', save);
                inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { done = true; buildLists(wrap, card); } });
            });
            var del = document.createElement('button');
            del.type = 'button';
            del.className = 'shop-item-btn';
            del.title = daText('Delete', 'Slet');
            del.setAttribute('aria-label', daText('Delete', 'Slet'));
            del.textContent = '🗑';
            del.addEventListener('click', function () {
                // Two taps: the first turns the button into a question, so a list full of items is never lost by a slip.
                if (del.getAttribute('data-sure') !== '1') {
                    del.setAttribute('data-sure', '1');
                    del.textContent = daText('Delete?', 'Slet?');
                    del.classList.add('is-sure');
                    setTimeout(function () { if (del.isConnected) { del.removeAttribute('data-sure'); del.textContent = '🗑'; del.classList.remove('is-sure'); } }, 4000);
                    return;
                }
                listsPost({ action: 'delete_list', list_id: l.id }, wrap);
            });
            li.appendChild(ren);
            li.appendChild(del);
            ul.appendChild(li);
        });
        wrap.appendChild(ul);
        var form = document.createElement('form');
        form.className = 'shop-add';
        var inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'shop-add-input';
        inp.placeholder = daText('New list…', 'Ny liste…');
        inp.autocomplete = 'off';
        var addBtn = document.createElement('button');
        addBtn.type = 'submit';
        addBtn.className = 'shop-add-btn';
        addBtn.setAttribute('aria-label', daText('Create list', 'Opret liste'));
        addBtn.textContent = '＋';
        form.appendChild(inp);
        form.appendChild(addBtn);
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var v = inp.value.trim();
            if (!v) return;
            inp.value = '';
            listsPost({ action: 'create_list', name: v }, wrap);
        });
        wrap.appendChild(form);
    }

    function shopPost(body, wrap, refocus) {
        wrap.classList.add('loading');
        return fetch('/api/shopping-list.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); }).then(function (res) {
            wrap.classList.remove('loading');
            if (res && res.card) {
                buildShopping(wrap, res.card);
                // Keep the panel's (and rail's) copy current, e.g. after flipping the grouping switch.
                if (panelCard && panelCard.kind === 'shopping_list' && panelCard.list_id === res.card.list_id) {
                    panelCard = res.card;
                    railRecents.forEach(function (r) { if (r.kind === 'shopping_list') r.card = res.card; });
                }
                if (panelKind === 'shopping_list' && cardPanelSub) {
                    var openN = (res.card.items || []).filter(function (i) { return !i.done; }).length;
                    cardPanelSub.textContent = openN + (openN === 1 ? ' item' : ' items');
                }
                if (refocus) {
                    var ni = wrap.querySelector('.shop-add-input');
                    if (ni) ni.focus();
                }
            }
        }).catch(function () { wrap.classList.remove('loading'); });
    }

    // Workout timer (EMOM / timer / stopwatch): the engine and UI live in assets/workout-timer.js; a running session survives this card being redrawn.
    function renderWorkoutTimer(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card wt-host';
        if (card.back === 'train') {
            var back = document.createElement('button');
            back.type = 'button';
            back.className = 'tr-back';
            back.innerHTML = icon('chevron-left');
            back.appendChild(document.createTextNode(daText('Train', 'Træning')));
            back.addEventListener('click', function () { openHomeCard('train'); });
            wrap.appendChild(back);
            var inner = document.createElement('div');
            wrap.appendChild(inner);
            if (window.WorkoutTimer) window.WorkoutTimer.render(inner, card, { icon: icon, daText: daText });
            messages.appendChild(wrap);
            messages.scrollTop = messages.scrollHeight;
            return;
        }
        if (window.WorkoutTimer) window.WorkoutTimer.render(wrap, card, { icon: icon, daText: daText });
        else wrap.textContent = daText('The timer could not load.', 'Timeren kunne ikke indlæses.');
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

