// LWV help videos on the website.
//
// Reads GCU Cloud's public catalog (https://gcu.legacywestventures.com/api/learn/catalog) in the visitor's
// browser. That catalog lists RELEASED videos only: a draft is never in it, so nothing here can show one.
// The page decides nothing about release; it follows the catalog by itself.
//
// Markup (no framework). Any element with data-learn is a "spot":
//   data-learn="<filter>"     which videos it is about (grammar below; "" = every video)
//   data-learn-show="cards"   poster cards (default) | "links": a short list of Watch links |
//                             "groups": every match grouped by product (the /learn/ page) | "reveal": only unhide
//   data-learn-have="cs1"     hardware this page is about: not repeated in the "Needs ..." line
//   data-learn-max="4"        at most this many videos
// A spot carries the `hidden` attribute in the HTML. It is unhidden only when at least one released video matches,
// so with no released video, no network or JavaScript off it renders nothing: no heading, no empty box.
// Cards go into the spot's [data-learn-slot] child (the spot itself when it has none).
// [data-learn-empty] / [data-learn-error] (hidden in the HTML) are unhidden when the catalog is empty / did not load.
//
// Filter: alternatives joined by " or ", each a list of conditions joined by " and ":
//   product=cs1,fio   the video's product is one of these        product!=...  is none of these
//   place=gcu.rules   one of the video's places is one of these  place!=...
//   needs=cs1,plug    the hardware it needs includes one of these needs!=...
// Example: data-learn="product=irb or needs=irb"
//
// "Needs ..." line: the catalog's `requires` (hardware ids, gcu-cloud/learn/hardware.json) plus the device a
// product's videos need by default; the GCU itself is never named. The website cannot know what a visitor owns,
// so it only ever says what a video needs, never "you do not have".
//
// Played in place in a dialog (captions on, from the public media files, which GCU Cloud serves with CORS);
// each card is also a plain link to the video's public player page on GCU Cloud.
(function () {
  'use strict';

  var ORIGIN = 'https://gcu.legacywestventures.com';
  var catalogUrl = ORIGIN + '/api/learn/catalog';
  var mediaOrigin = ORIGIN;
  // Local testing only: ?learn-catalog=<url> is honoured on localhost, never on the public site, so nobody can
  // make legacywestventures.com show a list from somewhere else.
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && window.URLSearchParams) {
    var override = new URLSearchParams(location.search).get('learn-catalog');
    if (override) { catalogUrl = override; mediaOrigin = new URL(override, location.href).origin; }
  }

  var spots = document.querySelectorAll('[data-learn]');
  if (!spots.length || !window.fetch || !window.Promise || !document.querySelector) return;

  // gcu-cloud/learn/hardware.json (rev 2026-12-20.2): how each piece of hardware is named in a sentence.
  var HARDWARE = {
    irb: 'an IR blaster',
    io4: 'an LWV-IO-4R2D I/O board',
    cs1: 'a CS-1 canopy sensor',
    plug: 'a smart plug',
    'fio-c': 'a FIO-C fertigation controller',
    'fio-p4': 'a FIO-P4 pump module',
    'fio-wq': 'a FIO-WQ water-quality module'
  };
  // The device a product's videos need without saying so (plan: "a product's videos require its device by default").
  var PRODUCT_NEEDS = { fio: ['fio-c'], cs1: ['cs1'], io: ['io4'], irb: ['irb'] };
  // How this website names each product (the catalog's own name is the fallback for one not listed here).
  var PRODUCTS = [
    ['gcu', 'GCU'],
    ['cloud', 'GCU Cloud'],
    ['manager', 'GCU Manager'],
    ['app', 'LWV-GCU app'],
    ['irb', 'IR blaster'],
    ['io', 'LWV-IO-4R2D'],
    ['cs1', 'LWV-CS-1 canopy sensor'],
    ['fio', 'FIO fertigation'],
    ['service', 'Services']
  ];
  var ORDER = {};
  var NAME = {};
  PRODUCTS.forEach(function (p, i) { ORDER[p[0]] = i; NAME[p[0]] = p[1]; });

  var SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
  var MEDIA = /^\/learn\/media\/[a-z0-9][a-z0-9._-]{0,80}$/;
  var SVGNS = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------------------ the catalog
  function clean(raw) {
    var list = raw && Array.isArray(raw.videos) ? raw.videos : [];
    var products = raw && raw.products && typeof raw.products === 'object' ? raw.products : {};
    var out = [];
    var seen = {};
    list.forEach(function (v) {
      if (!v || typeof v !== 'object') return;
      if (v.status !== 'released') return;                       // belt and braces: the public catalog has no drafts
      if (!SLUG.test(String(v.slug || '')) || seen[v.slug]) return;
      if (![v.video, v.captions, v.poster].every(function (p) { return typeof p === 'string' && MEDIA.test(p); })) return;
      var title = text(v.title, 120);
      if (!title) return;
      seen[v.slug] = true;
      var product = /^[a-z0-9][a-z0-9_-]{0,23}$/.test(String(v.product || '')) ? v.product : 'general';
      var needs = [];
      (PRODUCT_NEEDS[product] || []).concat(Array.isArray(v.requires) ? v.requires : []).forEach(function (id) {
        if (HARDWARE[id] && needs.indexOf(id) < 0) needs.push(id);
      });
      out.push({
        slug: v.slug,
        product: product,
        productName: NAME[product] || text(products[product] && products[product].name, 60) || 'More',
        title: title,
        summary: text(v.summary, 400),
        length: lengthOf(v.duration_s),
        page: mediaOrigin + '/learn/' + v.slug,
        video: mediaOrigin + v.video,
        captions: mediaOrigin + v.captions,
        poster: mediaOrigin + v.poster,
        places: (Array.isArray(v.places) ? v.places : []).filter(function (p) { return typeof p === 'string'; }),
        needs: needs
      });
    });
    return out;
  }
  function text(v, max) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''; }
  function lengthOf(s) {
    var n = Math.max(0, Math.round(Number(s) || 0));
    if (!n) return '';
    var r = n % 60;
    return Math.floor(n / 60) + ':' + (r < 10 ? '0' : '') + r;
  }

  // ------------------------------------------------------------------ which videos a spot is about
  function parseFilter(s) {
    s = String(s || '').trim();
    if (!s) return null;                                          // every video
    return s.split(/\s+or\s+/).map(function (alt) {
      return alt.split(/\s+and\s+/).map(function (c) {
        var m = /^(product|place|needs)(!?=)(.+)$/.exec(c.trim());
        return m ? { key: m[1], not: m[2] === '!=', values: m[3].split(',') } : { bad: true };
      });
    });
  }
  function valuesOf(v, key) { return key === 'product' ? [v.product] : key === 'place' ? v.places : v.needs; }
  function matches(v, filter) {
    if (!filter) return true;
    return filter.some(function (conds) {
      return conds.every(function (c) {
        if (c.bad) return false;
        var hit = valuesOf(v, c.key).some(function (x) { return c.values.indexOf(x) >= 0; });
        return c.not ? !hit : hit;
      });
    });
  }

  function needsLine(v, have) {
    var names = v.needs.filter(function (id) { return have.indexOf(id) < 0; }).map(function (id) { return HARDWARE[id]; });
    if (!names.length) return '';
    var list = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    return 'Needs ' + list + '.';
  }

  // ------------------------------------------------------------------ drawing (DOM only, never innerHTML)
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt) e.textContent = txt;
    return e;
  }
  function playIcon(size) {
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', 'M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z');
    p.setAttribute('fill', 'currentColor');
    svg.appendChild(p);
    return svg;
  }

  function card(v, have) {
    var a = el('a', 'lv-card');
    a.href = v.page;
    a.setAttribute('aria-label', 'Play video: ' + v.title + (v.length ? ' (' + v.length + ')' : ''));
    var thumb = el('span', 'lv-thumb');
    var img = el('img');
    img.src = v.poster;
    img.alt = '';
    img.loading = 'lazy';
    img.width = 640;
    img.height = 360;
    thumb.appendChild(img);
    var play = el('span', 'lv-play');
    play.appendChild(playIcon(20));
    thumb.appendChild(play);
    if (v.length) thumb.appendChild(el('span', 'lv-len', v.length));
    a.appendChild(thumb);
    var body = el('span', 'lv-body');
    body.appendChild(el('span', 'lv-title', v.title));
    if (v.summary) body.appendChild(el('span', 'lv-sum', v.summary));
    var need = needsLine(v, have);
    if (need) body.appendChild(el('span', 'lv-needs', need));
    a.appendChild(body);
    a.addEventListener('click', function (e) { openPlayer(e, v, have, a); });
    return a;
  }

  function linkItem(v, have) {
    var li = el('li');
    var a = el('a', 'lv-link');
    a.href = v.page;
    var dot = el('span', 'lv-dot');
    dot.appendChild(playIcon(12));
    a.appendChild(dot);
    a.appendChild(el('span', 'lv-link-title', v.title));
    if (v.length) a.appendChild(el('span', 'lv-link-len', v.length));
    a.addEventListener('click', function (e) { openPlayer(e, v, have, a); });
    li.appendChild(a);
    var need = needsLine(v, have);
    if (need) li.appendChild(el('span', 'lv-needs', need));
    return li;
  }

  function render(spot, videos) {
    var show = spot.getAttribute('data-learn-show') || 'cards';
    var have = String(spot.getAttribute('data-learn-have') || '').split(',').filter(Boolean);
    var max = parseInt(spot.getAttribute('data-learn-max'), 10);
    var list = videos.filter(function (v) { return matches(v, parseFilter(spot.getAttribute('data-learn'))); });
    if (max > 0) list = list.slice(0, max);
    if (!list.length) return false;
    var slot = spot.querySelector('[data-learn-slot]') || spot;
    if (show === 'links') {
      var ul = el('ul', 'lv-links');
      ul.setAttribute('aria-label', 'Help videos');
      list.forEach(function (v) { ul.appendChild(linkItem(v, have)); });
      slot.appendChild(ul);
    } else if (show === 'groups') {
      var groups = {};
      var keys = [];
      list.forEach(function (v) {
        if (!groups[v.product]) { groups[v.product] = []; keys.push(v.product); }
        groups[v.product].push(v);
      });
      keys.sort(function (a, b) { return (a in ORDER ? ORDER[a] : 99) - (b in ORDER ? ORDER[b] : 99); });
      keys.forEach(function (k) {
        var sec = el('section', 'lv-group');
        var id = 'lv-' + k;
        var h = el('h2', 'lv-group-title', groups[k][0].productName);
        h.id = id;
        sec.setAttribute('aria-labelledby', id);
        sec.appendChild(h);
        var grid = el('div', 'lv-grid');
        // under a product's own heading its device goes without saying: "Needs a FIO-C ..." on every FIO card is noise
        var groupHave = have.concat(PRODUCT_NEEDS[k] || []);
        groups[k].forEach(function (v) { grid.appendChild(card(v, groupHave)); });
        sec.appendChild(grid);
        slot.appendChild(sec);
      });
    } else if (show !== 'reveal') {
      var row = el('div', 'lv-grid lv-row');
      list.forEach(function (v) { row.appendChild(card(v, have)); });
      slot.appendChild(row);
    }
    spot.hidden = false;
    return true;
  }

  // ------------------------------------------------------------------ the player
  var dlg = null;
  var opener = null;
  var pushed = false;
  function player() {
    if (dlg) return dlg;
    dlg = el('dialog', 'lv-dialog');
    dlg.setAttribute('aria-labelledby', 'lv-dialog-title');
    var frame = el('div', 'lv-frame');
    var close = el('button', 'lv-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close video');
    var x = document.createElementNS(SVGNS, 'svg');
    x.setAttribute('viewBox', '0 0 24 24');
    x.setAttribute('width', '20');
    x.setAttribute('height', '20');
    x.setAttribute('aria-hidden', 'true');
    var xp = document.createElementNS(SVGNS, 'path');
    xp.setAttribute('d', 'M6 6l12 12M18 6L6 18');
    xp.setAttribute('stroke', 'currentColor');
    xp.setAttribute('stroke-width', '2.2');
    xp.setAttribute('stroke-linecap', 'round');
    x.appendChild(xp);
    close.appendChild(x);
    close.addEventListener('click', function () { shut(true); });
    var video = el('video', 'lv-video');
    video.controls = true;
    video.preload = 'metadata';
    video.setAttribute('playsinline', '');
    video.crossOrigin = 'anonymous';                               // the captions file is on GCU Cloud: CORS, served with *
    video.addEventListener('loadedmetadata', function () {         // captions on from the first second
      if (video.textTracks && video.textTracks[0]) video.textTracks[0].mode = 'showing';
    });
    var meta = el('div', 'lv-meta');
    var h = el('h2', 'lv-dialog-title');
    h.id = 'lv-dialog-title';
    meta.appendChild(h);
    meta.appendChild(el('p', 'lv-dialog-len'));
    meta.appendChild(el('p', 'lv-dialog-sum'));
    meta.appendChild(el('p', 'lv-needs lv-dialog-needs'));
    var page = el('a', 'lv-dialog-page', 'Open on its own page');
    page.target = '_blank';
    page.rel = 'noopener';
    meta.appendChild(page);
    frame.appendChild(close);
    frame.appendChild(video);
    frame.appendChild(meta);
    dlg.appendChild(frame);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) shut(true); });   // a tap outside the frame
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); shut(true); });     // Escape
    window.addEventListener('popstate', function () { if (dlg.open) { pushed = false; shut(false); } });
    document.body.appendChild(dlg);
    return dlg;
  }

  function openPlayer(e, v, have, from) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (typeof HTMLDialogElement !== 'function' || !HTMLDialogElement.prototype.showModal) return;   // the link opens the page
    e.preventDefault();
    var d = player();
    var video = d.querySelector('video');
    while (video.firstChild) video.removeChild(video.firstChild);
    video.poster = v.poster;
    var source = el('source');
    source.src = v.video;
    source.type = 'video/mp4';
    video.appendChild(source);
    var track = el('track');
    track.kind = 'captions';
    track.srclang = 'en';
    track.label = 'English';
    track.src = v.captions;
    track.default = true;
    video.appendChild(track);
    video.setAttribute('aria-label', v.title);
    video.load();
    if (video.textTracks && video.textTracks[0]) video.textTracks[0].mode = 'showing';
    d.querySelector('.lv-dialog-title').textContent = v.title;
    d.querySelector('.lv-dialog-len').textContent = (v.length ? v.length + ' · ' : '') + 'Narrated, with captions';
    d.querySelector('.lv-dialog-sum').textContent = v.summary;
    var need = needsLine(v, have);
    var needEl = d.querySelector('.lv-dialog-needs');
    needEl.textContent = need;
    needEl.hidden = !need;
    d.querySelector('.lv-dialog-page').href = v.page;
    opener = from;
    d.showModal();
    try { history.pushState({ lvPlayer: 1 }, ''); pushed = true; } catch (err) { pushed = false; }
    var p = video.play();
    if (p && p.catch) p.catch(function () { /* the visitor presses play */ });
  }

  function shut(goBack) {
    if (!dlg || !dlg.open) return;
    var video = dlg.querySelector('video');
    video.pause();
    while (video.firstChild) video.removeChild(video.firstChild);
    video.removeAttribute('src');
    video.load();                                                    // stop buffering a video nobody watches
    dlg.close();
    if (goBack && pushed) { pushed = false; history.back(); }
    if (opener && opener.focus) opener.focus();
  }

  // ------------------------------------------------------------------ go
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  var timer = null;
  var gotIt = new Promise(function (resolve, reject) {
    timer = setTimeout(function () { reject(new Error('timeout')); }, 10000);
    fetch(catalogUrl, { mode: 'cors', credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(resolve, reject);
  });
  gotIt.then(function (raw) {
    clearTimeout(timer);
    var videos = clean(raw);
    Array.prototype.forEach.call(spots, function (s) { render(s, videos); });
    if (!videos.length) each('[data-learn-empty]', function (n) { n.hidden = false; });
  }, function () {
    clearTimeout(timer);
    each('[data-learn-error]', function (n) { n.hidden = false; });
  });
})();
