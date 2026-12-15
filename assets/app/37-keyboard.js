    // The on-screen keyboard: the app is fitted to what is actually visible (visualViewport) and pinned to its top, so the header, the messages and the
    // composer all stay on screen above the keyboard instead of the page being shoved up under the notch (iOS keeps the layout viewport full-height).
    (function keyboardFit() {
        var vv = window.visualViewport, root = document.documentElement;
        if (!vv || !document.querySelector('.app') || root.hasAttribute('data-demo')) return;
        var raf = 0, settle = 0, offTimer = 0, kbH = 0, TEXT = 'input, textarea, [contenteditable="true"]';
        try { kbH = Number(localStorage.getItem('kachow.kbh')) || 0; } catch (e) { /* ignore */ }
        function fit() {
            raf = 0;
            var atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 90;
            root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
            // The page offset is compensated only once it has stopped moving: following iOS's own pan frame by frame made the whole app visibly chase it.
            clearTimeout(offTimer);
            offTimer = setTimeout(function () { root.style.setProperty('--vvt', Math.round(vv.offsetTop) + 'px'); }, 250);
            var kb = window.innerHeight - vv.height > 120;
            root.classList.toggle('kb-open', kb);
            if (kb) {   // remember how tall the keyboard is, once it has stopped moving, so the next time the app can make room BEFORE iOS pans the page
                clearTimeout(settle);
                settle = setTimeout(function () {
                    var h = Math.round(window.innerHeight - vv.height);
                    if (h > 120) { kbH = h; try { localStorage.setItem('kachow.kbh', String(h)); } catch (e) { /* ignore */ } }
                }, 350);
            }
            if (kb && (atBottom || !messages.querySelector('.msg'))) messages.scrollTop = atBottom ? messages.scrollHeight : 0;
            if (window.scrollY) window.scrollTo(0, 0);
        }
        function schedule() { if (!raf) raf = requestAnimationFrame(fit); }
        vv.addEventListener('resize', schedule);
        vv.addEventListener('scroll', schedule);
        window.addEventListener('scroll', function () { if (window.scrollY) window.scrollTo(0, 0); }, { passive: true });
        // Tapping a field: shrink the app to the space above the (remembered) keyboard at once. The focused field is then already in view, so iOS has no reason to
        // pan the whole page up (that pan was the "everything slides up from the bottom"). Leaving the field gives the space back at once.
        document.addEventListener('focusin', function (e) {
            if (!kbH || !e.target.matches || !e.target.matches(TEXT) || root.classList.contains('kb-open')) return;
            root.style.setProperty('--vvh', Math.round(window.innerHeight - kbH) + 'px');
            root.style.setProperty('--vvt', '0px');
            // The shrink was a prediction. If no keyboard really came (focus set from code, a hardware keyboard, a keyboard closed without a blur), take the
            // space back instead of leaving the app squeezed into the top of the screen.
            [700, 1600].forEach(function (ms) {
                setTimeout(function () {
                    if (window.innerHeight - vv.height > 120) return;
                    root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
                    root.style.setProperty('--vvt', Math.round(vv.offsetTop) + 'px');
                    root.classList.remove('kb-open');
                }, ms);
            });
        });
        document.addEventListener('focusout', function () {
            setTimeout(function () {
                if (document.activeElement && document.activeElement.matches && document.activeElement.matches(TEXT)) return;
                root.style.setProperty('--vvh', Math.round(window.innerHeight) + 'px');   // keyboard going away: take the whole screen back now, not after iOS reports it
                root.style.setProperty('--vvt', '0px');
                root.classList.remove('kb-open');
                setTimeout(schedule, 400);
            }, 60);
        });
        // Focus the message box ourselves WITHOUT letting iOS scroll / pan to it (the room above the keyboard is already made): no pan, nothing to slide.
        // Only when it is not focused yet, so placing the caret in text you have typed still works.
        if (input) {
            input.addEventListener('touchend', function (e) {
                if (document.activeElement === input || !e.cancelable) return;
                e.preventDefault();
                try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
            });
        }
        // Coming back to the app / rotating: re-measure (a keyboard that closed while away must not leave the app squeezed).
        document.addEventListener('visibilitychange', function () { if (!document.hidden) { schedule(); setTimeout(schedule, 400); } });
        window.addEventListener('pageshow', schedule);
        window.addEventListener('orientationchange', function () { setTimeout(schedule, 300); });
        root.classList.add('kb-fit');
        fit();
    })();
