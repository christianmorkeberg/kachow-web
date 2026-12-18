    // ---------- Motion II (2026-12-15): how things change from one to the next ----------
    // One place for the transitions that span the app (the first motion pass — folds, paging slides, messages — is in 03-motion-turns.js):
    //   - a card replacing another slides out and the new one slides + zooms in; the panel title rises in, its icon spins in;
    //   - a card that opens: its parts rise in one after another, bars grow, big numbers count up (also after paging Week / Month …);
    //   - a selection (Week | Month | Year, tabs, ranges) slides its highlight from the old button to the new one;
    //   - a list that changes after a tap (check an item, add, remove) moves its rows to their new places instead of jumping;
    //   - menus, sheets, dialogs and the Insights overlay zoom out when they close (they zoom in by CSS);
    //   - full screen grows from the card's place; the theme spreads in a circle from where you tapped.
    // All of it is skipped with "reduce motion". Nothing here waits for an animation: the real DOM is final at once, copies ("ghosts") do the leaving.

    var FX_SPRING = 'cubic-bezier(.34,1.45,.64,1)';
    var fxLastPoint = null;   // where the last tap was (the theme circle starts there)
    document.addEventListener('pointerdown', function (e) { fxLastPoint = { x: e.clientX, y: e.clientY }; }, true);

    function fxAnimate(el, frames, opts) {
        if (REDUCED || !el || !el.animate) return null;
        try { return el.animate(frames, opts); } catch (e) { return null; }
    }

    // A copy of `el` laid over `rect` (fixed, untouchable), animated with `frames` and then removed. With `node` the given node is used as is (one already
    // taken out of the page); otherwise a deep clone without ids.
    function fxGhost(el, rect, frames, opts, node) {
        if (REDUCED || !el || !rect || rect.width < 4 || rect.height < 4) return null;
        try {
            var g = node || el.cloneNode(true);
            if (g.removeAttribute) {
                g.removeAttribute('id');
                g.removeAttribute('hidden');
                Array.prototype.forEach.call(g.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
            }
            g.style.position = 'fixed';
            g.style.left = rect.left + 'px'; g.style.top = rect.top + 'px';
            g.style.width = rect.width + 'px'; g.style.height = rect.height + 'px';
            g.style.right = 'auto'; g.style.bottom = 'auto';
            g.style.margin = '0'; g.style.pointerEvents = 'none'; g.style.zIndex = '400';
            g.setAttribute('aria-hidden', 'true');
            g.classList.add('fx-ghost');   // its own CSS entrance must not replay (18-motion.css)
            document.body.appendChild(g);
            var a = g.animate(frames, Object.assign({ fill: 'forwards' }, opts));
            a.onfinish = a.oncancel = function () { g.remove(); };
            return g;
        } catch (e) { return null; }
    }

    // ---- Cards: replace, open, title -------------------------------------------------------------------------------------------------------------
    var fxEnterTimer = null;
    // Marks the panel body for a moment so CSS grows its bars (see 18-motion.css), then counts the big numbers up.
    function fxEnter(body) {
        if (REDUCED || !body) return;
        clearTimeout(fxEnterTimer);
        body.classList.remove('fx-enter');
        void body.offsetWidth;
        body.classList.add('fx-enter');
        fxStagger(body);
        fxEnterTimer = setTimeout(function () { body.classList.remove('fx-enter'); }, 1100);
        fxCountUp(body);
    }

    // Bars in one chart grow one after another: each gets its place in its row as --fx-i (capped, so long charts stay quick).
    function fxStagger(body) {
        var seen = [];
        body.querySelectorAll('.wk-bar, .cycle-trend-bar, .plug-bar, .ins-spark-bar, .wch-bar, .chart-bar, .ins-bar-fill, .tr-bar i, .mileage-mini-bar > *').forEach(function (b) {
            var p = b.parentNode, i = seen.indexOf(p);
            if (i < 0) { seen.push(p); p.__fxN = 0; }
            b.style.setProperty('--fx-i', Math.min(p.__fxN++, 30));
        });
    }

    // The order of the rail's cards decides the direction: a card further down slides in from the right.
    function fxCardOrder(kind) {
        try {
            var kinds = railStapleKinds();
            var i = kinds.indexOf(railKind(kind));
            return i < 0 ? kinds.length : i;
        } catch (e) { return 0; }
    }

    // Called by presentCard BEFORE it empties the body. Returns what fxCardSwapEnd needs, or null for a refresh of the same card (live data must not
    // move) and with reduced motion.
    // The old card slides out (a frozen copy, so the new one can draw underneath at once); dir: 1 = the new card comes from the right.
    function fxCardOut(dir) {
        if (cardPanel.hidden || cardPanel.getAttribute('data-state') === 'min' || !cardPanelBody.firstElementChild) return;
        var g = fxGhost(cardPanelBody, cardPanelBody.getBoundingClientRect(), [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translateX(' + (-dir * 46) + 'px) scale(.94)' }
        ], { duration: 220, easing: 'cubic-bezier(.4,0,1,1)' });
        if (g) { g.style.overflow = 'hidden'; g.scrollTop = cardPanelBody.scrollTop; }
    }

    // A card that has to be fetched first shows "Loading…" (showPanelLoading): the old card leaves then, and the title turns to the new one.
    var fxLeaving = null;
    function fxCardLoading(newKind, oldKind) {
        fxLeaving = null;
        if (REDUCED || !cardPanel || !cardPanelBody || newKind === oldKind) return;
        var opening = cardPanel.hidden || !cardPanelBody.firstElementChild;
        var dir = fxCardOrder(newKind) >= fxCardOrder(oldKind) ? 1 : -1;
        if (!opening) fxCardOut(dir);
        fxLeaving = { kind: newKind, dir: dir, opening: opening };
        setTimeout(function () {
            var sp = cardPanelBody.querySelector('.card-loading');
            if (sp) fxAnimate(sp, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 120, easing: EASE, fill: 'backwards' });
            fxTitleIn();
        }, 0);
    }

    // Called by presentCard BEFORE it clears the body. Returns what fxCardSwapEnd needs, or null for no motion (a refresh of the same card).
    function fxCardSwapStart(newKind, oldKind, isRefresh) {
        var leaving = fxLeaving; fxLeaving = null;
        if (REDUCED || isRefresh || !cardPanel || !cardPanelBody) return null;
        if (cardPanelBody.querySelector('.card-loading')) {
            // Its loading spinner is up: the old card already left, the new one comes in from the same side.
            var l = leaving && leaving.kind === newKind ? leaving : { dir: 1, opening: false };
            cardPanelBody.classList.add('fx-enter');
            return { opening: l.opening, dir: l.dir, fromLoading: true };
        }
        var opening = cardPanel.hidden || cardPanel.getAttribute('data-state') === 'hidden' || !cardPanelBody.firstElementChild;
        var dir = fxCardOrder(newKind) >= fxCardOrder(oldKind) ? 1 : -1;
        if (!opening) fxCardOut(dir);
        cardPanelBody.classList.add('fx-enter');   // set before drawing, so the bars start from zero
        return { opening: opening, dir: dir };
    }

    // The card that was just opened is re-read from the server at once (freshenPanelCard). While its entrance runs, an identical copy
    // is not redrawn, and a changed one carries the entrance on from where it was, so the slide is never cut off.
    var fxSwap = null;
    function fxSwapRunning() { return !!fxSwap && performance.now() - fxSwap.at < 700; }
    function fxCarry() {
        if (!fxSwapRunning() || !fxSwap.frames) return;
        var root = cardPanelBody.firstElementChild;
        var a = fxAnimate(root, fxSwap.frames, fxSwap.opts);
        if (a) a.currentTime = performance.now() - fxSwap.at;
    }

    // Called by presentCard AFTER the new card is drawn and the title is set.
    function fxCardSwapEnd(s) {
        if (!s || REDUCED) return;
        var root = cardPanelBody.firstElementChild;
        if (s.opening) {
            // Opening: the card's parts rise in one after another.
            var kids = root ? Array.prototype.slice.call(root.children, 0, 10) : [];
            if (kids.length < 2 && root) kids = [root];
            kids.forEach(function (k, i) {
                fxAnimate(k, [{ opacity: 0, transform: 'translateY(16px) scale(.985)' }, { opacity: 1, transform: 'none' }],
                    { duration: 380, delay: 40 + i * 45, easing: EASE, fill: 'backwards' });
            });
        } else if (root) {
            var frames = [{ opacity: 0, transform: 'translateX(' + (s.dir * 56) + 'px) scale(.96)' }, { opacity: 1, transform: 'none' }];
            var opts = { duration: 400, delay: 110, easing: EASE, fill: 'backwards' };
            fxAnimate(root, frames, opts);
            fxSwap = { frames: frames, opts: opts, at: performance.now() };
        }
        if (s.opening) fxSwap = { at: performance.now() };
        fxEnter(cardPanelBody);
        if (s.fromLoading) { if (cardPanelSub && cardPanelSub.textContent) fxAnimate(cardPanelSub, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE }); }
        else fxTitleIn();
    }

    function fxTitleIn() {
        if (REDUCED || !cardPanelTitle) return;
        fxAnimate(cardPanelTitle, [{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
        if (cardPanelSub) fxAnimate(cardPanelSub, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 60, easing: EASE, fill: 'backwards' });
        var ic = cardPanelTitle.querySelector('svg');
        fxSpinIn(ic);
    }

    // An icon that changed: it turns in from a quarter turn and a smaller size, with a little overshoot.
    function fxSpinIn(svg, from) {
        fxAnimate(svg, [{ transform: 'rotate(' + (from || -90) + 'deg) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: FX_SPRING });
    }

    // ---- Numbers count up ---------------------------------------------------------------------------------------------------------------------------
    // The big figures of a card (totals, temperatures, kWh, money) count up from zero when the card opens or pages. Only a text holding exactly ONE number
    // is counted; its format (thousands and decimal separator, decimals, prefix and suffix) is kept, and the end is always the exact original text.
    var FX_COUNT_SEL = '.plug-big-n, .ins-card-v, .wx-now-temp, .exp-total, .books-kpi-val, .moms-hero-val, .cash-hero-val, .wch-total, .home-big, .pl-tt, .pu-tot b';
    function fxNumberShape(text) {
        var m = text.match(/-?\d[\d.,  ]*\d|-?\d/g);
        if (!m || m.length !== 1) return null;
        var raw = m[0], at = text.indexOf(raw);
        var seps = raw.replace(/[-\d]/g, '');
        var dec = '', group = '';
        if (/[.,]/.test(seps)) {
            var last = raw.search(/[.,][^.,]*$/), lastSep = raw.charAt(last), after = raw.length - last - 1;
            var count = raw.split(lastSep).length - 1;
            var other = lastSep === '.' ? ',' : '.';
            if (raw.indexOf(other) >= 0 || (count === 1 && after !== 3)) { dec = lastSep; group = raw.indexOf(other) >= 0 ? other : ''; }
            else group = lastSep;
        }
        if (/[  ]/.test(seps)) group = seps.indexOf(' ') >= 0 ? ' ' : ' ';
        var num = raw;
        if (group) num = num.split(group).join('');
        if (dec) num = num.replace(dec, '.');
        var value = parseFloat(num);
        if (!isFinite(value)) return null;
        return { pre: text.slice(0, at), post: text.slice(at + raw.length), value: value, decimals: dec ? (raw.length - raw.lastIndexOf(dec) - 1) : 0, dec: dec || '.', group: group };
    }
    function fxFormatNumber(v, s) {
        var neg = v < 0, fixed = Math.abs(v).toFixed(s.decimals), parts = fixed.split('.');
        if (s.group) parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, s.group);
        return (neg ? '-' : '') + parts[0] + (parts[1] ? s.dec + parts[1] : '');
    }
    function fxTextNode(el) {
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n;
        while ((n = walker.nextNode())) { if (/\d/.test(n.data)) return n; }
        return null;
    }
    // One number counts to the text it already shows: from `from` (a number), or from 0 when not given (a card opening: amounts only, no years or small counts).
    function fxCountEl(el, from, fromGroup) {
        var node = fxTextNode(el);
        if (!node) return;
        var orig = node.data, shape = fxNumberShape(orig);
        if (!shape) return;
        if (!shape.decimals && !shape.group && shape.value >= 1900 && shape.value <= 2100) return;   // a year, not an amount
        if (from === undefined) { if (Math.abs(shape.value) < 2) return; from = 0; }
        if (from === shape.value) return;
        var counting = shape;
        if (!shape.group && fromGroup && fromGroup !== shape.dec) counting = { pre: shape.pre, post: shape.post, value: shape.value, decimals: shape.decimals, dec: shape.dec, group: fromGroup };   // 6,589.97 on the way to 321.00
        var t0 = performance.now(), dur = 700, written = orig;
        (function step(now) {
            if (node.data !== written) return;            // something else changed it: leave it alone
            var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
            written = p >= 1 ? orig : shape.pre + fxFormatNumber(from + (shape.value - from) * e, counting) + shape.post;
            node.data = written;
            if (p < 1) requestAnimationFrame(step);
        })(t0);
    }
    function fxCountUp(scope) {
        if (REDUCED || !scope) return;
        Array.prototype.forEach.call(scope.querySelectorAll(FX_COUNT_SEL), function (el) { fxCountEl(el); });
    }

    // ---- Paging inside a card: only the numbers and bars change --------------------------------------------------------------------------------
    // Week / month / year, ‹ ›: the card stays where it is. Before the tap the numbers and bar sizes are remembered (fxMorphSnap); once the new period is drawn each
    // number counts from its old value to the new one and each bar grows or shrinks from its old size (fxMorph). Returns false when the card has neither
    // (a calendar grid): the caller then slides the content instead.
    var FX_MORPH_NUM = FX_COUNT_SEL + ', .moms-row-val, .pl-line-val, .books-module-total, .work-place-total';
    var FX_BAR_V = '.wk-bar, .cycle-trend-bar, .plug-bar, .ins-spark-bar, .wch-bar, .chart-bar';
    var FX_BAR_H = '.ins-bar-fill, .tr-bar i, .mileage-mini-bar > *';
    function fxMorphSnap() {
        var snap = { nums: {}, v: [], h: [] };
        if (!cardPanelBody) return snap;
        Array.prototype.forEach.call(cardPanelBody.querySelectorAll(FX_MORPH_NUM), function (el) {
            var node = fxTextNode(el), sh = node ? fxNumberShape(node.data) : null;
            (snap.nums[el.className] = snap.nums[el.className] || []).push(sh ? { value: sh.value, group: sh.group } : null);
        });
        snap.v = Array.prototype.map.call(cardPanelBody.querySelectorAll(FX_BAR_V), function (b) { return b.getBoundingClientRect().height; });
        snap.h = Array.prototype.map.call(cardPanelBody.querySelectorAll(FX_BAR_H), function (b) { return b.getBoundingClientRect().width; });
        return snap;
    }
    function fxMorph(snap) {
        if (!snap || !cardPanelBody) return false;
        var nums = cardPanelBody.querySelectorAll(FX_MORPH_NUM), vs = cardPanelBody.querySelectorAll(FX_BAR_V), hs = cardPanelBody.querySelectorAll(FX_BAR_H);
        if (!nums.length && !vs.length && !hs.length) return false;
        if (REDUCED) return true;
        var now = performance.now();
        if (cardPanelBody.__fxMorphAt && now - cardPanelBody.__fxMorphAt < 200) return true;   // the same redraw was just morphed by the other hook
        cardPanelBody.__fxMorphAt = now;
        var idx = {};
        Array.prototype.forEach.call(nums, function (el) {
            var k = el.className, i = idx[k] = (idx[k] === undefined ? 0 : idx[k] + 1);
            var old = snap.nums[k] ? snap.nums[k][i] : null;
            if (old) fxCountEl(el, old.value, old.group);
            else if (el.matches(FX_COUNT_SEL)) fxCountEl(el);   // a new big number counts up from 0
        });
        var grow = function (list, olds, horizontal) {
            var fresh = 0;
            Array.prototype.forEach.call(list, function (b, i) {
                var r = b.getBoundingClientRect(), size = horizontal ? r.width : r.height, old = olds[i];
                if (!(size > 0)) return;
                var from = old === undefined ? 0 : old;
                if (Math.abs(from - size) < 1) return;
                var opts = { duration: 560, delay: old === undefined ? Math.min(fresh++, 30) * 18 : 0, easing: EASE, fill: 'backwards' };
                if (window.SVGElement && b instanceof SVGElement) {   // an SVG bar scales from its base (height is not animatable there)
                    var sc = Math.min(from / size, 8);
                    fxAnimate(b, [
                        { transformBox: 'fill-box', transformOrigin: horizontal ? '0 50%' : '50% 100%', transform: horizontal ? 'scaleX(' + sc + ')' : 'scaleY(' + sc + ')' },
                        { transformBox: 'fill-box', transformOrigin: horizontal ? '0 50%' : '50% 100%', transform: 'none' }
                    ], opts);
                } else {
                    var prop = horizontal ? 'width' : 'height', f = {}, t = {};
                    f[prop] = from + 'px'; t[prop] = size + 'px';
                    fxAnimate(b, [f, t], opts);
                }
            });
        };
        grow(vs, snap.v, false);
        grow(hs, snap.h, true);
        return true;
    }

    // ---- A selection slides between buttons -----------------------------------------------------------------------------------------------------
    var FX_SEG_BTN = '.prog-seg-btn, .sr-seg-b, .ins-range, .cm-view, .wt-tab, .wt-segb, .lp-tab, .loc-tab, .set-tab, .cycle-me-opt';
    function fxIsOn(b) { return b.classList.contains('on') || b.classList.contains('is-active') || b.classList.contains('is-on'); }
    var fxSegPending = null;
    document.addEventListener('click', function (e) {
        if (REDUCED || !e.target.closest) return;
        var b = e.target.closest(FX_SEG_BTN);
        if (!b || fxIsOn(b) || !b.parentElement) return;
        var old = Array.prototype.filter.call(b.parentElement.children, function (x) { return x !== b && x.matches && x.matches(FX_SEG_BTN) && fxIsOn(x); })[0];
        if (!old) return;
        fxSegPending = { from: old.getBoundingClientRect(), group: b.parentElement.className, label: (b.textContent || '').trim(), at: Date.now() };
        if (fxSegObserver) fxSegObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        requestAnimationFrame(fxSegTry);
    }, true);
    // Watches the page only while a slide waits for its new button (a card that redraws after the network answers).
    var fxSegObserver = window.MutationObserver ? new MutationObserver(function () { if (fxSegPending) fxSegTry(); }) : null;
    function fxSegDone() { fxSegPending = null; if (fxSegObserver) fxSegObserver.disconnect(); }
    function fxSegTry() {
        var p = fxSegPending;
        if (!p) return;
        if (Date.now() - p.at > 2500) { fxSegDone(); return; }
        var best = null, bestD = Infinity;
        Array.prototype.forEach.call(document.querySelectorAll(FX_SEG_BTN), function (x) {
            if (!fxIsOn(x) || !x.parentElement || x.parentElement.className !== p.group || (x.textContent || '').trim() !== p.label) return;
            var r = x.getBoundingClientRect(), d = Math.abs(r.top - p.from.top) + Math.abs(r.left - p.from.left) / 4;
            if (r.width && d < bestD) { best = x; bestD = d; }
        });
        if (!best || bestD > 400) return;   // not drawn yet: fxSegObserver tries again on the next change
        fxSegDone();
        fxSegSlide(best, p.from);
    }
    function fxSegSlide(btn, from) {
        var host = btn.parentElement, to = btn.getBoundingClientRect(), hr = host.getBoundingClientRect();
        if (Math.abs(to.left - from.left) < 2 && Math.abs(to.top - from.top) < 2) return;
        var cs = getComputedStyle(btn);
        var pill = document.createElement('span');
        pill.className = 'fx-seg-pill';
        pill.style.background = cs.backgroundColor;
        pill.style.boxShadow = cs.boxShadow;
        pill.style.border = cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor;
        pill.style.borderRadius = cs.borderRadius;
        var ox = hr.left + host.clientLeft - host.scrollLeft, oy = hr.top + host.clientTop - host.scrollTop;
        var rel = getComputedStyle(host).position === 'static';
        host.classList.add('fx-seg-host');
        if (rel) host.classList.add('fx-seg-rel');
        btn.classList.add('fx-seg-target');
        host.appendChild(pill);
        var a = pill.animate([
            { left: (from.left - ox) + 'px', top: (from.top - oy) + 'px', width: from.width + 'px', height: from.height + 'px' },
            { left: (to.left - ox) + 'px', top: (to.top - oy) + 'px', width: to.width + 'px', height: to.height + 'px' }
        ], { duration: 340, easing: 'cubic-bezier(.3,1.25,.5,1)', fill: 'forwards' });
        a.onfinish = a.oncancel = function () { pill.remove(); btn.classList.remove('fx-seg-target'); host.classList.remove('fx-seg-host', 'fx-seg-rel'); };
    }

    // ---- Lists move instead of jumping ---------------------------------------------------------------------------------------------------------
    // A tap (or Enter) inside the card panel remembers where every list row was; when the card is redrawn, rows that are still there glide from their
    // old place to the new one and new rows pop in. Rows are matched by their text. Paging (handled by the slide in 03-motion-turns.js) is left alone.
    var fxListPending = null;
    function fxListKey(li) { return (li.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90); }
    function fxListSnap() {
        var map = {};
        Array.prototype.forEach.call(cardPanelBody.querySelectorAll('li, .plug-row'), function (li) {
            var k = fxListKey(li);
            if (!k) return;
            (map[k] = map[k] || []).push(li.getBoundingClientRect());
        });
        return map;
    }
    function fxListArm(e) {
        if (REDUCED || !cardPanelBody || !e.target.closest || !cardPanelBody.contains(e.target)) return;
        if (e.target.closest(FX_SEG_BTN + ', .wk-navbtn, .cm-nav, .lp-nav, .books-navbtn')) return;
        if (e.type === 'keydown' && e.key !== 'Enter') return;
        fxListPending = { at: Date.now(), rects: fxListSnap() };
    }
    document.addEventListener('click', fxListArm, true);
    document.addEventListener('keydown', fxListArm, true);
    function fxListPlay() {
        var p = fxListPending;
        if (!p || Date.now() - p.at > 2500) { fxListPending = null; return; }
        var rows = cardPanelBody.querySelectorAll('li, .plug-row'), seen = {}, moved = [], fresh = [], kept = 0;
        Array.prototype.forEach.call(rows, function (li) {
            var k = fxListKey(li), i = seen[k] = (seen[k] || 0) + 1, old = p.rects[k] && p.rects[k][i - 1];
            if (old) { kept++; moved.push([li, old]); } else fresh.push(li);
        });
        if (kept < Math.max(1, rows.length / 2)) { fxListPending = null; return; }   // a different view, not the same list changed
        var changed = fresh.length > 0 || moved.some(function (m) { var r = m[0].getBoundingClientRect(); return Math.abs(m[1].top - r.top) >= 1 || Math.abs(m[1].left - r.left) >= 1; });
        if (!changed) return;   // a spinner or a label changed, not the list: wait for the real redraw
        fxListPending = null;
        moved.forEach(function (m) {
            var now = m[0].getBoundingClientRect(), dx = m[1].left - now.left, dy = m[1].top - now.top;
            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
            fxAnimate(m[0], [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 380, easing: EASE });
        });
        fresh.slice(0, 12).forEach(function (li, i) {
            fxAnimate(li, [{ opacity: 0, transform: 'scale(.92) translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 30, easing: FX_SPRING, fill: 'backwards' });
        });
    }
    if (cardPanelBody && window.MutationObserver) {
        new MutationObserver(function () { if (fxListPending && !pendingSlide) fxListPlay(); }).observe(cardPanelBody, { childList: true, subtree: true });
    }

    // ---- Closing: dialogs, sheets, menus, overlays zoom out -------------------------------------------------------------------------------------
    // The page hides them at once (hidden / removed); a ghost of each plays the exit. MutationObserver callbacks run before the next paint, so the ghost
    // is there in the same frame the real one disappears.
    function fxModalOut(el) {
        var g = fxGhost(el, { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-in' });
        var card = g && g.querySelector('.modal-card, .insights-box, .ask-box');
        if (card) card.animate([{ transform: 'none' }, { transform: 'translateY(14px) scale(.94)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    }
    if (window.MutationObserver) {
        new MutationObserver(function (list) {
            if (REDUCED) return;
            list.forEach(function (m) {
                var el = m.target;
                if (m.oldValue !== null || !el.hidden || !el.classList) return;   // only "shown → hidden"
                if (el.classList.contains('modal')) fxModalOut(el);
                else if (el.classList.contains('card-sheet') && el.__fxRect) fxGhost(el, el.__fxRect, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(16px) scale(.95)' }], { duration: 200, easing: 'ease-in' });
            });
        }).observe(document.body, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true, subtree: true });
        new MutationObserver(function (list) {   // overlays the page removes outright (Insights) — direct children of <body> only
            if (REDUCED) return;
            list.forEach(function (m) {
                Array.prototype.forEach.call(m.removedNodes, function (n) {
                    if (n.nodeType === 1 && n.classList.contains('insights-overlay') && !n.__fxGone) { n.__fxGone = true; fxModalOut(n); }
                });
            });
        }).observe(document.body, { childList: true });
    }
    // The cards sheet is placed by script and has no size once hidden: remember where it was just before a tap or key can close it.
    function fxRememberSheet() {
        document.querySelectorAll('.card-sheet').forEach(function (s) { if (!s.hidden) s.__fxRect = s.getBoundingClientRect(); });
    }
    document.addEventListener('pointerdown', fxRememberSheet, true);
    document.addEventListener('keydown', fxRememberSheet, true);

    // A popup menu inside a <details> (topbar menu, composer menu) folds into its corner (animateDetails calls this before closing it).
    function fxMenuOut(details) {
        var pop = details.querySelector(':scope > .topbar-menu-pop, :scope > .composer-menu-pop');
        if (!pop) return;
        var up = pop.classList.contains('composer-menu-pop');
        fxGhost(pop, pop.getBoundingClientRect(), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9) translateY(' + (up ? 8 : -8) + 'px)' }],
            { duration: 170, easing: 'ease-in' });
    }

    // ---- Full screen grows from the card's place ----------------------------------------------------------------------------------------------
    function fxFlipBox(el, change) {
        if (REDUCED || !el || el.hidden) { change(); return; }
        var a = el.getBoundingClientRect();
        change();
        var b = el.getBoundingClientRect();
        if (!b.width || !b.height || (Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2 && Math.abs(a.top - b.top) < 2)) return;
        fxAnimate(el, [
            { transformOrigin: '0 0', transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + (a.width / b.width) + ',' + (a.height / b.height) + ')' },
            { transformOrigin: '0 0', transform: 'none' }
        ], { duration: 360, easing: EASE });
    }

    // ---- The theme spreads from where you tapped ----------------------------------------------------------------------------------------------
    function fxThemeChange(apply) {
        if (REDUCED || !document.startViewTransition) { apply(); return; }
        var p = fxLastPoint || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        var r = Math.hypot(Math.max(p.x, window.innerWidth - p.x), Math.max(p.y, window.innerHeight - p.y));
        try {
            var vt = document.startViewTransition(apply);
            vt.ready.then(function () {
                document.documentElement.animate({ clipPath: ['circle(0px at ' + p.x + 'px ' + p.y + 'px)', 'circle(' + r + 'px at ' + p.x + 'px ' + p.y + 'px)'] },
                    { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' });
            }).catch(function () {});
        } catch (e) { apply(); }
    }

    // ---- The rail: the button of the card you switched to spins its icon in -------------------------------------------------------------------
    var fxRailKind = null;
    function fxRailActive() {
        var rail = document.getElementById('cardRail');
        var on = rail && rail.querySelector('.rail-btn.is-active svg');
        var k = typeof panelKind !== 'undefined' ? panelKind : null;
        if (on && k && k !== fxRailKind) fxSpinIn(on, -120);
        fxRailKind = k;
    }

    // ---- Sending a message: the arrow flies off and comes back --------------------------------------------------------------------------------
    (function fxSendButton() {
        var send = document.getElementById('send');
        var form = send && send.form;
        if (!form) return;
        form.addEventListener('submit', function () {
            var svg = send.querySelector('svg');
            fxAnimate(svg, [
                { transform: 'none', opacity: 1 },
                { transform: 'translateY(-16px) scale(.7)', opacity: 0, offset: .45 },
                { transform: 'translateY(12px) scale(.7)', opacity: 0, offset: .55 },
                { transform: 'none', opacity: 1 }
            ], { duration: 520, easing: 'ease-in-out' });
        }, true);
    })();
