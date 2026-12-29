    const messages = document.getElementById('messages');
    const form = document.getElementById('composer');
    const input = document.getElementById('input');
    const sendBtn = document.getElementById('send');
    const newChatBtn = document.getElementById('newChat');
    // Still frame normally; the animated GIF only while the assistant is "thinking".
    const AVATAR_STILL = '/assets/hummingbird_still.png';
    const AVATAR_FLYING = '/assets/hummingbird_no_background.gif';

    // ---- Icons: one flat, consistent set (Lucide subset in assets/icons.js) -----------
    // icon(name) → SVG markup string; iconEl(name) → a node; setIconText(el, name, text)
    // → icon + label (replaces the old "🚗 Label" emoji strings). hydrateIcons() fills the
    // server-rendered <span data-icon="…"> placeholders in index.php.
    var ICONS = window.KACHOW_ICONS || {};
    function icon(name, cls) {
        var inner = ICONS[name];
        if (!inner) return '';
        return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
            + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
            + inner + '</svg>';
    }
    function iconEl(name, cls) {
        var t = document.createElement('span');
        t.innerHTML = icon(name, cls);
        return t.firstChild || document.createTextNode('');
    }
    // Arrows are icons, not ‹ › characters (those sit on the font's baseline and never line up).
    function chevBtn(b, dir) { b.innerHTML = icon(dir < 0 ? 'chevron-left' : 'chevron-right'); b.dataset.dir = String(dir); return b; }
    function trailChev(el) { el.insertAdjacentHTML('beforeend', icon('chevron-right', 'ic-trail')); return el; }
    function setIconText(el, name, text) {
        el.textContent = '';
        if (name && ICONS[name]) el.appendChild(iconEl(name, 'ic-lead'));
        el.appendChild(document.createTextNode(text == null ? '' : String(text)));
        return el;
    }
    function hydrateIcons(root) {
        Array.prototype.forEach.call((root || document).querySelectorAll('[data-icon]'), function (el) {
            if (el.getAttribute('data-icon-done')) return;
            el.setAttribute('data-icon-done', '1');
            var ic = iconEl(el.getAttribute('data-icon'), el.hasAttribute('data-icon-only') ? '' : 'ic-lead');
            el.insertBefore(ic, el.firstChild);
        });
    }
    hydrateIcons(document);

    const CONV_KEY = 'kachow.conversation_id';
    let conversationId = Number(localStorage.getItem(CONV_KEY)) || null;
    let busy = false;
    let sendController = null;  // AbortController for the in-flight chat request (Stop button)
    let quickActions = null;   // cached suggestions for the empty-screen chips
    let pinnedActions = [];    // the ones the user pinned (they lead; press and hold a suggestion to pin / unpin it)
    let resumeConversation = null;      // {id,title} offered as a "pick up where you left off" pill
    const IDLE_RESUME_SECONDS = 900;    // only auto-resume the last chat if <15 min since its last message (an older one: the app opens on a fresh chat)
    let deviceLocation = null; // {lat, lon, acc, at} from the browser, for weather, "here" etc.

    function showEmptyHint() {
        if (messages.children.length) return;
        const wrap = document.createElement('div');
        wrap.className = 'empty';
        const hint = document.createElement('div');
        hint.className = 'empty-hint';
        hint.textContent = 'Ask about your shopping list, workouts, or calendar.';
        wrap.appendChild(hint);
        const cards = document.createElement('div');
        cards.className = 'empty-cards';
        wrap.appendChild(cards);
        fillStartTiles(cards);
        const chips = document.createElement('div');
        chips.className = 'chips';
        wrap.appendChild(chips);
        messages.appendChild(wrap);
        renderChips(chips);
    }

    // The user's start cards as tiles on a fresh chat (phones have no card rail; on desktop the rail already shows them — CSS hides this there).
    function fillStartTiles(box) {
        var had = {};   // tiles that were already there stay still when the list is filled again (the pop-in is for new ones)
        Array.prototype.forEach.call(box.querySelectorAll('.start-tile'), function (t) { had[t.getAttribute('data-k')] = true; });
        box.innerHTML = '';
        if (typeof homeCards === 'undefined' || !homeCards || !homeCards.length || typeof HOME_CARDS === 'undefined' || !HOME_CARDS) return;
        homeCards.forEach(function (k) {
            var c = HOME_CARDS[k];
            if (!c) return;
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'start-tile' + (had[k] ? ' is-kept' : '');
            b.setAttribute('data-k', k);
            b.innerHTML = icon(c.icon, 'ic-lead') + '<span></span>';
            b.querySelector('span').textContent = daText(c.en, c.da);
            b.addEventListener('click', function () { openHomeCard(k, 'open'); });
            box.appendChild(b);
        });
    }
    function refreshStartTiles() {
        var box = messages.querySelector('.empty .empty-cards');
        if (box) fillStartTiles(box);
    }

    // Quick-action chips: frequent-first suggestions from the server, preceded by a
    // "pick up where you left off" pill when an idle gap started a fresh chat.
    function renderChips(container) {
        container.innerHTML = '';

        if (resumeConversation && resumeConversation.id) {
            const da = (navigator.language || '').toLowerCase().indexOf('da') === 0;
            const rb = document.createElement('button');
            rb.type = 'button';
            rb.className = 'chip chip-resume';
            setIconText(rb, 'undo-2', da ? 'Fortsæt hvor du slap' : 'Pick up where you left off');
            rb.addEventListener('click', function () {
                const id = resumeConversation.id;
                resumeConversation = null;
                loadConversation(id).catch(function () { /* non-fatal */ });
            });
            container.appendChild(rb);
        }

        (quickActions || []).forEach(function (text) {
            const b = document.createElement('button');
            b.type = 'button';
            const isPinned = pinnedActions.some(function (p) { return p.toLowerCase() === String(text).toLowerCase(); });
            b.className = 'chip' + (isPinned ? ' is-pinned' : '');
            if (isPinned) { setIconText(b, 'pin', text); } else { b.textContent = text; }
            // press and hold (or right-click) pins / unpins; a tap does what it always did
            let holdT = null, held = false, hx = 0, hy = 0;
            const toggle = function () { pinQuickAction(text, !isPinned, container); };
            b.addEventListener('pointerdown', function (e) {
                if (e.button > 0) return;
                held = false; hx = e.clientX; hy = e.clientY;
                clearTimeout(holdT);
                holdT = setTimeout(function () { held = true; if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) { /* unsupported */ } } toggle(); }, 500);
            });
            ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { b.addEventListener(ev, function () { clearTimeout(holdT); }); });
            b.addEventListener('pointermove', function (e) { if (holdT && (Math.abs(e.clientX - hx) > 8 || Math.abs(e.clientY - hy) > 8)) clearTimeout(holdT); });
            b.addEventListener('contextmenu', function (e) { e.preventDefault(); clearTimeout(holdT); held = true; toggle(); });
            b.addEventListener('click', function (e) { if (held) { held = false; e.preventDefault(); return; } onChip(text); });
            container.appendChild(b);
        });
    }

    // Pins / unpins a suggestion: the server keeps it (so every device shows it) and answers with the new list.
    function pinQuickAction(text, pin, container) {
        fetch('/api/quick-actions.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ action: pin ? 'pin' : 'unpin', text: text }) })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                if (!data) { toast(daText('Could not save that.', 'Kunne ikke gemme det.')); return; }
                if (Array.isArray(data.actions)) quickActions = data.actions;
                pinnedActions = Array.isArray(data.pinned) ? data.pinned : [];
                toast(pin ? daText('Pinned.', 'Fastgjort.') : daText('Unpinned.', 'Frigjort.'));
                const box = container && container.isConnected ? container : messages.querySelector('.empty .chips');
                if (box) renderChips(box);
            })
            .catch(function () { toast(daText('Could not save that.', 'Kunne ikke gemme det.')); });
    }

    function onChip(text) {
        const t = String(text).trim();
        // Templates end in "…" (or "..."): drop into the box to finish; others send.
        if (/(…|\.\.\.)$/.test(t)) {
            input.value = t.replace(/\s*(…|\.\.\.)\s*$/, '') + ' ';
            autogrow();
            input.focus();
        } else {
            send(text);
        }
    }

    function fetchQuickActions() {
        fetch('/api/quick-actions.php', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                if (data && Array.isArray(data.actions)) {
                    quickActions = data.actions;
                    pinnedActions = Array.isArray(data.pinned) ? data.pinned : [];
                    const chips = messages.querySelector('.empty .chips');
                    if (chips) renderChips(chips);
                }
            })
            .catch(function () { /* non-fatal */ });
    }

    function clearEmptyHint() {
        const hint = messages.querySelector('.empty');
        if (hint) hint.remove();
    }

    // atLocal: optional "YYYY-MM-DD HH:MM:SS" (the DB's created_at) for restoring a past
    // conversation's real send time. NOT UTC despite config.php's date_default_timezone_set
    // ('UTC') — that governs PHP's own clock, but this column is MySQL's own
    // DEFAULT CURRENT_TIMESTAMP, stamped in the DB connection's session zone (confirmed by a
    // 2h-off hover time otherwise) — the same "TIMESTAMP renders server-local" gotcha already
    // hit once with location_points.received_at. Parsed with no 'Z', so the browser reads it
    // as wall-clock time directly — correct as long as the browser is also Europe/Copenhagen,
    // a safe bet (the owner is the only user). Omitted for a message created live, which just
    // means "now" either way.
    // Plain text → DOM with http(s) URLs as tappable links (never innerHTML, so nothing in the
    // text can inject markup). Used for user/notification/plain bubbles.
    function appendLinkified(el, text) {
        var re = /https?:\/\/[^\s<>"']+/g, str = String(text), last = 0, m;
        while ((m = re.exec(str)) !== null) {
            var url = m[0], tail = '';
            while (url.length > 8 && (/[.,;:!?]$/.test(url) || (url.slice(-1) === ')' && url.split('(').length < url.split(')').length))) {
                tail = url.slice(-1) + tail;
                url = url.slice(0, -1);
            }
            if (m.index > last) el.appendChild(document.createTextNode(str.slice(last, m.index)));
            var a = document.createElement('a');
            a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = url;
            el.appendChild(a);
            if (tail) el.appendChild(document.createTextNode(tail));
            last = m.index + m[0].length;
        }
        if (last < str.length) el.appendChild(document.createTextNode(str.slice(last)));
    }

    function addMessage(text, role, html, atLocal) {
        clearEmptyHint();

        const bubble = document.createElement('div');
        bubble.className = 'msg ' + role + (bulkLoad || REDUCED ? '' : ' msg-in');
        if (role === 'assistant' && typeof html === 'string' && html) {
            // Server-rendered, HTML-escaped markdown (see Support\Markdown).
            bubble.innerHTML = html;
        } else {
            appendLinkified(bubble, text);
        }
        var when = atLocal ? new Date(String(atLocal).replace(' ', 'T')) : new Date();
        if (!isNaN(when.getTime())) {
            var whenLabel = emailDate(when.toISOString());
            bubble.title = whenLabel;   // hover, on desktop
            var timeTag = document.createElement('span');
            timeTag.className = 'msg-time-tag';
            timeTag.textContent = whenLabel;
            bubble.appendChild(timeTag);   // tap to reveal, on any device
        }

        // Assistant messages carry the hummingbird avatar next to the bubble.
        // Returns the row so callers (e.g. the typing placeholder) can style/remove
        // the whole unit, avatar included.
        let el = bubble;
        if (role === 'assistant') {
            el = document.createElement('div');
            el.className = 'row assistant';
            const avatar = document.createElement('img');
            avatar.className = 'avatar';
            avatar.src = AVATAR_STILL;
            avatar.alt = '';
            avatar.setAttribute('aria-hidden', 'true');
            el.appendChild(avatar);
            el.appendChild(bubble);
        }

        messages.appendChild(el);
        messages.scrollTop = messages.scrollHeight;
        return el;
    }

    // The hummingbird sits beside the LATEST assistant message only (older ones keep an empty space so the bubbles stay aligned). Whatever adds or removes a
    // row — history loading, a new reply, the typing placeholder — runs through the observer, so no caller has to remember it.
    function markLatestAvatar() {
        var rows = messages.querySelectorAll('.row.assistant');
        rows.forEach(function (r, i) { r.classList.toggle('latest', i === rows.length - 1); });
    }
    new MutationObserver(markLatestAvatar).observe(messages, { childList: true });
    markLatestAvatar();

    // Tap a message bubble to toggle its timestamp (hover already shows it on desktop, but
    // touch has no hover). Delegated once on the container since bubbles come and go.
    // Ignored on a link/button tap so it doesn't also fire alongside their own click.
    messages.addEventListener('click', function (e) {
        if (e.target.closest('a, button')) return;
        var bubble = e.target.closest('.msg');
        if (bubble) bubble.classList.toggle('msg-time-open');
    });

