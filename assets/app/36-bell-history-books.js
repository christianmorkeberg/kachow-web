    // ---------- Notification history (the bell) ----------
    // Every push the app sends is kept server-side (api/notifications.php), so one that was missed or
    // dismissed can still be read and opened. Tapping an entry opens what the push opens; the badge
    // counts the unread ones.
    var refreshInboxCount = function () {};
    (function initInbox() {
        var btn = document.getElementById('inboxBtn');
        var badge = document.getElementById('inboxCount');
        var modal = document.getElementById('inboxModal');
        var list = document.getElementById('inboxList');
        var closeBtn = document.getElementById('inboxClose');
        var readAll = document.getElementById('inboxReadAll');
        var settings = document.getElementById('inboxSettings');
        if (!btn || !modal || !list) return;

        var TYPE_ICONS = {
            checkout_nudge: 'clock', weekly_summary: 'chart-column', work_log_nudge: 'notebook-pen',
            cycle_upcoming: 'moon', moms_deadline: 'percent', reminder: 'alarm-clock', wfh_prompt: 'clock',
            tracking_silent: 'map-pin', scheduled_task: 'sparkles', work_clock_gap: 'clock', feedback_report: 'flag', important_email: 'mail', routine_ask: 'sparkles', test: 'bell'
        };
        var oldest = null;     // smallest id shown, for "Show older"

        function setBadge(n) {
            if (!badge) return;
            badge.hidden = !n;
            badge.textContent = n > 99 ? '99+' : String(n || '');
            btn.classList.toggle('has-unread', n > 0);
            btn.setAttribute('aria-label', daText('Notification history', 'Notifikationshistorik') + (n ? ' (' + n + ' ' + daText('unread', 'ulæste') + ')' : ''));
            if (readAll) readAll.hidden = !n;
        }

        refreshInboxCount = function () {
            fetch('/api/notifications.php?count=1', { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (j && typeof j.unread === 'number') setBadge(j.unread); })
                .catch(function () { /* offline / not logged in */ });
        };

        function ago(atLocal) {
            var d = new Date(String(atLocal).replace(' ', 'T'));
            if (isNaN(d.getTime())) return '';
            var min = Math.round((Date.now() - d.getTime()) / 60000);
            if (min < 1) return daText('just now', 'lige nu');
            if (min < 60) return min + ' ' + daText('min ago', 'min siden');
            if (min < 24 * 60 && d.toDateString() === new Date().toDateString()) return Math.round(min / 60) + ' ' + daText('h ago', 't siden');
            return emailDate(d.toISOString());
        }

        function open() { modal.hidden = false; load(null); }
        function close() { modal.hidden = true; }

        function failed() {
            list.innerHTML = '<div class="history-empty">' + daText("Couldn't load.", 'Kunne ikke hente.') + '</div>';
        }

        function load(before) {
            if (!before) { list.innerHTML = '<div class="history-empty">' + daText('Loading…', 'Henter…') + '</div>'; oldest = null; }
            fetch('/api/notifications.php' + (before ? '?before=' + before : ''), { credentials: 'same-origin' })
                .then(function (r) { return r.json(); })
                .then(function (j) {
                    if (!j || !j.items) { failed(); return; }
                    setBadge(j.unread || 0);
                    if (!before) list.innerHTML = '';
                    var more = list.querySelector('.inbox-more');
                    if (more) more.remove();
                    if (!j.items.length && !before) {
                        list.innerHTML = '<div class="history-empty">' + daText('No notifications yet. Anything the app sends you will be listed here.',
                            'Ingen notifikationer endnu. Alt hvad appen sender dig står her.') + '</div>';
                        return;
                    }
                    j.items.forEach(function (it) { list.appendChild(row(it)); oldest = it.id; });
                    if (j.items.length >= 50) {
                        var m = document.createElement('button');
                        m.type = 'button'; m.className = 'inbox-more';
                        m.textContent = daText('Show older', 'Vis ældre');
                        m.addEventListener('click', function () { load(oldest); });
                        list.appendChild(m);
                    }
                })
                .catch(failed);
        }

        function row(it) {
            var el = document.createElement('div');
            el.className = 'history-item inbox-item' + (it.read ? '' : ' unread');
            el.tabIndex = 0;
            el.setAttribute('role', 'button');
            var ic = document.createElement('span');
            ic.className = 'inbox-ic';
            ic.innerHTML = icon(TYPE_ICONS[it.type] || 'bell');
            var main = document.createElement('div');
            main.className = 'history-main';
            var t = document.createElement('div');
            t.className = 'history-title';
            t.textContent = it.title;
            var b = document.createElement('div');
            b.className = 'inbox-body';
            b.textContent = it.body;
            var sub = document.createElement('div');
            sub.className = 'history-sub';
            sub.textContent = [it.label, ago(it.at)].filter(Boolean).join(' · ');
            main.appendChild(t); main.appendChild(b); main.appendChild(sub);
            el.appendChild(ic); el.appendChild(main);
            var go = function () { openEntry(it, el); };
            el.addEventListener('click', go);
            el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
            return el;
        }

        function openEntry(it, el) {
            if (!it.read) {
                it.read = true;
                el.classList.remove('unread');
                fetch('/api/notifications.php', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                    body: JSON.stringify({ action: 'read', id: it.id })
                }).then(function () { refreshInboxCount(); }).catch(function () { /* non-fatal */ });
            }
            close();
            landNotification({ url: it.url, type: it.type || '', title: it.title, body: it.body });
        }

        btn.addEventListener('click', open);
        if (closeBtn) closeBtn.addEventListener('click', close);
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
        if (readAll) readAll.addEventListener('click', function () {
            fetch('/api/notifications.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify({ action: 'read_all' })
            }).then(function () {
                list.querySelectorAll('.inbox-item.unread').forEach(function (e) { e.classList.remove('unread'); });
                setBadge(0);
            }).catch(function () { /* non-fatal */ });
        });
        if (settings) settings.addEventListener('click', function () {
            close();
            var nb = document.getElementById('notifBtn');
            if (nb) nb.click();
        });

        refreshInboxCount();
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshInboxCount(); });
        setInterval(function () { if (document.visibilityState === 'visible') refreshInboxCount(); }, 60000);
    })();

    // ---------- Chat history ----------
    (function initHistory() {
        var btn = document.getElementById('historyBtn');
        var modal = document.getElementById('historyModal');
        var closeBtn = document.getElementById('historyClose');
        var search = document.getElementById('historySearch');
        var list = document.getElementById('historyList');
        if (!btn || !modal || !list) return;

        var searchTimer = null;

        btn.addEventListener('click', open);
        if (closeBtn) closeBtn.addEventListener('click', close);
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
        if (search) {
            search.addEventListener('input', function () {
                clearTimeout(searchTimer);
                searchTimer = setTimeout(function () { load(search.value.trim()); }, 250);
            });
        }

        function open() { modal.hidden = false; if (search) search.value = ''; load(''); }
        function close() { modal.hidden = true; }

        function load(q) {
            list.innerHTML = '<div class="history-empty">Loading…</div>';
            var url = '/api/conversations.php' + (q ? '?q=' + encodeURIComponent(q) : '');
            fetch(url, { credentials: 'same-origin' })
                .then(function (r) { return r.json(); })
                .then(function (data) { render(data.conversations || [], q); })
                .catch(function () { list.innerHTML = '<div class="history-empty">Couldn\'t load history.</div>'; });
        }

        function render(items, q) {
            list.innerHTML = '';
            if (!items.length) {
                list.innerHTML = '<div class="history-empty">' + (q ? 'No matches.' : 'No conversations yet.') + '</div>';
                return;
            }
            var lazyBudget = 3; // AI-title a few untitled chats per open (background)
            items.forEach(function (c) {
                var rowEl = document.createElement('div');
                rowEl.className = 'history-item' + (c.id === conversationId ? ' current' : '');

                var main = document.createElement('div');
                main.className = 'history-main';
                var title = document.createElement('div');
                title.className = 'history-title';
                title.textContent = c.title || c.preview || 'Conversation';
                var sub = document.createElement('div');
                sub.className = 'history-sub';
                var bits = [];
                if (c.title && c.preview) bits.push(c.preview);
                bits.push((c.count || 0) + (c.count === 1 ? ' msg' : ' msgs'));
                if (c.when) bits.push(c.when);
                sub.textContent = bits.join(' · ');
                main.appendChild(title);
                main.appendChild(sub);

                var exp = exportButton('Export conversation');
                exp.addEventListener('click', function (e) {
                    e.stopPropagation();
                    downloadUrl('/api/chat-export.php?id=' + encodeURIComponent(c.id));
                });

                var del = deleteButton('Delete conversation');
                del.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (!window.confirm('Delete this conversation?')) return;
                    removeConversation(c.id, rowEl);
                });

                rowEl.appendChild(main);
                rowEl.appendChild(exp);
                rowEl.appendChild(del);
                rowEl.addEventListener('click', function () {
                    loadConversation(c.id).then(close).catch(function () {});
                });
                list.appendChild(rowEl);

                // Older untitled chats: generate a title in the background, update in place.
                if (!c.title && lazyBudget > 0) {
                    lazyBudget--;
                    generateTitle(c.id, title, sub, c.preview);
                }
            });
        }

        function generateTitle(id, titleEl, subEl, preview) {
            fetch('/api/conversations.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ action: 'generate_title', id: id }),
            }).then(function (r) { return r.json(); }).then(function (res) {
                if (!res || !res.title) return;
                titleEl.textContent = res.title;
                if (preview) subEl.textContent = preview + (subEl.textContent ? ' · ' + subEl.textContent : '');
            }).catch(function () { /* non-fatal */ });
        }

        function removeConversation(id, rowEl) {
            fetch('/api/conversations.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ action: 'delete', id: id }),
            }).then(function (r) { return r.json(); }).then(function (res) {
                if (!res || !res.ok) return;
                rowEl.remove();
                if (id === conversationId) {
                    conversationId = null;
                    localStorage.removeItem(CONV_KEY);
                    messages.innerHTML = '';
                    showEmptyHint();
                }
                if (!list.children.length) {
                    list.innerHTML = '<div class="history-empty">No conversations yet.</div>';
                }
            }).catch(function () { /* non-fatal */ });
        }

    // ---- Books-family cards: a short "what is this card" note + links to the related cards ----------------------------------------------
    // Each card in the books family answers one question; the footer says which, and where the neighbouring numbers live.
    var BOOK_HELP = {
        books: ['Books — the overview', 'Regnskab — overblikket',
            'Your overview for a period: turnover, moms, expenses, unpaid invoices and what to set aside, with the invoices, expenses and withdrawals underneath — this is where you add and edit entries. Turnover and profit exclude moms; the Expenses tile includes it, as on the receipts. Reserve here is for the chosen period only.',
            'Dit overblik for en periode: omsætning, moms, udgifter, ubetalte fakturaer og hvad du bør lægge til side — med fakturaer, udgifter og hævninger nedenunder. Her tilføjer og retter du poster. Omsætning og overskud er ekskl. moms; Udgifter-feltet er inkl. moms, som på bilagene. Hensæt gælder kun den valgte periode.',
            ['pl', 'moms', 'cash', 'loan_pack']],
        pl: ['P&L — profit and loss', 'Resultat — resultatopgørelse',
            'Revenue minus expenses (both excluding moms) minus the business driving deduction = profit before tax. The tax figure is an estimate from your reserve percentage. Moms is left out: it is neither your income nor your cost.',
            'Omsætning minus udgifter (begge ekskl. moms) minus kørselsfradrag = overskud før skat. Skatten er et skøn efter din hensættelsesprocent. Moms er holdt udenfor: den er hverken din indtægt eller dit tab.',
            ['books', 'moms', 'loan_pack']],
        moms: ['Moms — one quarter', 'Moms — ét kvartal',
            'The moms settlement for one quarter: sales moms (on your invoices) minus purchase moms (on your receipts) = what you pay SKAT, or get back. Only booked invoices and confirmed expenses count; drafts do not. The whole year at once is in the Regnskabspakke.',
            'Momsafregningen for ét kvartal: salgsmoms (på dine fakturaer) minus købsmoms (på dine bilag) = det du betaler til SKAT, eller får tilbage. Kun bogførte fakturaer og bekræftede udgifter tæller, kladder gør ikke. Hele året på én gang står i Regnskabspakken.',
            ['books', 'cash', 'loan_pack']],
        cash: ['Cash — what should be in the bank', 'Likviditet — hvad der bør stå i banken',
            'Expected balance = opening balance + paid invoices + deposits − expenses the business paid − withdrawals − fees, moms and tax you have paid. Free to spend is what remains after moms and tax are set aside. The set-aside here is the total since the start; the Books overview shows it for one period only.',
            'Forventet saldo = åbningssaldo + betalte fakturaer + indskud − udgifter betalt af firmaet − hævninger − gebyrer, moms og skat du har betalt. Frit at bruge er det, der er tilbage efter moms og skat er lagt til side. Hensat er her samlet siden start; Regnskab viser det kun for en periode.',
            ['books', 'moms', 'loan_pack']],
        income: ['Income — a list', 'Indtægt — en liste',
            'Your booked invoices for the period; paid or unpaid depends on whether you have marked them paid. Amounts are as invoiced. The Books overview has the same invoices together with expenses and withdrawals.',
            'Dine bogførte fakturaer for perioden; betalt eller ubetalt afhænger af, om du har markeret dem betalt. Beløbene er som faktureret. Regnskab viser de samme fakturaer sammen med udgifter og hævninger.',
            ['books']],
        expenses: ['Expenses — a list', 'Udgifter — en liste',
            'Your expenses (bilag). Drafts are not booked and do not count in moms or profit. The chips filter the ones you paid with your own money ("paid privately"): still owed to you, or paid back — use "Paid back" on a row once the company has transferred it. The Books overview shows the same expenses next to income.',
            'Dine udgifter (bilag). Kladder er ikke bogført og tæller ikke med i moms eller overskud. Filtrene viser dem, du har betalt med private penge (udlæg): stadig til gode, eller tilbagebetalt — brug "Tilbagebetalt" på en række, når firmaet har overført beløbet. Regnskab viser de samme udgifter sammen med indtægter.',
            ['books']],
        draws: ['Owner draws — a list', 'Hævninger — en liste',
            'Money you take out of the business for yourself. It is not an expense: it changes neither profit nor moms, only how much cash is left (see Cash).',
            'Penge du tager ud af firmaet til dig selv. Det er ikke en udgift: det ændrer hverken overskud eller moms, kun hvor meget der er tilbage (se Likviditet).',
            ['books', 'cash']],
        mileage: ['Mileage — the driving log', 'Kørsel — kørebogen',
            'Business trips give a deduction per km; commuting to a fixed workplace is private and does not count. The business deduction is subtracted in the P&L.',
            'Erhvervskørsel giver et fradrag pr. km; pendling til et fast arbejdssted er privat og tæller ikke. Erhvervsfradraget trækkes fra i Resultat.',
            ['pl']],
        loan_pack: ['Regnskabspakke — a year as a document', 'Regnskabspakke — et år som dokument',
            'A whole calendar year gathered for a bank or accountant. The numbers are the same as in Books, P&L, Moms and Cash — just all in one place per year. The balance needs you to add equipment, loans and a stated bank balance yourself.',
            'Et helt kalenderår samlet til bank eller revisor. Tallene er de samme som i Regnskab, Resultat, Moms og Likviditet — bare samlet ét sted pr. år. Balancen kræver, at du selv tilføjer udstyr, lån og en oplyst banksaldo.',
            ['books', 'pl', 'moms', 'cash']]
    };
    var BOOK_RELATED = {
        books: [['book-open', 'Books', 'Regnskab', '/api/books.php?granularity=quarter&offset=0'], 0],
        pl: [['trending-up', 'P&L', 'Resultat', '/api/pl.php?granularity=year&offset=0'], 0],
        moms: [['percent', 'Moms', 'Moms', '/api/moms.php?offset=0'], 0],
        cash: [['landmark', 'Cash', 'Likviditet', '/api/cash.php'], 0],
        loan_pack: [['book-open', 'Regnskabspakke', 'Regnskabspakke', '/api/loanpack.php'], 0]
    };

    function bookHelp(wrap, key) {
        var h = BOOK_HELP[key];
        if (!wrap || !h) return;
        var old = wrap.querySelector(':scope > .bk-help');
        if (old) old.remove();
        var d = document.createElement('details');
        d.className = 'bk-help';
        d.open = isDesktopLayout();   // desktop has the room: the note is shown; on a phone it stays folded away
        var sum = document.createElement('summary');
        sum.textContent = 'ⓘ ' + daText(h[0], h[1]);
        d.appendChild(sum);
        var p = document.createElement('p');
        p.textContent = daText(h[2], h[3]);
        d.appendChild(p);
        var rel = document.createElement('div');
        rel.className = 'bk-rel';
        h[4].forEach(function (k) {
            var r = BOOK_RELATED[k][0];
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'bk-rel-btn';
            setIconText(b, r[0], daText(r[1], r[2]));
            b.addEventListener('click', function () {
                fetch(r[3], { credentials: 'same-origin' }).then(function (x) { return x.json(); })
                    .then(function (j) { if (j && j.card) presentCard(j.card, 'open'); })   // into the card panel, like every other card
                    .catch(function () { toast(daText('Could not open that.', 'Kunne ikke åbne den.')); });
            });
            rel.appendChild(b);
        });
        d.appendChild(rel);
        wrap.appendChild(d);
    }

    // Wrap the redrawing builders so the note survives a period switch, and the one-shot list cards get it once.
    function withBookHelp(drawFn, key) {
        return function (wrap) {
            var out = drawFn.apply(this, arguments);
            bookHelp(wrap, key);
            return out;
        };
    }
    function withBookHelpLast(renderFn, key) {
        return function () {
            var out = renderFn.apply(this, arguments);
            var w = messages.lastElementChild;
            if (w && w.classList.contains('plan-card')) bookHelp(w, key);
            return out;
        };
    }
    drawBooksOverview = withBookHelp(drawBooksOverview, 'books');
    drawPl = withBookHelp(drawPl, 'pl');
    drawMoms = withBookHelp(drawMoms, 'moms');
    drawCash = withBookHelp(drawCash, 'cash');
    drawMileage = withBookHelp(drawMileage, 'mileage');
    buildLoanPack = withBookHelp(buildLoanPack, 'loan_pack');
    renderExpenses = withBookHelpLast(renderExpenses, 'expenses');
    })();
if (document.documentElement.hasAttribute('data-demo')) { window.kachowDemo = { renderCard: renderCard }; }

