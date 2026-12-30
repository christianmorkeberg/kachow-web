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

    })();
if (document.documentElement.hasAttribute('data-demo')) { window.kachowDemo = { renderCard: renderCard }; }

