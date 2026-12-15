    // ---------- Push notifications ----------
    (function initNotifications() {
        var btn = document.getElementById('notifBtn');
        var modal = document.getElementById('notifModal');
        var body = document.getElementById('notifBody');
        var closeBtn = document.getElementById('notifClose');
        if (!btn || !modal || !body) return;

        var pushSupported = ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
        var config = null; // { supported, public_key, types }
        var target = body;  // where render() draws: the modal, or a panel of the Settings card (kachowNotifPanel)

        // iOS only allows push for the installed Home-Screen app.
        function isStandalone() {
            return window.navigator.standalone === true ||
                (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
        }
        function isiOS() { return /iP(hone|ad|od)/.test(navigator.userAgent); }

        // Self-heal: the server deletes a subscription the push service reports as gone (iOS rotates them), but the phone still believes it is
        // subscribed, so notifications stop with nothing to see. While permission is granted, make sure the phone has a subscription and the
        // server knows it (idempotent upsert) — on every app open, at most once every 6 hours, and on demand from the test button.
        function heal(force) {
            if (!pushSupported || !('Notification' in window) || Notification.permission !== 'granted') return Promise.resolve(false);
            try {
                var last = Number(localStorage.getItem('kachow-push-healed') || 0);
                if (!force && Date.now() - last < 6 * 3600 * 1000) return Promise.resolve(false);
            } catch (e) { /* storage blocked: just heal */ }
            return fetch('/api/push.php', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (cfg) {
                if (!cfg || !cfg.public_key || cfg.supported === false) return false;
                return navigator.serviceWorker.ready.then(function (reg) {
                    return reg.pushManager.getSubscription().then(function (sub) {
                        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.public_key) });
                    });
                }).then(function (sub) {
                    return api({ action: 'subscribe', subscription: sub.toJSON() });
                }).then(function () {
                    try { localStorage.setItem('kachow-push-healed', String(Date.now())); } catch (e) { /* ignore */ }
                    return true;
                });
            }).catch(function () { return false; });
        }
        heal(false);
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') heal(false); });

        btn.hidden = false;
        // The Settings card's Notifications panel draws the same controls into its own container.
        window.kachowNotifPanel = function (container) { target = container; render(); loadConfig(); };
        btn.addEventListener('click', openModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });

        function openModal() { target = body; modal.hidden = false; render(); loadConfig(); }
        function closeModal() { modal.hidden = true; }

        function urlBase64ToUint8Array(base64String) {
            var padding = '='.repeat((4 - base64String.length % 4) % 4);
            var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
            var raw = atob(base64);
            var arr = new Uint8Array(raw.length);
            for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
            return arr;
        }

        function api(payload) {
            return fetch('/api/push.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(payload),
            }).then(function (r) { return r.json(); });
        }

        function loadConfig() {
            fetch('/api/push.php', { credentials: 'same-origin' })
                .then(function (r) { return r.json(); })
                .then(function (data) { config = data; render(); })
                .catch(function () { /* leave placeholder */ });
        }

        function currentSubscription() {
            if (!pushSupported) return Promise.resolve(null);
            return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); });
        }

        function subscribe() {
            return navigator.serviceWorker.ready.then(function (reg) {
                return reg.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(config.public_key),
                });
            }).then(function (sub) {
                return api({ action: 'subscribe', subscription: sub.toJSON() });
            });
        }

        function unsubscribe() {
            return currentSubscription().then(function (sub) {
                if (!sub) return;
                var endpoint = sub.endpoint;
                return sub.unsubscribe().then(function () { return api({ action: 'unsubscribe', endpoint: endpoint }); });
            });
        }

        function render() {
            target.innerHTML = '';

            if (!pushSupported) {
                target.appendChild(note('This browser doesn\'t support notifications.'));
                return;
            }
            if (isiOS() && !isStandalone()) {
                target.appendChild(note('To get notifications on iPhone, add Kachow to your Home Screen (Share → Add to Home Screen), then open it from there.'));
                return;
            }
            if (config && config.supported === false) {
                target.appendChild(note('Notifications aren\'t configured on the server yet.'));
                return;
            }
            if (!config) {
                target.appendChild(note('Loading…'));
                return;
            }

            // Master enable row (reflects the actual browser subscription).
            var masterRow = row('Notifications on this device', 'Turn on to receive pushes here.');
            var masterSwitch = toggle(false, function (on) {
                masterSwitch.checkbox.disabled = true;
                (on ? requestAndSubscribe() : unsubscribe())
                    .catch(function () {})
                    .then(function () { masterSwitch.checkbox.disabled = false; refreshMaster(); });
            });
            masterRow.appendChild(masterSwitch);
            target.appendChild(masterRow);

            var typesWrap = document.createElement('div');
            typesWrap.id = 'notifTypes';
            target.appendChild(typesWrap);

            var testBtn = document.createElement('button');
            testBtn.className = 'notif-test';
            testBtn.type = 'button';
            testBtn.textContent = 'Send a test notification';
            testBtn.addEventListener('click', function () {
                testBtn.disabled = true;
                testBtn.textContent = 'Sending…';
                // A test that reaches nobody says why, re-registers this phone with the server, and tries once more.
                function why(r) {
                    if (!r || !r.devices) return 'The server had no device registered for you';
                    var bad = (r.results || []).filter(function (x) { return x.result !== 'ok'; })[0];
                    return bad ? (bad.result === 'expired' ? 'The phone\'s registration had expired' : 'The push service refused it' + (bad.detail ? ' (' + bad.detail + ')' : '')) : 'Not delivered';
                }
                function show(text, ms) {
                    testBtn.textContent = text;
                    setTimeout(function () { testBtn.disabled = false; testBtn.textContent = 'Send a test notification'; }, ms);
                }
                api({ action: 'test' }).then(function (r) {
                    if (r && r.sent) { show('Sent ✓', 2500); return; }
                    var first = why(r);
                    testBtn.textContent = first + ' — registering this phone again…';
                    return heal(true).then(function (healed) {
                        if (!healed) { show(first + '. Could not register this phone — check the notification permission in iOS settings.', 9000); return; }
                        return api({ action: 'test' }).then(function (r2) {
                            show(r2 && r2.sent ? 'Fixed: registered again, and the test was sent ✓' : 'Registered again, but it still failed: ' + why(r2), r2 && r2.sent ? 5000 : 9000);
                        });
                    });
                }).catch(function () { testBtn.disabled = false; testBtn.textContent = 'Send a test notification'; });
            });
            target.appendChild(testBtn);

            // Deep-linked test: a push that should open the work-week card on tap. Lets us
            // verify the notification → card path on demand (no waiting for a real nudge).
            var testCardBtn = document.createElement('button');
            testCardBtn.className = 'notif-test';
            testCardBtn.type = 'button';
            testCardBtn.textContent = 'Send a test card notification';
            testCardBtn.addEventListener('click', function () {
                testCardBtn.disabled = true;
                testCardBtn.textContent = 'Sending…';
                api({ action: 'test_card' }).then(function (r) {
                    testCardBtn.textContent = r && r.sent ? 'Sent ✓ — background the app, then tap it' : 'No device subscribed yet';
                    setTimeout(function () { testCardBtn.disabled = false; testCardBtn.textContent = 'Send a test card notification'; }, 4000);
                }).catch(function () { testCardBtn.disabled = false; testCardBtn.textContent = 'Send a test card notification'; });
            });
            target.appendChild(testCardBtn);

            function refreshMaster() {
                currentSubscription().then(function (sub) {
                    masterSwitch.checkbox.checked = !!sub;
                    testBtn.disabled = !sub;
                    testCardBtn.disabled = !sub;
                });
            }
            function renderTypes() {
                typesWrap.innerHTML = '';
                (config.types || []).forEach(function (t) {
                    var r = row(t.label, t.description);
                    var sw = toggle(t.enabled, function (on) {
                        sw.checkbox.disabled = true;
                        api({ action: 'set_pref', type: t.key, enabled: on })
                            .catch(function () { sw.checkbox.checked = !on; })
                            .then(function () { sw.checkbox.disabled = false; });
                    });
                    r.appendChild(sw);
                    typesWrap.appendChild(r);
                });
            }
            refreshMaster();
            renderTypes();
        }

        function requestAndSubscribe() {
            // iOS requires the permission request to come from this user gesture.
            return Notification.requestPermission().then(function (perm) {
                if (perm !== 'granted') throw new Error('denied');
                return subscribe();
            });
        }

        function note(text) {
            var d = document.createElement('div');
            d.className = 'notif-note';
            d.textContent = text;
            return d;
        }
        function row(title, sub) {
            var r = document.createElement('div');
            r.className = 'notif-row';
            var txt = document.createElement('div');
            txt.className = 'notif-row-text';
            var h = document.createElement('div'); h.className = 'notif-row-title'; h.textContent = title;
            var s = document.createElement('div'); s.className = 'notif-row-sub'; s.textContent = sub;
            txt.appendChild(h); txt.appendChild(s);
            r.appendChild(txt);
            return r;
        }
        // Returns the <label class="switch"> element; access the input via `.checkbox`.
        function toggle(checked, onChange) {
            var label = document.createElement('label');
            label.className = 'switch';
            var input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = !!checked;
            input.addEventListener('change', function () { onChange(input.checked); });
            var slider = document.createElement('span');
            slider.className = 'slider';
            label.appendChild(input);
            label.appendChild(slider);
            label.checkbox = input;
            return label;
        }
    })();

