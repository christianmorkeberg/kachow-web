    // ---- Email cards -------------------------------------------------------

    // Pull a friendly display name out of a "Name <addr@host>" header value.
    function senderName(from) {
        var s = String(from || '').trim();
        var m = s.match(/^\s*"?([^"<]+?)"?\s*<[^>]+>/);
        if (m) return m[1].trim();
        var addr = s.match(/<([^>]+)>/);
        return (addr ? addr[1] : s).trim();
    }

    // ISO date -> short local label ("14 Jul, 09:32"); falls back to raw.
    function emailDate(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso);
        return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
            + ', ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // A list of recent/searched emails; each row is clickable to prefill the composer.
    // Remember the last inbox list so an opened email can offer "← Inbox" (the panel
    // shows one card at a time now, so the list is otherwise replaced with no way back).
    var lastEmailListCard = null;

    function renderEmailList(card) {
        clearEmptyHint();
        lastEmailListCard = card;
        var wrap = document.createElement('div');
        wrap.className = 'plan-card email-card';

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = card.title || 'Email';
        wrap.appendChild(head);

        // Mailbox picker: "All" + one chip per connected mailbox; a tap reloads this list in place (api/email-list.php).
        var accounts = card.accounts || [];
        var chips = null;
        var list = document.createElement('div');
        list.className = 'email-list';
        function drawChips() {
            chips.innerHTML = '';
            [{ id: null, label: daText('All', 'Alle'), email: '' }].concat(accounts).forEach(function (a) {
                var on = (card.account_id == null ? null : Number(card.account_id)) === a.id;
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'di-chip' + (on ? ' on' : '');
                b.textContent = a.label;
                if (a.email) b.title = a.email;
                b.addEventListener('click', function () { if (!on) switchMailbox(a.id, b); });
                chips.appendChild(b);
            });
        }
        function switchMailbox(id, btn) {
            var url = '/api/email-list.php?account=' + (id == null ? '' : encodeURIComponent(id)) + (card.query ? '&q=' + encodeURIComponent(card.query) : '');
            list.classList.add('is-loading');
            if (btn) btn.disabled = true;
            fetch(url, { credentials: 'same-origin' })
                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
                .then(function (r) {
                    list.classList.remove('is-loading');
                    if (r.ok && r.d && r.d.card) {
                        card.account_id = r.d.card.account_id;
                        card.items = r.d.card.items;
                        card.title = r.d.card.title;
                        head.textContent = card.title || 'Email';
                        drawChips();
                        fillList();
                        if (r.d.failed && r.d.failed.length) toast(daText('Could not reach: ', 'Kunne ikke nå: ') + r.d.failed.map(function (f) { return f.account; }).join(', '));
                    } else {
                        if (btn) btn.disabled = false;
                        toast((r.d && r.d.error) || daText('Could not load that mailbox.', 'Kunne ikke hente den postkasse.'));
                    }
                })
                .catch(function () { list.classList.remove('is-loading'); if (btn) btn.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
        }
        if (accounts.length > 1) {
            chips = document.createElement('div');
            chips.className = 'di-chips email-boxes';
            drawChips();
            wrap.appendChild(chips);
        }
        wrap.appendChild(list);

        function acctLabel(m) {
            for (var i = 0; i < accounts.length; i++) if (accounts[i].id === m.account_id) return accounts[i].label;
            return '';
        }
        function fillList() {
            list.innerHTML = '';
            var items = card.items || [];
            if (!items.length) {
                var empty = document.createElement('div');
                empty.className = 'email-empty';
                empty.textContent = daText('Nothing to show.', 'Intet at vise.');
                list.appendChild(empty);
            }
            items.forEach(function (m) {
                var row = document.createElement('button');
                row.type = 'button';
                row.className = 'email-row' + (m.unread ? ' unread' : '');

                var top = document.createElement('div');
                top.className = 'email-row-top';
                var who = document.createElement('span');
                who.className = 'email-from';
                who.textContent = senderName(m.from) || '(unknown)';
                var when = document.createElement('span');
                when.className = 'email-date';
                when.textContent = emailDate(m.date);
                top.appendChild(who);
                top.appendChild(when);

                var subj = document.createElement('div');
                subj.className = 'email-subject';
                subj.textContent = m.subject || '(no subject)';

                var snip = document.createElement('div');
                snip.className = 'email-snippet';
                snip.textContent = m.snippet || '';

                row.appendChild(top);
                row.appendChild(subj);
                row.appendChild(snip);
                // In an "All" list each mail says which mailbox it is in.
                if (card.account_id == null && accounts.length > 1 && acctLabel(m)) {
                    var tag = document.createElement('span');
                    tag.className = 'email-acct';
                    tag.textContent = acctLabel(m);
                    top.insertBefore(tag, when);
                }
                row.addEventListener('click', function () { openEmail(m.account_id != null ? m.account_id : card.account_id, m); });   // a merged list: each mail knows its own mailbox
                list.appendChild(row);
            });
        }
        fillList();

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // Clicking a listed email opens it in full, inline — a direct read (no assistant
    // round-trip, so it's instant and free).
    function openEmail(accountId, m) {
        clearEmptyHint();
        var wasUnread = !!m.unread;
        // Optimistically mark read: mutate the item in the stored inbox card (same
        // object), so returning via "← Inbox" shows it as read with no re-fetch.
        m.unread = false;
        var loading = addMessage('Opening…', 'assistant');
        loading.classList.add('typing');
        fetch('/api/email-read.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ account_id: accountId != null ? accountId : undefined, id: m.id, unread: wasUnread }),
        })
            .then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, d: d }; }); })
            .then(function (r) {
                loading.remove();
                if (r.ok && r.d && r.d.card) {
                    presentCard(r.d.card);
                } else {
                    if (r.d && r.d.debug) console.error('[Kachow] email-read.php:', r.d.debug);
                    addMessage((r.d && r.d.error) || 'Could not open that email.', 'error');
                }
            })
            .catch(function () { loading.remove(); addMessage('Network error opening the email.', 'error'); });
    }

    // Drop a reply instruction into the composer; the assistant drafts it (it can
    // re-fetch the thread by sender/subject via its tools).
    function prefillReply(card) {
        input.value = 'Draft a reply to ' + (senderName(card.from) || 'them')
            + ' about "' + (card.subject || '(no subject)') + '": ';
        autogrow();
        input.focus();
        var len = input.value.length;
        try { input.setSelectionRange(len, len); } catch (e) { /* ignore */ }
    }

    // A single opened email with its body.
    // Render an email's original HTML safely: a sandboxed iframe with a strict CSP so
    // nothing executes and no remote script/frame loads. Images + inline styles are
    // allowed so the mail looks right; JS is neutralised twice over (sandbox without
    // allow-scripts, and CSP script-src 'none'). allow-same-origin is granted only so we
    // can measure the content height — with scripts disabled it still can't escape.
    function buildHtmlEmailBody(html) {
        var frame = document.createElement('iframe');
        frame.className = 'email-html';
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.setAttribute('title', 'Email content');
        var csp = '<meta http-equiv="Content-Security-Policy" content="'
            + "default-src 'none'; img-src https: data: cid:; style-src 'unsafe-inline'; font-src https: data:; media-src https: data:"
            + '">';
        var head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            + '<style>html,body{margin:0;padding:8px;background:#fff;color:#111;'
            + 'font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;overflow-wrap:break-word;}'
            + 'img{max-width:100%;height:auto;}a{color:#0b57d0;}</style>';
        frame.srcdoc = '<!doctype html><html><head>' + csp + head + '</head><body>' + html + '</body></html>';
        frame.addEventListener('load', function () {
            try {
                var doc = frame.contentDocument;
                if (doc && doc.body) {
                    frame.style.height = Math.min(doc.body.scrollHeight + 16, 640) + 'px';
                }
            } catch (e) { /* opaque origin — keep default height */ }
        });
        return frame;
    }

    function renderEmail(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card email-open';

        // Back to the inbox overview (the panel replaced it when this email opened).
        if (lastEmailListCard) {
            var back = document.createElement('button');
            back.type = 'button';
            back.className = 'email-back-btn';
            back.textContent = '← Inbox';
            back.addEventListener('click', function () { presentCard(lastEmailListCard); });
            wrap.appendChild(back);
        }

        var subj = document.createElement('div');
        subj.className = 'plan-card-title';
        subj.textContent = card.subject || '(no subject)';
        wrap.appendChild(subj);

        var meta = document.createElement('div');
        meta.className = 'email-meta';
        meta.textContent = senderName(card.from) + '  ·  ' + emailDate(card.date);
        wrap.appendChild(meta);

        var files = Array.isArray(card.attachments) ? card.attachments : [];
        if (card.body_html) {
            wrap.appendChild(buildHtmlEmailBody(card.body_html));
        } else if (card.body || !files.length) {   // an email that is only an attached file has no text: the files below are the content
            var body = document.createElement('pre');
            body.className = 'email-body';
            body.textContent = card.body || '(no text content)';
            wrap.appendChild(body);
        }

        // The attached files: one button each, downloads the file (on iPhone through the share sheet, see downloadUrl).
        if (files.length) {
            var fileList = document.createElement('div');
            fileList.className = 'email-files';
            files.forEach(function (f) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'email-attach';
                var kb = f.size ? ' · ' + (f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB') : '';
                setIconText(btn, 'file-down', (f.filename || 'Attachment') + kb);
                btn.addEventListener('click', function () {
                    downloadUrl('/api/email-attachment.php?id=' + encodeURIComponent(card.id) + '&att=' + encodeURIComponent(f.id)
                        + (card.account_id != null ? '&account_id=' + encodeURIComponent(card.account_id) : ''));
                });
                fileList.appendChild(btn);
            });
            wrap.appendChild(fileList);
        }

        var actions = document.createElement('div');
        actions.className = 'email-actions';
        var reply = document.createElement('button');
        reply.type = 'button';
        reply.className = 'email-reply-btn';
        setIconText(reply, 'undo-2', 'Reply');
        reply.addEventListener('click', function () { prefillReply(card); });
        actions.appendChild(reply);
        wrap.appendChild(actions);

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // A draft (editable) or a sent confirmation (read-only).
    function renderEmailDraft(card) {
        clearEmptyHint();
        var editable = card.send_enabled && !card.sent;
        var wrap = document.createElement('div');
        wrap.className = 'plan-card email-draft' + (card.sent ? ' sent' : '');

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = card.title || (card.sent ? 'Email sent' : 'Draft');
        wrap.appendChild(head);

        // From is fixed (the sending account); shown read-only.
        if (card.from) {
            var fromRow = document.createElement('div');
            fromRow.className = 'email-meta';
            fromRow.textContent = 'From: ' + card.from;
            wrap.appendChild(fromRow);
        }

        var inputs = {};
        // Editable field (single-line input or textarea); read-only <div> once sent.
        function field(label, key, value, multiline) {
            value = value || '';
            if (!editable) {
                if (!value) return;
                var r = document.createElement('div');
                r.className = 'email-meta' + (multiline ? ' email-body' : '');
                r.textContent = multiline ? value : (label + ': ' + value);
                wrap.appendChild(r);
                return;
            }
            var lab = document.createElement('label');
            lab.className = 'email-field';
            var span = document.createElement('span');
            span.className = 'email-field-label';
            span.textContent = label;
            lab.appendChild(span);
            var inp = multiline ? document.createElement('textarea') : document.createElement('input');
            if (!multiline) inp.type = 'text';
            inp.className = 'email-field-input' + (multiline ? ' email-field-body' : '');
            inp.value = value;
            if (multiline) inp.rows = 6;
            lab.appendChild(inp);
            wrap.appendChild(lab);
            inputs[key] = inp;
        }

        field('To', 'to', card.to, false);
        field('Cc', 'cc', card.cc, false);
        field('Subject', 'subject', card.subject, false);
        field('Message', 'body', card.body, true);

        // Attached files (e.g. a timesheet PDF): shown as a chip that opens the file.
        var attach = (card.attachments && card.attachments[0]) || null;
        if (attach) {
            var chip = document.createElement('a');
            chip.className = 'email-attach';
            chip.href = attach.url || '#';
            chip.target = '_blank';
            chip.rel = 'noopener';
            setIconText(chip, 'file-down', attach.name || 'Attachment');
            wrap.appendChild(chip);
        }

        var note = null;
        if (card.note) {
            note = document.createElement('div');
            note.className = 'email-note';
            note.textContent = card.note;
            wrap.appendChild(note);
        }

        // Human-in-the-loop Send: only when sending is enabled and not already sent.
        if (editable) {
            var actions = document.createElement('div');
            actions.className = 'email-actions';
            var sendBtnEl = document.createElement('button');
            sendBtnEl.type = 'button';
            sendBtnEl.className = 'email-send-btn';
            sendBtnEl.textContent = 'Send';
            var status = document.createElement('span');
            status.className = 'email-send-status';

            sendBtnEl.addEventListener('click', function () {
                var to = inputs.to ? inputs.to.value.trim() : card.to;
                var bodyVal = inputs.body ? inputs.body.value : card.body;
                if (!to || !bodyVal.trim()) {
                    status.textContent = 'Add a recipient and a message first.';
                    return;
                }
                sendBtnEl.disabled = true;
                sendBtnEl.textContent = 'Sending…';
                status.textContent = '';
                fetch('/api/email-send.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        account_id: card.account_id != null ? card.account_id : undefined,
                        draft_id: card.draft_id || undefined,
                        to: to,
                        cc: inputs.cc ? inputs.cc.value.trim() : card.cc,
                        subject: inputs.subject ? inputs.subject.value : card.subject,
                        body: bodyVal,
                        thread_id: card.thread_id || undefined,
                        attach_url: attach ? attach.url : undefined,
                    }),
                })
                    .then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, d: d }; }); })
                    .then(function (r) {
                        if (r.ok && r.d && r.d.sent) {
                            // Collapse to a read-only "sent" view.
                            Object.keys(inputs).forEach(function (k) { inputs[k].disabled = true; });
                            actions.remove();
                            wrap.classList.add('sent');
                            head.textContent = 'Email sent';
                            if (note) note.textContent = 'Sent ✓';
                        } else {
                            if (r.d && r.d.debug) console.error('[Kachow] email-send.php:', r.d.debug);
                            sendBtnEl.disabled = false;
                            sendBtnEl.textContent = 'Send';
                            status.textContent = (r.d && r.d.error) || 'Could not send.';
                        }
                    })
                    .catch(function () {
                        sendBtnEl.disabled = false;
                        sendBtnEl.textContent = 'Send';
                        status.textContent = 'Network error.';
                    });
            });

            actions.appendChild(sendBtnEl);
            actions.appendChild(status);
            wrap.appendChild(actions);
        }

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

