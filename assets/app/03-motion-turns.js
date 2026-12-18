    // ---------- Motion: things open, close and slide instead of jumping (all of it off with "reduce motion") ----------
    var REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var bulkLoad = false;           // a whole conversation is being drawn: its messages appear at once, only live ones slide in
    var EASE = 'cubic-bezier(.2,.8,.2,1)';

    // Every <details> (settings categories, work-card details, diagnostics…) opens and folds with a height animation instead of snapping.
    function animateDetails(d) {
        var sum = d.querySelector(':scope > summary');
        if (!sum || d.__anim) return false;
        var opening = !d.open;
        var inner = d.querySelector(':scope > .sg-body');   // a section with a body wrapper: only the body moves (the header never jumps)
        if (inner) {
            var dur = 280, a;
            if (opening) {
                d.open = true;
                var h = inner.getBoundingClientRect().height;
                inner.style.overflow = 'hidden';
                a = inner.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: dur, easing: EASE });
            } else {
                var h0 = inner.getBoundingClientRect().height;
                d.classList.add('is-closing');
                inner.style.overflow = 'hidden';
                a = inner.animate([{ height: h0 + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
            }
            d.__anim = a;
            var fin = function () {
                d.__anim = null;
                inner.style.overflow = '';
                if (!opening) { d.open = false; d.classList.remove('is-closing'); a.cancel(); }
            };
            a.onfinish = fin; a.oncancel = function () { d.__anim = null; inner.style.overflow = ''; };
            return true;
        }
        if (!opening) fxMenuOut(d);   // a popup menu inside it folds into its corner (38-motion.js)
        var startH = d.getBoundingClientRect().height, endH;
        if (opening) { d.open = true; endH = d.getBoundingClientRect().height; }
        else { d.open = false; endH = d.getBoundingClientRect().height; d.open = true; d.classList.add('is-closing'); }
        if (Math.abs(endH - startH) < 2) { if (!opening) { d.open = false; d.classList.remove('is-closing'); } return true; }
        var keep = { o: d.style.overflow, b: d.style.boxSizing };
        d.style.overflow = 'hidden';
        d.style.boxSizing = 'border-box';
        var a2 = d.animate([{ height: startH + 'px' }, { height: endH + 'px' }], { duration: Math.max(180, Math.min(340, 140 + Math.abs(endH - startH) * 0.35)), easing: EASE });
        d.__anim = a2;
        var done = function () {
            d.__anim = null;
            d.style.overflow = keep.o; d.style.boxSizing = keep.b;
            if (!opening) { d.open = false; d.classList.remove('is-closing'); }
        };
        a2.onfinish = done; a2.oncancel = done;
        return true;
    }
    document.addEventListener('click', function (e) {
        if (REDUCED || !e.target.closest) return;
        var sum = e.target.closest('summary');
        if (!sum || !sum.parentElement || sum.parentElement.tagName !== 'DETAILS' || sum.parentElement.hasAttribute('data-noanim')) return;
        if (e.target.closest('a, button, input, select, textarea, label') && e.target.closest('a, button, input, select, textarea, label') !== sum) return;   // a control inside the summary does its own thing
        if (animateDetails(sum.parentElement)) e.preventDefault();
    });

    // Paging through something (Week / Month / Year, ‹ ›, tabs): a card with numbers and bars keeps its place and only those change (fxMorph, 38-motion.js); the rest
    // (tabs, a calendar grid) slides in from the side you went towards.
    var pendingSlide = null, slideTimer = null;
    document.addEventListener('click', function (e) {
        if (REDUCED || !cardPanelBody || !e.target.closest) return;
        var b = e.target.closest('.prog-seg-btn, .cm-view, .wk-navbtn, .cm-nav, .lp-nav, .books-navbtn, .loc-tab, .set-tab');
        if (!b || !cardPanelBody.contains(b)) return;
        var dir = 0;
        if (b.dataset.dir) dir = Number(b.dataset.dir) || 0;
        else if (b.parentNode) {
            var sibs = Array.prototype.slice.call(b.parentNode.children), on = -1;
            sibs.forEach(function (x, i) { if (on < 0 && x.classList.contains('on')) on = i; });
            var i0 = sibs.indexOf(b);
            dir = on < 0 || i0 === on ? 0 : (i0 > on ? 1 : -1);
        }
        pendingSlide = { dir: dir, at: Date.now(), tab: !!b.matches('.loc-tab, .set-tab, .cm-view'), snap: fxMorphSnap() };
    }, true);
    function initPagingSlide() {
        if (!cardPanelBody || !window.MutationObserver) return;
        function slide(p) {
            var root = cardPanelBody.firstElementChild;
            if (!root) return;
            if (!p.tab && fxMorph(p.snap)) return;   // only the numbers and bars change
            Array.prototype.forEach.call(root.children, function (k) {
                if (k.matches('.prog-controls, .cm-views, .set-tabs, .wk-monthnav, .plan-card-title, .prog-seg')) return;
                k.animate([{ opacity: 0, transform: 'translateX(' + (p.dir * 34) + 'px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
            });
            fxEnter(cardPanelBody);   // the new period's bars grow and its totals count up
        }
        new MutationObserver(function () {
            if (!pendingSlide) return;
            clearTimeout(slideTimer);
            var p = pendingSlide;
            // A switch that redraws on the spot (the programme buttons of the Plugs card) is slid in right away, before the browser paints the new content once: waiting 50 ms
            // showed it, then jumped it out and in again. A switch that waits for the network keeps the short wait, so the slide lands on what finally arrived.
            if (Date.now() - p.at < 40) {
                pendingSlide = null;
                slide(p);
                return;
            }
            slideTimer = setTimeout(function () {
                var q = pendingSlide;
                pendingSlide = null;
                if (!q || Date.now() - q.at > 2500) return;
                slide(q);
            }, 50);
        }).observe(cardPanelBody, { childList: true, subtree: true });
    }

    // Tags a rendered message with its DB id (enabling "report to developer") and,
    // for assistant turns, appends a collapsible diagnostics panel (shown only in
    // developer mode via CSS).
    // ---- What the assistant is doing (dev idea: show tools used live) ----------------
    // Tool name → icon + a short sentence, derived rather than hand-listed for all ~115
    // tools: the DOMAIN (a word in the name) picks the icon + object, the VERB prefix picks
    // the action; a few tools get their own phrasing. EN/DA via daText.
    var TOOL_DOMAINS = [
        [/weather|forecast/,                    'cloud-sun',     'the weather',        'vejret'],
        [/calendar/,                            'calendar',      'your calendar',      'din kalender'],
        [/shopping|_item$|checked_items/,       'shopping-cart', 'the shopping list',  'indkøbslisten'],
        [/workout|exercise|week_plan/,          'dumbbell',      'your training',      'din træning'],
        [/work_log|work_time/,                  'notebook-pen',  'your work log',      'din arbejdslog'],
        [/work_|clock/,                         'clock',         'your work hours',    'dine arbejdstimer'],
        [/email/,                               'mail',          'your email',         'din mail'],
        [/cycle|period/,                        'moon',          'your cycle',         'din cyklus'],
        [/vinyl/,                               'disc-3',        'your records',       'dine plader'],
        [/wishlist/,                            'gift',          'the wishlist',       'ønskelisten'],
        [/receipt|expense/,                     'receipt',       'your expenses',      'dine udgifter'],
        [/invoice|income/,                      'file-text',     'your income',        'dine indtægter'],
        [/owner_draw/,                          'wallet',        'owner draws',        'hævninger'],
        [/books/,                               'book-open',     'your books',         'dit regnskab'],
        [/cash/,                                'landmark',      'your cash position', 'din likviditet'],
        [/moms/,                                'percent',       'your VAT',           'din moms'],
        [/profit_loss/,                         'trending-up',   'profit & loss',      'resultatet'],
        [/mileage|trip|driving/,                'car',           'your driving log',   'din kørsel'],
        [/dev_idea/,                            'lightbulb',     'the dev backlog',    'udviklingslisten'],
        [/feedback|diagnostics/,                'wrench',        'feedback',           'feedback'],
        [/reminder/,                            'alarm-clock',   'reminders',          'påmindelser'],
        [/about_me/,                            'brain',         'what I know about you', 'hvad jeg ved om dig'],
        [/instruction/,                         'list-checks',   'your preferences',   'dine præferencer'],
        [/connection|invite/,                   'users',         'your connections',   'dine forbindelser'],
        [/setting|appearance|my_name|company/,  'settings',      'your settings',      'dine indstillinger'],
        [/home_/,                               'house',         'your home devices',  'dine hjemmeenheder'],
        [/chart/,                               'chart-column',  'a chart',            'en graf']
    ];
    // Every tool has its own line (the generic verb + domain fallback below only catches tools added later).
    var TOOL_TEXT = {
        accept_connection_request: ['Accepting the connection request', 'Accepterer forbindelsesanmodningen'],
        add_expense: ['Saving the expense', 'Gemmer udgiften'],
        add_income: ['Saving the income', 'Gemmer indtægten'],
        add_owner_draw: ['Recording the owner draw', 'Registrerer ejeruddraget'],
        add_plan_exercise: ['Adding an exercise to the plan', 'Tilføjer en øvelse til planen'],
        add_program_days: ['Adding days to the programme', 'Tilføjer dage til programmet'],
        add_to_shopping_list: ['Adding to the shopping list', 'Lægger på indkøbslisten'],
        add_vinyl: ['Adding the record to your collection', 'Tilføjer pladen til din samling'],
        add_wishlist_item: ['Adding to the wishlist', 'Tilføjer til ønskelisten'],
        attach_email_file: ['Attaching the file to the email', 'Vedhæfter filen til mailen'],
        cancel_reminder: ['Cancelling the reminder', 'Annullerer påmindelsen'],
        cancel_scheduled_task: ['Cancelling the scheduled task', 'Annullerer den planlagte opgave'],
        check_off_exercise: ['Ticking off exercises', 'Afkrydser øvelser'],
        check_off_item: ['Ticking off on the list', 'Afkrydser på listen'],
        clear_checked_items: ['Clearing the ticked items', 'Rydder de afkrydsede'],
        create_invite: ['Creating an invitation', 'Opretter en invitation'],
        create_routine: ['Creating the routine', 'Opretter rutinen'],
        create_workout_plan: ['Creating the workout plan', 'Opretter træningsplanen'],
        delete_calendar_event: ['Deleting the calendar event', 'Sletter kalenderbegivenheden'],
        delete_place: ['Deleting the place', 'Sletter stedet'],
        delete_receipt: ['Deleting the receipt', 'Sletter kvitteringen'],
        delete_shopping_list: ['Deleting the shopping list', 'Sletter indkøbslisten'],
        delete_training_program: ['Deleting the training programme', 'Sletter træningsprogrammet'],
        delete_trip: ['Deleting the trip', 'Sletter turen'],
        delete_wishlist_item: ['Removing from the wishlist', 'Fjerner fra ønskelisten'],
        delete_work_event: ['Deleting the work entry', 'Sletter arbejdsregistreringen'],
        delete_workout: ['Deleting the workout', 'Sletter træningen'],
        delete_workout_plan: ['Deleting the workout plan', 'Sletter træningsplanen'],
        explain_capabilities: ['Listing what I can do', 'Gennemgår hvad jeg kan'],
        export_data: ['Building the export', 'Laver eksporten'],
        export_expenses_csv: ['Exporting the expenses', 'Eksporterer udgifterne'],
        export_work_log: ['Exporting the work log', 'Eksporterer arbejdsloggen'],
        find_program_in_memory: ['Looking for a saved programme in memory', 'Leder efter et gemt program i hukommelsen'],
        forget_about_me: ['Forgetting that', 'Glemmer det'],
        forget_instruction: ['Removing the preference', 'Fjerner præferencen'],
        get_about_me: ['Recalling what I know about you', 'Husker hvad jeg ved om dig'],
        get_appearance: ['Checking your appearance settings', 'Tjekker dine udseendeindstillinger'],
        get_books: ['Opening your books', 'Åbner dit regnskab'],
        get_calendar_events: ['Reading your calendar', 'Læser din kalender'],
        get_cash: ['Checking your cash position', 'Tjekker din kassebeholdning'],
        get_connected_calendar: ['Reading their calendar', 'Læser deres kalender'],
        get_connected_cycle: ['Checking their cycle', 'Tjekker deres cyklus'],
        get_connected_vinyls: ['Looking at their records', 'Kigger på deres plader'],
        get_connected_wishlist: ['Reading their wishlist', 'Læser deres ønskeliste'],
        get_connected_work_hours: ['Checking their work hours', 'Tjekker deres arbejdstimer'],
        get_connected_workout_plan: ['Reading their workout plan', 'Læser deres træningsplan'],
        get_connected_workout_progress: ['Checking their training progress', 'Tjekker deres træningsfremgang'],
        get_connected_workouts: ['Reading their workouts', 'Læser deres træninger'],
        get_cycle_status: ['Checking your cycle', 'Tjekker din cyklus'],
        get_expenses: ['Reading your expenses', 'Læser dine udgifter'],
        get_income: ['Reading your income', 'Læser dine indtægter'],
        get_instructions: ['Reading your preferences', 'Læser dine præferencer'],
        get_location_day: ['Reading your day on the map', 'Læser din dag på kortet'],
        get_location_tracking_setup: ['Checking the location tracking setup', 'Tjekker opsætningen af positionssporing'],
        get_mileage: ['Reading your driving log', 'Læser din kørebog'],
        get_moms: ['Working out the VAT', 'Beregner momsen'],
        get_owner_draws: ['Reading the owner draws', 'Læser ejeruddragene'],
        get_profit_loss: ['Working out profit and loss', 'Beregner resultatet'],
        get_sensor_setup: ['Checking the sensor setup', 'Tjekker sensoropsætningen'],
        get_settings: ['Reading your settings', 'Læser dine indstillinger'],
        get_shopping_list: ['Opening the shopping list', 'Åbner indkøbslisten'],
        get_stays: ['Reading your stays', 'Læser dine ophold'],
        get_thermostats: ['Checking the thermostats', 'Tjekker termostaterne'],
        get_training_program: ['Opening your training programme', 'Åbner dit træningsprogram'],
        get_trips: ['Reading your trips', 'Læser dine ture'],
        get_vinyls: ['Looking through your records', 'Kigger dine plader igennem'],
        get_voice_log: ['Reading the voice log', 'Læser stemmeloggen'],
        get_week_plan: ['Checking the week’s training', 'Tjekker ugens træning'],
        get_wishlist: ['Reading the wishlist', 'Læser ønskelisten'],
        get_work_hours: ['Adding up your work hours', 'Lægger dine arbejdstimer sammen'],
        get_work_log: ['Reading your work log', 'Læser din arbejdslog'],
        get_workout_history: ['Reading your workout history', 'Læser din træningshistorik'],
        get_workout_plan: ['Checking the day’s training', 'Tjekker dagens træning'],
        get_workout_progress: ['Checking your progress', 'Tjekker din fremgang'],
        hue_color: ['Setting the light colour', 'Sætter lysets farve'],
        insert_calendar_event: ['Adding the event to your calendar', 'Lægger begivenheden i din kalender'],
        list_calendars: ['Listing your calendars', 'Finder dine kalendere'],
        list_connections: ['Listing your connections', 'Finder dine forbindelser'],
        list_dev_ideas: ['Reading the dev ideas', 'Læser udviklingsidéerne'],
        list_email_accounts: ['Listing your mailboxes', 'Finder dine postkasser'],
        list_feedback: ['Reading the error reports', 'Læser fejlrapporterne'],
        list_places: ['Listing your places', 'Finder dine steder'],
        list_reminders: ['Listing your reminders', 'Finder dine påmindelser'],
        list_scheduled_tasks: ['Listing your scheduled tasks', 'Finder dine planlagte opgaver'],
        list_shopping_lists: ['Listing your shopping lists', 'Finder dine indkøbslister'],
        log_connected_workout: ['Logging a workout for them', 'Logger en træning for dem'],
        log_cycle_day: ['Logging the cycle day', 'Logger cyklusdagen'],
        log_period: ['Logging the period', 'Logger menstruationen'],
        log_trip: ['Logging the trip', 'Logger turen'],
        log_work_event: ['Logging the work entry', 'Logger arbejdsregistreringen'],
        log_work_time: ['Logging the work time', 'Logger arbejdstiden'],
        log_workout: ['Logging your sets', 'Logger dine sæt'],
        mark_emails_read: ['Marking the emails as read', 'Markerer mails som læst'],
        mark_expense_reimbursed: ['Marking the expense as reimbursed', 'Markerer udgiften som refunderet'],
        mark_invoice_paid: ['Marking the invoice as paid', 'Markerer fakturaen som betalt'],
        merge_exercises: ['Merging the exercises', 'Slår øvelserne sammen'],
        note_dev_idea: ['Saving the dev idea', 'Gemmer udviklingsidéen'],
        notify_me: ['Setting up the notification', 'Sætter notifikationen op'],
        rate_vinyl: ['Rating the record', 'Bedømmer pladen'],
        record_cash_movement: ['Recording the cash movement', 'Registrerer kassebevægelsen'],
        update_cash_movement: ['Correcting the cash movement', 'Retter kassebevægelsen'],
        delete_cash_movement: ['Deleting the cash movement', 'Sletter kassebevægelsen'],
        update_work_session: ['Changing the work session', 'Ændrer arbejdssessionen'],
        get_change_log: ['Checking what was changed', 'Tjekker hvad der er ændret'],
        restore_change: ['Restoring the change', 'Gendanner ændringen'],
        get_call_log: ['Reading the log', 'Læser loggen'],
        set_work_schedule: ['Saving the work schedule', 'Gemmer arbejdsplanen'],
        get_work_balance: ['Checking ahead/behind', 'Tjekker plus/minus'],
        add_work_absence: ['Marking days off', 'Markerer fridage'],
        delete_work_absence: ['Removing days off', 'Fjerner fridage'],
        suggest_work_holidays: ['Looking up public holidays', 'Slår helligdage op'],
        refresh_home_devices: ['Refreshing your home devices', 'Opdaterer dine hjemmeenheder'],
        remember_instruction: ['Saving the preference', 'Gemmer præferencen'],
        remove_connection: ['Removing the connection', 'Fjerner forbindelsen'],
        remove_dev_idea: ['Removing the dev idea', 'Fjerner udviklingsidéen'],
        remove_from_shopping_list: ['Taking it off the shopping list', 'Tager det af indkøbslisten'],
        remove_period: ['Removing the period', 'Fjerner menstruationen'],
        remove_plan_exercise: ['Removing an exercise from the plan', 'Fjerner en øvelse fra planen'],
        remove_program_days: ['Removing days from the programme', 'Fjerner dage fra programmet'],
        remove_vinyl: ['Removing the record', 'Fjerner pladen'],
        resolve_feedback: ['Resolving the error report', 'Lukker fejlrapporten'],
        run_routine: ['Running the routine', 'Kører rutinen'],
        save_place: ['Saving the place', 'Gemmer stedet'],
        save_region: ['Saving the region', 'Gemmer området'],
        save_training_program: ['Saving the training programme', 'Gemmer træningsprogrammet'],
        schedule_task: ['Scheduling the task', 'Planlægger opgaven'],
        send_connection_request: ['Sending the connection request', 'Sender forbindelsesanmodningen'],
        set_company_profile: ['Saving your company details', 'Gemmer dine firmaoplysninger'],
        set_dev_idea_status: ['Updating the dev idea status', 'Opdaterer udviklingsidéens status'],
        set_diagnostics: ['Updating the error report', 'Opdaterer fejlrapporten'],
        set_list_grouping: ['Changing how the list is grouped', 'Ændrer listens gruppering'],
        set_my_name: ['Saving your name', 'Gemmer dit navn'],
        set_reminder: ['Setting the reminder', 'Sætter påmindelsen'],
        set_scheduled_task_active: ['Switching the scheduled task', 'Skifter den planlagte opgave'],
        set_thermostat: ['Setting the thermostat', 'Indstiller termostaten'],
        show_home: ['Opening your home devices', 'Åbner dine hjemmeenheder'],
        suggest_places: ['Finding places nearby', 'Finder steder i nærheden'],
        training_load: ['Working out your training load', 'Beregner din træningsbelastning'],
        uncheck_exercise: ['Unticking an exercise', 'Fjerner afkrydsning af en øvelse'],
        uncheck_item: ['Unticking on the list', 'Fjerner afkrydsning på listen'],
        undo_routine: ['Undoing the routine', 'Fortryder rutinen'],
        update_about_me: ['Updating what I know about you', 'Opdaterer hvad jeg ved om dig'],
        update_calendar_event: ['Changing the calendar event', 'Ændrer kalenderbegivenheden'],
        update_connection_sharing: ['Changing what you share', 'Ændrer hvad du deler'],
        update_dev_idea: ['Editing the dev idea', 'Redigerer udviklingsidéen'],
        update_income: ['Editing the income', 'Redigerer indtægten'],
        update_place: ['Editing the place', 'Redigerer stedet'],
        update_receipt: ['Editing the receipt', 'Redigerer kvitteringen'],
        update_routine: ['Editing the routine', 'Redigerer rutinen'],
        update_setting: ['Changing the setting', 'Ændrer indstillingen'],
        update_system_task: ['Updating the system task', 'Opdaterer systemopgaven'],
        update_training_program: ['Editing the training programme', 'Redigerer træningsprogrammet'],
        update_trip: ['Editing the trip', 'Redigerer turen'],
        update_vinyl: ['Editing the record', 'Redigerer pladen'],
        update_wishlist_item: ['Editing the wishlist item', 'Redigerer ønskelisteemnet'],
        update_workout: ['Editing the workout', 'Redigerer træningen'],
        where_am_i: ['Checking where you are', 'Tjekker hvor du er']
    };
    var TOOL_SPECIAL = {
        get_power_prices:     ['Checking electricity prices', 'Tjekker elpriserne'],
        get_plug_power:       ['Checking the plugs', 'Tjekker stikkontakterne'],
        get_plug_profile:     ['Working out the appliance profiles', 'Regner apparaternes profiler ud'],
        get_current_weather:  ['Checking the weather', 'Tjekker vejret'],
        get_weather_forecast: ['Checking the forecast', 'Tjekker vejrudsigten'],
        get_emails:           ['Checking your inbox', 'Tjekker din indbakke'],
        read_email:           ['Reading the email', 'Læser mailen'],
        draft_email:          ['Drafting an email', 'Skriver et mailudkast'],
        send_email:           ['Sending the email', 'Sender mailen'],
        get_driving_distance: ['Working out the route', 'Beregner ruten'],
        show_chart:           ['Drawing a chart', 'Tegner en graf'],
        get_work_summary:     ['Adding up your hours', 'Lægger dine timer sammen'],
        create_invoice:       ['Creating the invoice', 'Opretter fakturaen'],
        recommend_vinyl:      ['Finding a record for you', 'Finder en plade til dig'],
        assess_vinyl:         ['Looking at the record', 'Kigger på pladen'],
        remember_about_me:    ['Remembering that', 'Husker det'],
        home_device_call:     ['Talking to your home devices', 'Taler med dine hjemmeenheder'],
        get_home_agent_setup: ['Checking your home agent', 'Tjekker din hjemmeagent'],
        web_search:           ['Searching the web', 'Søger på nettet'],
        fetch_webpage:        ['Reading the web page', 'Læser websiden'],
        set_place_reminder:   ['Setting a place reminder', 'Sætter en stedpåmindelse'],
        get_calendar_month:   ['Opening your month', 'Åbner din måned'],
        get_workout_plan:     ['Checking the day’s training', 'Tjekker dagens træning'],
        get_week_plan:        ['Checking the week’s training', 'Tjekker ugens træning'],
        get_training_program: ['Opening your training programme', 'Åbner dit træningsprogram'],
        check_off_exercise:   ['Ticking off exercises', 'Afkrydser øvelser'],
        log_workout:          ['Logging your sets', 'Logger dine sæt'],
        export_data:          ['Building the export', 'Laver eksporten'],
        add_to_shopping_list: ['Adding to the shopping list', 'Lægger på indkøbslisten'],
        where_am_i:           ['Checking where you are', 'Tjekker hvor du er'],
        run_routine:          ['Running the routine', 'Kører rutinen'],
        undo_routine:         ['Undoing the routine', 'Fortryder rutinen']
    };
    function toolInfo(name) {
        name = String(name || '');
        var dom = null;
        for (var i = 0; i < TOOL_DOMAINS.length; i++) {
            if (TOOL_DOMAINS[i][0].test(name)) { dom = TOOL_DOMAINS[i]; break; }
        }
        var iconName = dom ? dom[1] : 'sparkles';
        var fixed = TOOL_SPECIAL[name] || TOOL_TEXT[name];
        if (fixed) return { icon: iconName, text: daText(fixed[0], fixed[1]) };
        var obj = dom ? daText(dom[2], dom[3]) : daText('something', 'noget');
        var verb = /^(get|list|read|search|export|find)_/.test(name) ? ['Looking up', 'Slår op i']
            : /^add_/.test(name) ? ['Adding to', 'Tilføjer til']
            : /^log_/.test(name) ? ['Logging to', 'Logger i']
            : /^(delete|remove|forget|cancel|clear)_/.test(name) ? ['Removing from', 'Fjerner fra']
            : /^(update|merge|mark|rate|check_off|uncheck|resolve|set_diagnostics)/.test(name) ? ['Updating', 'Opdaterer']
            : /^(send|accept)_/.test(name) ? ['Sending via', 'Sender via']
            : ['Saving to', 'Gemmer i'];
        return { icon: iconName, text: daText(verb[0], verb[1]) + ' ' + obj };
    }

    function newTurnId() {
        var a = new Uint8Array(12);
        (window.crypto || window.msCrypto).getRandomValues(a);
        return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    }

    /**
     * The "this is taking a while" line for the typing bubble: nothing for the first 12 s, then a calm note (and, when a tool is running, which one) so a slow
     * device (a sleepy thermostat valve, report #66) never looks like a hang. The turn always ends with a reply — success or the reason it failed — so it
     * can promise that. A second wording from 40 s. Returns '' while it is not needed. `running` = the in-progress step's sentence, if any.
     */
    function slowTurnNote(elapsedMs, running) {
        if (elapsedMs < 12000) return '';
        var base = elapsedMs < 40000
            ? daText('This is taking a bit longer than usual — I\u2019m still on it.', 'Det tager lidt længere end normalt — jeg er stadig i gang.')
            : daText('Still working — some devices are slow to answer.', 'Stadig i gang — nogle enheder er langsomme til at svare.');
        var tail = daText(' I\u2019ll tell you as soon as it is done, or if it does not work.', ' Jeg giver besked, så snart det er klar, eller hvis det ikke lykkes.');
        return base + (running ? ' ' + daText('Waiting for: ', 'Venter på: ') + running + '.' : '') + tail;
    }

    // Polls api/progress.php while a turn runs and draws the steps inside the typing
    // bubble. Returns stop(). Never overlaps requests; silently gives up on errors.
    function startToolProgress(row, turnId) {
        var bubble = row.querySelector('.msg');
        if (!bubble) return function () {};
        var box = document.createElement('div');
        box.className = 'tool-live';
        bubble.appendChild(box);
        var stopped = false, timer = null, failures = 0, lastKey = '', shown = 0, t0 = Date.now();
        var slow = document.createElement('div');
        slow.className = 'tool-slow';
        slow.hidden = true;
        bubble.appendChild(slow);
        function updateSlow(st) {
            var running = '';
            ((st && st.steps) || []).forEach(function (x) { if (x.status === 'running') running = toolInfo(x.tool).text; });
            var msg = slowTurnNote(Date.now() - t0, running);
            if (msg !== slow.textContent) slow.textContent = msg;
            slow.hidden = !msg;
        }
        function render(st) {
            updateSlow(st);
            var steps = (st && st.steps) || [];
            // Only the TWO newest lines are shown at a time (dev idea #68): the steps so far, then a last line for what the model
            // is doing between them — reading the message, going through a result, writing the answer.
            // The same tool several times in a row (four log_workout calls) is ONE line with a count, not four identical ones.
            var lines = [];
            steps.forEach(function (x) {
                var prev = lines.length ? lines[lines.length - 1] : null;
                if (prev && prev.kind === 'step' && prev.x.tool === x.tool) {
                    prev.n++;
                    prev.x = { tool: x.tool, status: (x.status === 'running' || prev.x.status === 'running') ? 'running'
                        : (x.status === 'error' || prev.x.status === 'error') ? 'error' : 'done' };
                } else {
                    lines.push({ kind: 'step', x: x, n: 1 });
                }
            });
            if (st && st.phase === 'thinking' && !steps.length) {
                lines.push({ kind: 'phase', ic: 'message-square', text: daText('Reading your message', 'Læser din besked') });
            } else if (st && st.phase === 'answering') {
                lines.push({ kind: 'phase', ic: 'sparkles', text: steps.length
                    ? daText('Going through what I found', 'Gennemgår det jeg fandt')
                    : daText('Putting the answer together', 'Samler svaret') });
            }
            if (!lines.length) return;
            // Redraw only on change, and fade in only NEW lines (a full redraw per poll
            // would restart the animation and leave every line half-transparent).
            var key = JSON.stringify([st.phase, steps]);
            if (key === lastKey) return;
            lastKey = key;
            row.classList.add('has-tools');
            var first = Math.max(0, lines.length - 2), prevShown = shown;
            shown = lines.length;
            box.innerHTML = lines.slice(first).map(function (ln, i) {
                var fresh = (first + i) >= prevShown ? ' tl-new' : '';
                if (ln.kind === 'phase') {
                    return '<div class="tl-step tl-running' + fresh + '">' + icon(ln.ic, 'tl-ic')
                        + '<span class="tl-text">' + progEsc(ln.text) + '</span>' + icon('loader-circle', 'tl-spin') + '</div>';
                }
                var x = ln.x, info = toolInfo(x.tool);
                var mark = x.status === 'running' ? icon('loader-circle', 'tl-spin')
                    : x.status === 'error' ? icon('circle-x', 'tl-err') : icon('check', 'tl-ok');
                return '<div class="tl-step tl-' + progEsc(x.status) + fresh + '">' + icon(info.icon, 'tl-ic')
                    + '<span class="tl-text">' + progEsc(info.text + (ln.n > 1 ? ' ×' + ln.n : '')) + '</span>' + mark + '</div>';
            }).join('');
        }
        function tick() {
            if (stopped) return;
            fetch('/api/progress.php?turn=' + turnId, { credentials: 'same-origin', cache: 'no-store' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (st) { if (!stopped && st) render(st); })
                .catch(function () { failures++; })
                .then(function () { if (!stopped && failures < 5) timer = setTimeout(tick, 650); });
        }
        timer = setTimeout(tick, 350);
        return function stop() { stopped = true; if (timer) clearTimeout(timer); };
    }

    // After the reply: a compact strip of the tools this turn used (icons; tap for the
    // sentences). Built from the stored diagnostics, so reopened chats show it too.
    function buildToolStrip(calls) {
        var seen = {}, list = [];
        (calls || []).forEach(function (c) {
            if (!c || !c.name || seen[c.name]) return;
            seen[c.name] = true;
            list.push({ name: c.name, ok: c.ok !== false });
        });
        if (!list.length) return null;
        var strip = document.createElement('button');
        strip.type = 'button';
        strip.className = 'tool-strip';
        strip.setAttribute('aria-label', daText('Tools used', 'Brugte værktøjer'));
        strip.innerHTML = list.map(function (t) {
            var info = toolInfo(t.name);
            return '<span class="ts-item' + (t.ok ? '' : ' ts-err') + '" title="' + progEsc(info.text) + '">'
                + icon(info.icon) + '<span class="ts-text">' + progEsc(info.text) + '</span></span>';
        }).join('');
        strip.addEventListener('click', function () { strip.classList.toggle('open'); });
        return strip;
    }

    function attachMessageMeta(el, meta) {
        if (!el || !meta) return;
        var bubble = (el.classList && el.classList.contains('msg')) ? el : el.querySelector('.msg');
        if (!bubble) return;
        if (meta.id) {
            bubble.dataset.msgId = meta.id;
            // Only assistant replies get the report affordance (you report a bad answer;
            // the snapshot already carries the surrounding user turn as context).
            if (bubble.classList.contains('assistant')) wireReport(bubble, meta.id);
        }
        if (meta.diagnostics) {
            // Insert after the whole message unit (the row/bubble that sits in `messages`),
            // so the panel is full-width below the bubble, not inside the flex row.
            el.insertAdjacentElement('afterend', buildDiagPanel(meta.diagnostics));
            // Tools-used strip (everyone, not just dev mode) — directly under the bubble.
            var strip = bubble.classList.contains('assistant') ? buildToolStrip(meta.diagnostics.calls) : null;
            if (strip) el.insertAdjacentElement('afterend', strip);
        }
    }

    function wireReport(bubble, msgId) {
        if (bubble._reportWired) return;
        bubble._reportWired = true;
        bubble.classList.add('reportable');

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'msg-report-btn';
        btn.title = 'Report to developer';
        btn.setAttribute('aria-label', 'Report to developer');
        btn.innerHTML = icon('flag');
        btn.addEventListener('click', function (e) { e.stopPropagation(); openReportDialog(msgId); });
        bubble.appendChild(btn);
        // No right-click / long-press shortcut: it hijacked the browser's own menu (copy, paste,
        // inspect). The visible flag button is the only way in.
    }

    function buildDiagPanel(d) {
        var wrap = document.createElement('details');
        wrap.className = 'msg-diag';
        var sum = document.createElement('summary');
        setIconText(sum, 'settings', 'diagnostics');   // flat line icon, not the ⚙ emoji
        wrap.appendChild(sum);

        var parts = [];
        parts.push('<div><b>routing:</b> ' + progEsc((d.routing || []).join(', ') || '—')
            + ' · <b>tools sent:</b> ' + (d.tools_sent != null ? d.tools_sent : '?')
            + (d.model ? ' · <b>model:</b> ' + progEsc(d.model) : '') + '</div>');
        if (d.timing) {
            var t = d.timing;
            var net = t.net_last
                ? ' · net ' + t.net_last.conn + '/' + t.net_last.tls + '/' + t.net_last.think + 'ms (conn/tls/think)'
                : '';
            parts.push('<div class="diag-timing"><b>timing:</b> total ' + t.total_ms + 'ms · gemini '
                + t.gemini_ms + 'ms (' + t.gemini_calls + ' call' + (t.gemini_calls === 1 ? '' : 's')
                + ') · tools ' + t.tools_ms + 'ms · app ' + t.app_ms + 'ms · req ' + t.req_kb + 'kb' + net + '</div>');
        }
        if (d.timing && d.timing.tokens && d.timing.tokens.calls) {
            var tk = d.timing.tokens;
            parts.push('<div class="diag-timing"><b>tokens:</b> prompt ' + tk.prompt + (tk.cached ? ' (cached ' + tk.cached + ')' : '') + ' · reply ' + tk.output + ' · thinking ' + tk.thoughts + (tk.tool ? ' · tool ' + tk.tool : '')
                + ' · ' + tk.calls + ' call' + (tk.calls === 1 ? '' : 's') + '</div>');
        }
        if (d.calls && d.calls.length) {
            parts.push('<ul class="diag-calls">' + d.calls.map(function (c) {
                return '<li><code>' + progEsc(c.name) + '</code> '
                    + (c.ok === false ? '<span class="diag-err">✗ ' + progEsc(c.error || '') + '</span>' : '✓')
                    + (c.ms != null ? ' <span class="diag-ms">' + c.ms + 'ms</span>' : '')
                    + (c.args ? ' <span class="diag-args">' + progEsc(c.args) + '</span>' : '') + '</li>';
            }).join('') + '</ul>');
        } else {
            parts.push('<div class="diag-none">no tool calls</div>');
        }
        if (d.thoughts && d.thoughts.length) {
            parts.push('<div class="diag-thoughts-h"><b>thoughts:</b></div>'
                + d.thoughts.map(function (t) { return '<div class="diag-thought">' + progEsc(t) + '</div>'; }).join(''));
        }
        var body = document.createElement('div');
        body.className = 'msg-diag-body';
        body.innerHTML = parts.join('');
        wrap.appendChild(body);
        return wrap;
    }

    function openReportDialog(msgId) {
        if (document.getElementById('reportOverlay')) return;
        var ov = document.createElement('div');
        ov.id = 'reportOverlay';
        ov.className = 'report-overlay';
        var box = document.createElement('div');
        box.className = 'report-box';
        box.innerHTML = '<div class="report-title">Report to developer</div>'
            + '<div class="report-sub">Something off with this message? Add a note (optional).</div>';
        var ta = document.createElement('textarea');
        ta.className = 'report-note';
        ta.rows = 3;
        ta.placeholder = 'What looked wrong?';
        var actions = document.createElement('div');
        actions.className = 'report-actions';
        var cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'report-cancel';
        cancel.textContent = 'Cancel';
        var sendBtn = document.createElement('button');
        sendBtn.type = 'button';
        sendBtn.className = 'report-send';
        sendBtn.textContent = 'Send to developer';
        actions.appendChild(cancel);
        actions.appendChild(sendBtn);
        box.appendChild(ta);
        box.appendChild(actions);
        ov.appendChild(box);
        document.body.appendChild(ov);
        ta.focus();

        function close() { ov.remove(); }
        cancel.addEventListener('click', close);
        ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
        sendBtn.addEventListener('click', function () {
            sendBtn.disabled = true;
            sendBtn.textContent = 'Sending…';
            fetch('/api/report.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ message_id: Number(msgId), note: ta.value || undefined })
            }).then(function (r) { return r.json(); }).then(function (res) {
                close();
                toast(res && res.ok ? 'Sent to developer — thanks!' : ((res && res.error) || 'Could not send.'));
            }).catch(function () { close(); toast('Network error sending report.'); });
        });
    }

