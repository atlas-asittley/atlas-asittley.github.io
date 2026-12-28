(function () {
  'use strict';
  var API = 'https://igaulapupbtdcqqjobhs.supabase.co/rest/v1/rpc/';
  var ANON = 'sb_publishable_7yi3BNg-J-K5nralw5JSww_c71Pge6e'; // public by design; the private key is only in the link
  var WEIGHTS = [0, 1, 3, 5, 8, 10], DRAFT = 'strength_draft', KEY = 'strength_key', UNSENT = 'strength_unsent';
  var main = document.getElementById('main'), program = [], logs = [], step = 0, tab = 'today', draft, timer = 0, saving = false;
  var chat = [], drawn = '', polled = 0, polling = false, sending = false, sent = 0, unsent;
  try { unsent = JSON.parse(get(UNSENT)); } catch (e) {}
  if (!unsent) unsent = { id: uuid(), body: '' };

  // The key stays in the address, because "Add to Home Screen" on an iPad saves the address and nothing else.
  var m = /[#&]k=([\w-]+)/.exec(location.hash), key = m ? m[1] : get(KEY);
  if (m) put(KEY, key); else if (key) history.replaceState(null, '', '#k=' + key);

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function nice(s) { var a = s.split('-'); return new Date(+a[0], a[1] - 1, +a[2]).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); }
  function wt(w) { return +w ? w + ' lb' : 'No weight'; }
  function uuid() { if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); }
  function rpc(fn, body) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 20000); body.p_key = key;
    return fetch(API + fn, { method: 'POST', signal: c.signal, headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || 'error'); return j; }); })
      .finally(function () { clearTimeout(t); });
  }
  function lastWeight(k, dflt) {
    for (var i = 0; i < logs.length; i++) { var e = (logs[i].exercises || []).find(function (x) { return x.key === k && x.done > 0; }); if (e && e.weight != null) return +e.weight; }
    return +dflt || 0;
  }
  function fresh() { return { id: uuid(), date: today(), ex: {}, feel: null, hurt: null, hurt_note: '', note: '', step: 0 }; }
  function keep() { draft.step = step; put(DRAFT, JSON.stringify(draft)); }
  function ex(p) { return draft.ex[p.key] || (draft.ex[p.key] = { rounds: [], weight: p.has_weight ? lastWeight(p.key, p.start_weight) : null }); }
  function started() { return draft.note || draft.hurt_note || draft.feel || Object.keys(draft.ex).some(function (k) { return draft.ex[k].rounds.some(Boolean); }); }

  function load() {
    if (!key) { main.innerHTML = '<h1>This page needs its private link</h1><p>Please open the full link you were sent.</p>'; return; }
    main.innerHTML = '<p>Loading…</p>';
    rpc('strength_load', {}).then(function (d) {
      program = d.program; logs = d.logs; chat = d.messages || []; polled = Date.now();
      try { draft = JSON.parse(get(DRAFT)); } catch (e) { draft = null; }
      if (!draft || !draft.ex || draft.date !== today()) draft = fresh();
      step = started() ? Math.min(draft.step || 0, program.length + 1) : 0;
      show();
    }).catch(function (e) {
      main.innerHTML = /bad key/.test(e.message) ? '<h1>That link isn’t working</h1><p>Please ask for a new one.</p>'
        : '<h1>Couldn’t connect</h1><p>Check the internet connection, then try again.</p><button class="go" id="again">Try again</button>';
      var b = document.getElementById('again'); if (b) b.onclick = load;
    });
  }

  function show() {
    Figures.stop(); clearInterval(timer);
    document.getElementById('tab-today').className = tab === 'today' ? 'on' : '';
    document.getElementById('tab-history').className = tab === 'history' ? 'on' : '';
    document.getElementById('tab-messages').className = tab === 'messages' ? 'on' : '';
    document.body.className = tab === 'messages' ? 'chat' : ''; badge();
    if (tab === 'messages') { messages(); return; }
    if (tab === 'history') hist(); else if (step === 0) intro(); else if (step <= program.length) exercise(program[step - 1]); else finish();
    window.scrollTo(0, 0);
  }
  function go(n) { step = n; keep(); show(); }
  function on(id, fn) { document.getElementById(id).onclick = fn; }

  function intro() {
    var did = logs.some(function (l) { return l.date === today(); });
    main.innerHTML = '<h1>Strength Routine</h1><p>Twice a week, with at least a day in between. Walk around or do a little Tai Chi first to warm up.</p>' +
      (did ? '<div class="card"><b>You’ve already done today’s routine.</b> Nice work. Nothing more to do today.</div>' : '') +
      '<div id="news">' + news() + '</div>' +
      '<div class="warn"><b>Every time:</b><ul><li>Keep your back long. No rounding forward or hard twisting.</li><li>Nothing overhead.</li>' +
      '<li>Stop a move if it causes sharp pain.</li><li>Stop altogether for chest pain, dizziness, or unusual breathlessness, and get help if it doesn’t pass quickly.</li></ul></div>' +
      '<p>There are ' + program.length + ' exercises. Do both rounds of one, resting between, then go on to the next.</p>' +
      '<div class="row nav"><button class="go" id="start">' + (did ? 'Look through it anyway' : 'Start') + '</button></div>';
    on('start', function () { go(1); });
    wireNews();
  }

  function unread() { return chat.filter(function (m) { return m.from !== 'her' && !m.seen; }); }
  function badge() {
    var n = unread().length, b = document.getElementById('tab-messages');
    b.innerHTML = 'Messages' + (n ? '<span class="badge" aria-hidden="true">' + n + '</span>' : '');
    b.setAttribute('aria-label', 'Messages' + (n ? ', ' + n + ' new' : ''));
  }
  function news() {
    var u = unread(), m = u[u.length - 1]; if (!m) return '';
    var t = m.body.length > 90 ? m.body.slice(0, 90).replace(/\s+\S*$/, '') + '…' : m.body;
    return '<div class="card"><h3>You have ' + (u.length > 1 ? u.length + ' new messages' : 'a new message from ' + (m.from === 'drew' ? 'Drew' : 'Claude')) + '</h3><p class="note">“' + esc(t) + '”</p>' +
      '<div class="row" style="margin-top:14px"><button class="go" id="readit">Read ' + (u.length > 1 ? 'them' : 'it') + '</button></div></div>';
  }
  function wireNews() { var b = document.getElementById('readit'); if (b) b.onclick = function () { tab = 'messages'; show(); }; }

  // Messages: her words on the right, answers on the left. Only the chain is redrawn, so what she is typing is never touched.
  function messages() {
    main.innerHTML = '<div class="who"><h1>Claude</h1><div>Your AI strength coach</div></div><div class="chain" id="chain"></div>' +
      '<div class="write"><div id="msg" role="status" style="display:block"></div><div><textarea id="say" maxlength="2000" aria-label="Write a message" placeholder="Write a message"></textarea><button class="go" id="send">Send</button></div>' +
      '<p class="fine">Claude is an AI, not a doctor. For chest pain, a fall, or pain that worries you, call your doctor or 911.</p></div>';
    var t = document.getElementById('say'); t.value = unsent.body;
    function grow() { t.style.height = '64px'; if (t.scrollHeight > 66) t.style.height = Math.min(220, t.scrollHeight + 4) + 'px'; }
    t.oninput = function () { unsent = { id: uuid(), body: t.value }; put(UNSENT, JSON.stringify(unsent)); grow(); }; grow();
    on('send', send); drawn = ''; chain(true); refresh();
  }
  function when(at) {
    var d = new Date(at), n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1), t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return (d.toDateString() === n.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })) + ', ' + t;
  }
  function chain(jump) {
    var el = document.getElementById('chain'); if (!el) return;
    var h = '', last = 0, open = chat.filter(function (m) { return m.from === 'her' && !m.handled; });
    if (!chat.length) h = '<p class="soft">Ask anything about your exercises here. The notes you write after a workout show up here too.</p>';
    chat.forEach(function (m) {
      var at = Date.parse(m.at);
      if (at - last > 3600000 || new Date(at).toDateString() !== new Date(last).toDateString()) h += '<div class="day">' + when(m.at) + '</div>';
      last = at;
      if (m.workout) h += '<div class="from">From your workout notes</div>';
      if (m.from === 'drew') h += '<div class="from l">Drew</div>';
      h += '<div class="b ' + (m.from === 'her' ? 'me' : 'tr') + '">' + esc(m.body) + '</div>';
    });
    // "Writing" only while that is likely true. After three minutes, say it may take longer.
    if (open.length) h += Date.now() - Date.parse(open[open.length - 1].at) < 180000
      ? '<div class="from">Sent</div><div class="b tr dots" aria-hidden="true">●●●</div><div class="from l">Claude is writing…</div>'
      : '<div class="from">Sent</div><p class="soft">Your message is saved. The answer is taking longer than usual and will show up here.</p>';
    if (h !== drawn) {
      var low = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 160;
      el.innerHTML = drawn = h; if (jump || low) window.scrollTo(0, document.documentElement.scrollHeight);
    }
    var ids = unread().map(function (m) { return m.id; });
    if (ids.length && !document.hidden) rpc('strength_read', { p_ids: ids }).then(function () {
      chat.forEach(function (m) { if (ids.indexOf(m.id) >= 0) m.seen = true; }); badge();
    }).catch(function () {});
  }
  function refresh() {
    if (polling || !key) return; polling = true; polled = Date.now(); var was = sent;
    rpc('strength_chat', {}).then(function (c) {
      if (was !== sent) return;      // she sent something meanwhile, so this copy is already old
      var before = unread().length; chat = c; badge();
      if (tab === 'messages') chain();
      else if (unread().length !== before) { var n = document.getElementById('news'); if (n) { n.innerHTML = news(); wireNews(); } }
    }).catch(function () {}).finally(function () { polling = false; });
  }
  // Every 4 seconds while an answer is being written, otherwise now and then.
  setInterval(function () {
    if (!draft || document.hidden) return;
    var wait = chat.some(function (m) { return m.from === 'her' && !m.handled && Date.now() - Date.parse(m.at) < 600000; });
    if (Date.now() - polled >= (tab === 'messages' ? (wait ? 4000 : 20000) : (wait ? 15000 : 60000))) refresh();
  }, 1000);
  function send() {
    var t = document.getElementById('say'), b = document.getElementById('send'), msg = document.getElementById('msg'), it = { id: unsent.id, body: t.value.trim() };
    if (sending || !it.body) return;
    sending = true; sent++; b.disabled = true; b.textContent = 'Sending…'; msg.innerHTML = '';
    rpc('strength_send', { p_id: it.id, p_body: it.body }).then(function () {
      sent++;
      if (!chat.some(function (m) { return m.id === it.id; })) chat.push({ id: it.id, from: 'her', body: it.body, at: new Date().toISOString(), workout: false, seen: false, handled: false });
      if (unsent.id === it.id) { unsent = { id: uuid(), body: '' }; put(UNSENT, null); var x = document.getElementById('say'); if (x) { x.value = ''; x.style.height = '64px'; } }
      if (tab === 'messages') chain(true);
    }).catch(function (e) {
      var x = document.getElementById('msg'); if (x && tab === 'messages') x.innerHTML = '<div class="warn">' + (/too many/.test(e.message) ? 'That’s a lot of messages for one day. Please try again tomorrow. Your words are still here.' : 'That didn’t send. Your words are still here. Check the internet connection and tap Send again.') + '</div>';
    }).finally(function () { sending = false; var x = document.getElementById('send'); if (x) { x.disabled = false; x.textContent = 'Send'; } });
  }

  function exercise(p) {
    var e = ex(p), h = '<p class="soft">Exercise ' + step + ' of ' + program.length + '</p><h1>' + esc(p.name) + '</h1><p class="amount">' + esc(p.amount) + '</p>' +
      '<button class="stage" id="stage" aria-label="Demonstration of ' + esc(p.name) + '. Tap to pause or play."></button>' +
      '<p>' + esc(p.how) + '</p>' + (p.watch_out ? '<div class="warn">' + esc(p.watch_out) + '</div>' : '');
    if (p.timer_secs) h += '<div class="row"><button id="timer">Start ' + p.timer_secs + '-second timer</button></div>';
    if (p.has_weight) {
      var opts = WEIGHTS.indexOf(+e.weight) < 0 ? WEIGHTS.concat(+e.weight).sort(function (a, b) { return a - b; }) : WEIGHTS;
      h += '<h2>Weight ' + (p.key === 'hinge' ? 'in each hand' : 'you’re using') + '</h2><div class="row" id="weights">' +
        opts.map(function (w) { return '<button data-w="' + w + '" aria-pressed="' + (+e.weight === w) + '" class="' + (+e.weight === w ? 'on' : '') + '">' + wt(w) + '</button>'; }).join('') + '</div>';
    }
    h += '<h2>Tap when each round is done</h2><div class="row" id="rounds">';
    for (var i = 0; i < p.rounds; i++) h += '<button data-r="' + i + '" aria-pressed="' + !!e.rounds[i] + '" class="' + (e.rounds[i] ? 'on' : '') + '">' + (e.rounds[i] ? '✓ ' : '') + 'Round ' + (i + 1) + '</button>';
    h += '</div><div class="row nav"><button id="back">Back</button><button class="go" id="next">' + (step === program.length ? 'Finish up' : 'Next exercise') + '</button></div>';
    main.innerHTML = h;
    Figures.play(document.getElementById('stage'), p.anim);
    document.querySelectorAll('#weights button').forEach(function (b) { b.onclick = function () {
      e.weight = +b.dataset.w; keep();
      document.querySelectorAll('#weights button').forEach(function (x) { x.className = x === b ? 'on' : ''; x.setAttribute('aria-pressed', x === b); }); }; });
    document.querySelectorAll('#rounds button').forEach(function (b) { b.onclick = function () {
      var r = +b.dataset.r; e.rounds[r] = !e.rounds[r]; keep(); b.className = e.rounds[r] ? 'on' : ''; b.setAttribute('aria-pressed', !!e.rounds[r]);
      b.textContent = (e.rounds[r] ? '✓ ' : '') + 'Round ' + (r + 1); }; });
    if (p.timer_secs) on('timer', function () { countdown(this, p.timer_secs); });
    on('back', function () { go(step - 1); }); on('next', function () { go(step + 1); });
  }

  function countdown(b, secs) {
    clearInterval(timer);
    var ac; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    var end = Date.now() + secs * 1000; b.className = 'on'; b.textContent = secs + ' seconds';
    timer = setInterval(function () {
      var left = Math.ceil((end - Date.now()) / 1000);
      if (left > 0) { b.textContent = left + (left === 1 ? ' second' : ' seconds'); return; }
      clearInterval(timer); b.className = ''; b.textContent = 'Done! Tap for the other side';
      if (ac) try { var o = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0.2; o.frequency.value = 660; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.5); } catch (e) {}
    }, 200);
  }

  function finish() {
    function pick(name, val, label) { return '<button data-n="' + name + '" data-v="' + val + '" aria-pressed="' + (String(draft[name]) === val) + '" class="' + (String(draft[name]) === val ? 'on' : '') + '">' + label + '</button>'; }
    main.innerHTML = '<h1>All done!</h1><h2>How did it feel?</h2><div class="row">' + pick('feel', 'easy', 'Easy') + pick('feel', 'right', 'About right') + pick('feel', 'hard', 'Hard') + '</div>' +
      '<h2>Did anything hurt?</h2><div class="row">' + pick('hurt', 'false', 'No') + pick('hurt', 'true', 'Yes') + '</div>' +
      '<div id="where"><h2><label for="hurt_note">Where, and during which exercise?</label></h2><textarea id="hurt_note" maxlength="2000"></textarea></div>' +
      '<h2><label for="note">Notes or questions</label></h2><p class="soft">Claude, an AI coach, reads these and answers under Messages, usually within a few minutes. It can make small changes to the routine. It isn’t a doctor, so for chest pain, a fall, or pain that worries you, call your doctor or 911 instead of waiting.</p><textarea id="note" maxlength="4000"></textarea>' +
      '<div id="msg" role="status"></div><div class="row nav"><button id="back">Back</button><button class="go" id="submit">Submit</button></div>';
    ['hurt_note', 'note'].forEach(function (id) { var t = document.getElementById(id); t.value = draft[id] || ''; t.oninput = function () { draft[id] = t.value; keep(); }; });
    var where = document.getElementById('where'); where.hidden = draft.hurt !== true;
    document.querySelectorAll('[data-n]').forEach(function (b) { b.onclick = function () {
      draft[b.dataset.n] = b.dataset.n === 'hurt' ? b.dataset.v === 'true' : b.dataset.v; keep(); where.hidden = draft.hurt !== true;
      document.querySelectorAll('[data-n="' + b.dataset.n + '"]').forEach(function (x) { x.className = x === b ? 'on' : ''; x.setAttribute('aria-pressed', x === b); }); }; });
    on('back', function () { go(step - 1); }); on('submit', submit);
  }

  function submit() {
    if (saving) return;
    var msg = document.getElementById('msg'), b = document.getElementById('submit');
    var list = program.map(function (p) { var e = ex(p); return { key: p.key, name: p.name, done: e.rounds.filter(Boolean).length, of: p.rounds, weight: p.has_weight ? +e.weight : null }; });
    if (!list.some(function (x) { return x.done; }) && !draft.note.trim() && !draft.hurt) { msg.innerHTML = '<div class="warn">No rounds are ticked yet. Go back and tap the ones you did, or write a note.</div>'; return; }
    saving = true; b.textContent = 'Saving…';
    rpc('strength_save', { p_id: draft.id, p_date: draft.date, p_exercises: list, p_feel: draft.feel, p_hurt: draft.hurt === true, p_hurt_note: draft.hurt ? draft.hurt_note : '', p_note: draft.note })
      .then(function () {
        logs.unshift({ id: draft.id, date: draft.date, exercises: list, feel: draft.feel, hurt: draft.hurt === true, hurt_note: draft.hurt ? draft.hurt_note : '', note: draft.note });
        var wrote = draft.note.trim() || draft.hurt === true; refresh();
        put(DRAFT, null); draft = fresh(); step = 0;
        main.innerHTML = '<h1>Saved. Well done!</h1><p>That’s it for today. Take at least one day off before the next one.</p>' + (wrote ? '<p>The answer to what you wrote will show up under Messages.</p>' : '') +
          '<div class="row nav">' + (wrote ? '<button class="go" id="tomsg">Go to Messages</button>' : '') + '<button' + (wrote ? '' : ' class="go"') + ' id="seen">See my history</button></div>';
        if (wrote) on('tomsg', function () { tab = 'messages'; show(); });
        on('seen', function () { tab = 'history'; show(); }); window.scrollTo(0, 0);
      }).catch(function () { b.textContent = 'Submit'; msg.innerHTML = '<div class="warn">That didn’t save. Nothing is lost. Check the internet connection and tap Submit again.</div>'; })
      .finally(function () { saving = false; });
  }

  function month(y, mo, did) {
    var h = '<h2>' + new Date(y, mo, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) + '</h2><div class="cal">';
    'S M T W T F S'.split(' ').forEach(function (d) { h += '<div class="hd">' + d + '</div>'; });
    for (var i = 0; i < new Date(y, mo, 1).getDay(); i++) h += '<div></div>';
    for (var d = 1; d <= new Date(y, mo + 1, 0).getDate(); d++) { var s = y + '-' + ('0' + (mo + 1)).slice(-2) + '-' + ('0' + d).slice(-2); h += '<div' + (did[s] ? ' class="did" aria-label="' + d + ', done"' : '') + '>' + d + '</div>'; }
    return h + '</div>';
  }
  function hist() {
    var did = {}, n = new Date(); logs.forEach(function (l) { did[l.date] = 1; });
    var h = '<h1>History</h1>' + month(n.getFullYear(), n.getMonth(), did);
    var pv = new Date(n.getFullYear(), n.getMonth() - 1, 1), pre = pv.getFullYear() + '-' + ('0' + (pv.getMonth() + 1)).slice(-2);
    if (logs.some(function (l) { return l.date.indexOf(pre) === 0; })) h += month(pv.getFullYear(), pv.getMonth(), did);
    if (!logs.length) h += '<p>Nothing here yet. Your workouts will show up after you submit them.</p>';
    var F = { easy: 'Easy', right: 'About right', hard: 'Hard' };
    logs.forEach(function (l) {
      h += '<div class="card"><h3>' + nice(l.date) + '</h3>' + (l.feel ? '<p>Felt: <b>' + F[l.feel] + '</b></p>' : '') + '<ul>' +
        l.exercises.filter(function (x) { return x.done; }).map(function (x) { return '<li>' + esc(x.name) + ': ' + (+x.done) + (x.done === 1 ? ' round' : ' rounds') + (+x.weight ? ', ' + (+x.weight) + ' lb' : '') + '</li>'; }).join('') + '</ul>' +
        (l.hurt ? '<div class="warn"><b>Something hurt.</b> <span class="note">' + esc(l.hurt_note) + '</span></div>' : '') +
        (l.note ? '<p class="note"><b>Note:</b> ' + esc(l.note) + '</p>' : '') + (l.reply ? '<div class="reply note"><b>Answer:</b> ' + esc(l.reply) + '</div>' : '') + '</div>';
    });
    main.innerHTML = h;
  }
  document.getElementById('tab-today').onclick = function () { if (draft) { tab = 'today'; show(); } };
  document.getElementById('tab-history').onclick = function () { if (draft) { tab = 'history'; show(); } };
  document.getElementById('tab-messages').onclick = function () { if (draft) { tab = 'messages'; show(); } };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && draft) refresh(); });
  // Left open overnight on the iPad: start a new day instead of logging to yesterday.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && draft && draft.date !== today() && !started()) load(); });
  load();
})();
