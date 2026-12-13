/* SaneDevs FAQ search box. Embed:
   <script src="https://HOST/widget.js" data-api="https://HOST" defer></script>
   Optional: data-target="#css-selector" to mount inside an element (default: inserted where the script tag is).
   Optional: data-email="you@example.com" to match the server's CONTACT_EMAIL. */
(function () {
  'use strict';
  var script = document.currentScript || document.querySelector('script[src*="widget.js"]');
  var API = ((script && script.getAttribute('data-api')) || (script && script.src ? new URL(script.src).origin : '') || '').replace(/\/+$/, '');
  var EMAIL = (script && script.getAttribute('data-email')) || 'teamsanedevs@gmail.com';
  var MAX_ITEMS = 6;
  // Used until /api/suggestions loads (or if it fails).
  var FALLBACK = [
    { q: 'How much does a project cost?' },
    { q: 'How long does a typical build take?' },
    { q: 'What services do you offer?' },
    { q: 'Which languages do your voice agents speak?' },
    { q: 'How do I contact you?' }
  ];
  // Common words that don't have to match for a suggestion to show.
  var STOP = {};
  'a an and are can could do does for from how i im in is it me my of on or the to what whats when where which who why will with would you your'
    .split(' ').forEach(function (w) { STOP[w] = 1; });

  var ACCENT = '#3153d6';
  var CSS = [
    ':host{all:initial;display:block;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1d29;-webkit-tap-highlight-color:transparent}',
    '*{box-sizing:border-box}',
    '::selection{background:#d6e0ff;color:#1a1d29}',
    '.sd{position:relative;width:100%;max-width:640px;margin:0 auto}',
    // Search bar
    '.bar{display:flex;align-items:center;gap:4px;height:58px;padding:0 7px 0 22px;background:#fff;border:2px solid #e3e5ec;border-radius:999px;box-shadow:0 4px 16px rgba(20,24,60,.08);transition:border-color .15s,box-shadow .15s}',
    '.bar:focus-within{border-color:#5b7cf0;box-shadow:0 0 0 4px rgba(49,83,214,.2),0 4px 16px rgba(20,24,60,.08)}',
    'input{flex:1;min-width:0;height:100%;border:0;background:transparent;font:inherit;font-size:16px;color:#1a1d29;caret-color:' + ACCENT + ';outline:none;padding:0}',
    'input::placeholder{color:#6f7486}',
    'button{font:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}',
    '.clear{flex:none;display:flex;align-items:center;justify-content:center;width:40px;height:40px;border:0;border-radius:50%;background:transparent;padding:0}',
    '.clear span{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:#6b7080;color:#fff}',
    '.clear:hover span{background:#4a4f5e}',
    '.clear svg{width:12px;height:12px}',
    '.clear[hidden]{display:none}',
    '.go{flex:none;display:flex;align-items:center;justify-content:center;width:44px;height:44px;border:0;border-radius:50%;background:' + ACCENT + ';color:#fff;padding:0;box-shadow:0 2px 6px rgba(49,83,214,.35)}',
    '.go:hover{background:#2643b8}',
    '.go svg{width:20px;height:20px}',
    'button:focus-visible{outline:3px solid #9fb2f2;outline-offset:2px}',
    // Panel
    '.panel{margin-top:12px;background:#f6f7f9;border:1px solid #e6e8ee;border-radius:20px;box-shadow:0 12px 32px rgba(20,24,60,.10);overflow:hidden}',
    '.panel[hidden]{display:none}',
    '.body{background:#fff;border-bottom:1px solid #eceef2;border-radius:0 0 18px 18px;max-height:min(60vh,480px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}',
    '.head{padding:14px 20px 4px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#6b7080}',
    'ul{list-style:none;margin:0;padding:4px 8px 10px}',
    'li{display:flex;align-items:center;gap:12px;min-height:48px;padding:10px 12px;border-radius:12px;font-size:15px;line-height:1.35;color:#3a3f4e;cursor:pointer}',
    'li svg{flex:none;width:18px;height:18px;color:#a0a5b5}',
    'li b{font-weight:700;color:#1a1d29}',
    'li .t{flex:1;min-width:0;overflow-wrap:anywhere}',
    'li.ask .t{color:' + ACCENT + ';font-weight:600}',
    'li.ask svg{color:' + ACCENT + '}',
    'li.on{background:#eaefff}',
    'li.on svg{color:' + ACCENT + '}',
    '@media (hover:hover){li:hover{background:#f3f6ff}}',
    // Empty / error state
    '.state{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;padding:40px 24px 32px;overflow:hidden}',
    '.state::before{content:"";position:absolute;inset:0;background:repeating-radial-gradient(circle at 50% 68px,transparent 0 37px,#eceef3 37px 38px);-webkit-mask-image:radial-gradient(circle at 50% 68px,#000 10%,transparent 70%);mask-image:radial-gradient(circle at 50% 68px,#000 10%,transparent 70%)}',
    '.state>*{position:relative}',
    '.ic{width:56px;height:56px;border-radius:14px;background:#fff;border:1px solid #e3e5ec;box-shadow:0 2px 0 #e3e5ec,0 6px 16px rgba(20,24,60,.08);display:flex;align-items:center;justify-content:center;color:#8a8fa0}',
    '.ic svg{width:26px;height:26px}',
    '.state h3{margin:18px 0 6px;font-size:19px;font-weight:700;color:#1a1d29}',
    '.state p{margin:0;max-width:380px;font-size:14px;line-height:1.55;color:#5b6070}',
    '.btn{margin-top:20px;min-height:44px;padding:0 20px;border:1px solid #dcdfe7;border-radius:12px;background:#fff;color:#1a1d29;font-size:15px;font-weight:500;box-shadow:0 2px 0 #e3e5ec}',
    '.btn:hover{background:#fafafc}',
    // Answer
    '.ans{padding:18px 20px 16px}',
    '.tag{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#18794e}',
    '.tag i{width:8px;height:8px;border-radius:50%;background:#18794e}',
    '.ans p{margin:8px 0 0;font-size:16px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.srcs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:14px}',
    '.srcs .lbl{font-size:12px;font-weight:600;color:#6b7080;margin-right:2px}',
    '.src{padding:4px 10px;border-radius:999px;background:#f0f1f5;color:#4a4f5e;font-size:13px}',
    '.more{margin-top:14px;padding-top:12px;border-top:1px solid #eef0f4;font-size:14px;line-height:1.5;color:#5b6070}',
    '.nw{white-space:nowrap}',
    'a{color:' + ACCENT + '}',
    'a:focus-visible{outline:3px solid #9fb2f2;outline-offset:2px;border-radius:4px}',
    // Loading
    '.load{display:flex;align-items:center;gap:12px;padding:24px 20px;color:#5b6070;font-size:15px}',
    '.dots{display:flex;gap:5px}',
    '.dots i{width:9px;height:9px;border-radius:50%;background:#7f97ea;animation:p 1.2s infinite ease-in-out}',
    '.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}',
    '@keyframes p{0%,80%,100%{opacity:.35;transform:scale(.8)}40%{opacity:1;transform:scale(1)}}',
    // Footer
    '.foot{display:flex;align-items:center;gap:18px;padding:11px 16px;font-size:13px;color:#5f6474}',
    '.k{display:inline-flex;align-items:center;gap:5px}',
    'kbd{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 6px;border:1px solid #dcdfe7;border-radius:6px;background:#fff;box-shadow:0 1px 0 #dcdfe7;font:600 12px/1 inherit;color:#3a3f4e}',
    'kbd svg{width:12px;height:12px}',
    '.sp{flex:1}',
    '.note{display:none}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    // Touch devices and small screens: no keyboard hints, bigger targets, taller panel.
    '.panel.res .k,.panel.res .sp{display:none}.panel.res .note{display:block}',
    '@media (hover:none),(pointer:coarse),(max-width:600px){.k,.sp{display:none}.note{display:block}}',
    '@media (max-width:600px){.bar{height:54px;padding-left:18px}.panel{margin-top:10px;border-radius:16px}.body{border-radius:0 0 14px 14px;max-height:min(62vh,540px)}.head{padding:12px 16px 4px}ul{padding:4px 6px 8px}li{min-height:50px;padding:10px}.state{padding:32px 18px 26px}.state h3{font-size:18px}.ans{padding:16px}.more .dot{display:none}.more .nw{display:block;margin-top:2px}.foot{padding:10px 14px;font-size:12px}}',
    '@media (prefers-reduced-motion:reduce){.dots i{animation:none}.bar{transition:none}}'
  ].join('');

  var SVGNS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    search: ['c:11,11,7', 'M20 20l-3.5-3.5'],
    x: ['M6 6l12 12', 'M18 6L6 18'],
    up: ['M12 19V5', 'M5 12l7-7 7 7'],
    down: ['M12 5v14', 'M19 12l-7 7-7-7'],
    enter: ['M9 10l-5 5 5 5', 'M20 4v7a4 4 0 0 1-4 4H4'],
    arrow: ['M5 12h14', 'M13 5l7 7-7 7'],
    alert: ['c:12,12,9', 'M12 8v5', 'M12 16h.01']
  };

  function icon(name, width) {
    var s = document.createElementNS(SVGNS, 'svg');
    var attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': String(width || 2), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' };
    for (var a in attrs) s.setAttribute(a, attrs[a]);
    ICONS[name].forEach(function (d) {
      var n;
      if (d.indexOf('c:') === 0) {
        var p = d.slice(2).split(',');
        n = document.createElementNS(SVGNS, 'circle');
        n.setAttribute('cx', p[0]); n.setAttribute('cy', p[1]); n.setAttribute('r', p[2]);
      } else {
        n = document.createElementNS(SVGNS, 'path');
        n.setAttribute('d', d);
      }
      s.appendChild(n);
    });
    return s;
  }

  function el(tag, props, children) {
    var n = document.createElement(tag);
    if (props) for (var k in props) {
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else n.setAttribute(k, props[k]);
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  function mailLink(text) { return el('a', { href: 'mailto:' + EMAIL, text: text || EMAIL }); }
  function kbd(child) { return el('kbd', null, [child]); }

  // ---- Matching ----
  function words(s) { return s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean); }
  function hasPrefix(list, t) { for (var i = 0; i < list.length; i++) if (list[i].indexOf(t) === 0) return true; return false; }

  function filter(all, text) {
    var toks = words(text);
    if (!toks.length) return [];
    var req = toks.filter(function (t) { return !STOP[t]; });
    if (!req.length) req = toks;
    var lower = text.toLowerCase();
    var scored = [];
    all.forEach(function (s, idx) {
      var qw = words(s.q), kw = s.k ? words(s.k) : [];
      var score = 0;
      for (var i = 0; i < req.length; i++) {
        if (hasPrefix(qw, req[i])) score += 3;
        else if (hasPrefix(kw, req[i])) score += 1;
        else return;
      }
      if (s.q.toLowerCase().indexOf(lower) === 0) score += 4;
      scored.push({ s: s, score: score, idx: idx });
    });
    scored.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
    return scored.slice(0, MAX_ITEMS).map(function (x) { return x.s; });
  }

  // Bold the part of each word that matches what was typed (text nodes only, no HTML).
  function highlight(text, toks) {
    var span = el('span', { class: 't' });
    text.split(/(\s+)/).forEach(function (part) {
      if (!part) return;
      var lw = part.toLowerCase(), best = 0;
      for (var i = 0; i < toks.length; i++) if (toks[i].length > best && lw.indexOf(toks[i]) === 0) best = toks[i].length;
      if (best) {
        span.appendChild(el('b', { text: part.slice(0, best) }));
        if (part.length > best) span.appendChild(document.createTextNode(part.slice(best)));
      } else span.appendChild(document.createTextNode(part));
    });
    return span;
  }

  function mount() {
    var host = el('div');
    var sel = script && script.getAttribute('data-target');
    var target = sel && document.querySelector(sel);
    if (target) target.appendChild(host);
    else if (script && script.parentNode && script.parentNode !== document.head) script.parentNode.insertBefore(host, script);
    else document.body.appendChild(host);
    var root = host.attachShadow({ mode: 'open' });

    var input = el('input', {
      type: 'text', maxlength: '300', placeholder: 'Ask anything about SaneDevs...',
      'aria-label': 'Search questions about SaneDevs', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off',
      spellcheck: 'false', enterkeyhint: 'search', role: 'combobox', 'aria-autocomplete': 'list',
      'aria-expanded': 'false', 'aria-controls': 'sd-list'
    });
    var clearBtn = el('button', { type: 'button', class: 'clear', 'aria-label': 'Clear search', hidden: '' }, [el('span', null, [icon('x', 3)])]);
    var goBtn = el('button', { type: 'submit', class: 'go', 'aria-label': 'Search' }, [icon('search', 2.4)]);
    var form = el('form', { class: 'bar', role: 'search' }, [input, clearBtn, goBtn]);

    var body = el('div', { class: 'body' });
    var foot = el('div', { class: 'foot' }, [
      el('span', { class: 'k' }, [kbd(icon('up')), kbd(icon('down')), ' navigate']),
      el('span', { class: 'k' }, [kbd(icon('enter')), ' select']),
      el('span', { class: 'sp' }),
      el('span', { class: 'k' }, [kbd('esc'), ' close']),
      el('span', { class: 'note', text: 'Answers come only from sanedevs.com content' })
    ]);
    var panel = el('div', { class: 'panel', hidden: '' }, [body, foot]);
    var live = el('div', { class: 'sr', role: 'status', 'aria-live': 'polite' });

    var style = el('style'); style.textContent = CSS;
    root.appendChild(style);
    root.appendChild(el('div', { class: 'sd' }, [form, panel, live]));

    var all = FALLBACK.slice(), popular = FALLBACK.length;
    var mode = 'suggest'; // suggest | loading | result
    var items = [], active = -1, seq = 0, wakeTimer = null;
    var coarse = window.matchMedia && window.matchMedia('(pointer:coarse)');
    var small = window.matchMedia && window.matchMedia('(max-width:600px)');
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)');

    // Load the full list right away: cheap, and it wakes a sleeping server before the first question.
    fetch(API + '/api/suggestions')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !Array.isArray(d.suggestions)) return;
        var list = d.suggestions.filter(function (s) { return s && typeof s.q === 'string'; });
        if (!list.length) return;
        all = list;
        popular = Math.min(Number(d.popular) || 5, list.length);
        if (mode === 'suggest' && !panel.hidden) renderSuggest();
      })
      .catch(function () {});

    function clearBody() { while (body.firstChild) body.removeChild(body.firstChild); }
    function clearWake() { clearTimeout(wakeTimer); wakeTimer = null; }
    function syncClear() { if (input.value) clearBtn.removeAttribute('hidden'); else clearBtn.setAttribute('hidden', ''); }

    function open() {
      panel.hidden = false;
      panel.classList.toggle('res', mode !== 'suggest'); // keyboard hints only apply to the suggestion list
      input.setAttribute('aria-expanded', mode === 'suggest' ? 'true' : 'false');
    }
    function close() {
      panel.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    }

    function renderSuggest() {
      mode = 'suggest'; clearWake();
      var text = input.value.trim();
      var toks = words(text);
      var list = text ? filter(all, text) : all.slice(0, popular);
      items = list.map(function (s) { return { q: s.q }; });
      var exact = list.some(function (s) { return s.q.toLowerCase() === text.toLowerCase(); });
      if (text.length >= 2 && !exact) items.push({ q: text, ask: true });
      active = -1;
      input.removeAttribute('aria-activedescendant');
      clearBody();
      body.appendChild(el('div', { class: 'head', id: 'sd-head', text: !text ? 'Popular questions' : list.length ? 'Suggestions' : 'No matching questions' }));
      var ul = el('ul', { role: 'listbox', id: 'sd-list', 'aria-labelledby': 'sd-head' });
      items.forEach(function (it, i) {
        var li = el('li', { role: 'option', id: 'sd-opt-' + i, 'aria-selected': 'false', class: it.ask ? 'ask' : '' }, [
          icon(it.ask ? 'arrow' : 'search'),
          it.ask ? el('span', { class: 't', text: 'Ask “' + it.q + '”' }) : highlight(it.q, toks)
        ]);
        li.addEventListener('mousedown', function (e) { e.preventDefault(); }); // keep focus in the input
        li.addEventListener('click', function () { choose(i); });
        ul.appendChild(li);
      });
      body.appendChild(ul);
      body.scrollTop = 0;
      open();
      live.textContent = text ? (list.length ? list.length + ' suggestions available' : 'No matching questions. Press Enter to ask anyway.') : '';
    }

    function setActive(i) {
      var opts = body.querySelectorAll('[role=option]');
      if (!opts.length) return;
      if (i < 0) i = opts.length - 1;
      if (i >= opts.length) i = 0;
      active = i;
      for (var j = 0; j < opts.length; j++) {
        opts[j].classList.toggle('on', j === i);
        opts[j].setAttribute('aria-selected', j === i ? 'true' : 'false');
      }
      input.setAttribute('aria-activedescendant', opts[i].id);
      opts[i].scrollIntoView({ block: 'nearest' });
    }

    function choose(i) {
      var it = items[i];
      if (!it) return;
      input.value = it.q;
      syncClear();
      ask(it.q);
    }

    function clearSearch() {
      seq++;
      input.value = '';
      syncClear();
      renderSuggest();
      input.focus();
    }

    function showLoading() {
      clearBody();
      var note = el('span', { text: 'Searching SaneDevs...' });
      body.appendChild(el('div', { class: 'load' }, [el('div', { class: 'dots', 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')]), note]));
      wakeTimer = setTimeout(function () { note.textContent = 'Waking up the server, almost there...'; }, 5000);
      open();
      live.textContent = 'Searching';
    }

    function showAnswer(data) {
      mode = 'result'; clearBody();
      var kids = [el('div', { class: 'tag' }, [el('i'), 'Answer']), el('p', { text: String(data.answer || '') })];
      if (data.sources && data.sources.length) {
        var srcs = el('div', { class: 'srcs' }, [el('span', { class: 'lbl', text: 'Sources' })]);
        data.sources.forEach(function (s) { srcs.appendChild(el('span', { class: 'src', text: String(s.title) })); });
        kids.push(srcs);
      }
      kids.push(el('div', { class: 'more' }, ['Still stuck? ', mailLink(), el('span', { class: 'dot', text: ' · ' }), el('span', { class: 'nw', text: 'Reply within one working day' })]));
      body.appendChild(el('div', { class: 'ans' }, kids));
      body.scrollTop = 0;
      open();
      live.textContent = 'Answer ready';
    }

    function showState(iconName, title, text, btnLabel, onBtn) {
      mode = 'result'; clearBody();
      var btn = el('button', { type: 'button', class: 'btn', text: btnLabel });
      btn.addEventListener('click', onBtn);
      body.appendChild(el('div', { class: 'state' }, [el('div', { class: 'ic' }, [icon(iconName)]), el('h3', { text: title }), el('p', null, text), btn]));
      body.scrollTop = 0;
      open();
      live.textContent = title;
    }

    function showEmpty() {
      showState('search', 'No results found',
        ['We couldn’t find that in SaneDevs content. Try another question, or email ', mailLink(), '.'],
        'Clear search', clearSearch);
    }

    function showError(status, q) {
      var title = status === 429 ? 'Slow down a little' : status === 503 ? 'We’re busy right now' : 'Something went wrong';
      var msg = status === 429 ? 'You’re asking a little too fast. Wait a minute and try again, or email ' : 'Please try again in a moment, or email ';
      showState('alert', title, [msg, mailLink(), '.'], 'Try again', function () { ask(q); });
    }

    function ask(q) {
      q = (q || '').trim();
      if (!q) return;
      var my = ++seq;
      mode = 'loading';
      close(); // resets combobox state
      showLoading();
      if (coarse && coarse.matches) input.blur(); // hide the phone keyboard so the answer is visible
      fetch(API + '/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }) })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (data) { return { status: r.status, ok: r.ok, data: data }; });
        })
        .then(function (res) {
          if (my !== seq) return; // the visitor typed or asked something else meanwhile
          clearWake();
          if (!res.ok) return showError(res.status, q);
          if (res.data.refused) return showEmpty();
          showAnswer(res.data);
        })
        .catch(function () { if (my === seq) { clearWake(); showError(0, q); } });
    }

    input.addEventListener('input', function () { seq++; syncClear(); renderSuggest(); });

    input.addEventListener('focus', function () {
      if (mode === 'suggest') renderSuggest(); else open();
      // On phones, bring the box to the top so the keyboard doesn't cover the suggestions.
      if (small && small.matches && host.scrollIntoView) {
        setTimeout(function () { host.scrollIntoView({ block: 'start', behavior: reduced && reduced.matches ? 'auto' : 'smooth' }); }, 250);
      }
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (mode !== 'suggest') { renderSuggest(); }
        else if (panel.hidden) { open(); }
        e.preventDefault();
        if (e.key === 'ArrowDown') setActive(active + 1);
        else setActive(active <= 0 ? items.length - 1 : active - 1);
      } else if (e.key === 'Escape') {
        if (!panel.hidden) { e.preventDefault(); close(); }
        else if (input.value) { e.preventDefault(); clearSearch(); }
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (mode === 'suggest' && !panel.hidden && active >= 0) choose(active);
      else ask(input.value);
    });

    clearBtn.addEventListener('click', clearSearch);

    // Close the suggestion list (not an answer) when the visitor taps or tabs away.
    document.addEventListener('pointerdown', function (e) {
      var path = e.composedPath ? e.composedPath() : [];
      if (path.indexOf(host) === -1 && mode === 'suggest') close();
    });
    root.addEventListener('focusout', function () {
      setTimeout(function () { if (!root.activeElement && mode === 'suggest') close(); }, 0);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
