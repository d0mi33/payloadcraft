/* netstack.js — simulators for "build the internet from zero".
   vanilla js, no dependencies, no network requests, no eval.
   every piece of text reaches the dom through textContent (never innerHTML),
   so nothing a reader types can become markup. */
(function () {
  'use strict';

  // ---------- tiny dom helpers ----------
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k in el && typeof v !== 'string') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid === undefined || kid === null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(el, k); }); return; }
    el.appendChild(typeof kid === 'object' ? kid : document.createTextNode(String(kid)));
  }
  function set(el) { el.replaceChildren(); for (var i = 1; i < arguments.length; i++) add(el, arguments[i]); }
  function btn(label, fn, cls) { return h('button', { type: 'button', class: 'ns-btn' + (cls ? ' ' + cls : ''), onclick: fn, text: label }); }
  function stat(label, el) { return h('div', { class: 'ns-stat' }, h('span', { text: label }), el); }
  function k(text) { return h('div', { class: 'ns-k', text: text }); }
  function vis(ch) { return ch === ' ' ? '·' : ch; }
  function rand(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = rand(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function clamp(v, lo, hi) { v = Number(v); if (!isFinite(v)) v = lo; return Math.min(hi, Math.max(lo, Math.round(v))); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function range(min, max, val, step) { return h('input', { type: 'range', min: String(min), max: String(max), value: String(val), step: String(step || 1), class: 'ns-range' }); }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var TWO32 = 4294967296;

  // a timer that only one sim owns; stopping is idempotent
  function player(stepFn, ms, button) {
    var id = null;
    function stop() { if (id) { clearInterval(id); id = null; } button.textContent = 'play'; }
    function start() { id = setInterval(function () { if (stepFn() === false) stop(); }, ms); button.textContent = 'pause'; }
    button.addEventListener('click', function () { if (id) stop(); else start(); });
    return { stop: stop };
  }

  // ---------- IPv4 helpers ----------
  function parseIP(s) {
    var m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
    if (!m) return null;
    var n = 0;
    for (var i = 1; i <= 4; i++) { var o = Number(m[i]); if (o > 255) return null; n = n * 256 + o; }
    return n;
  }
  function bits(n) { var s = (n >>> 0).toString(2); return '00000000000000000000000000000000'.slice(s.length) + s; }
  function prefixMatch(addr, prefix, len) {
    if (len === 0) return true;
    var shift = 32 - len;
    return Math.floor(addr / Math.pow(2, shift)) === Math.floor(prefix / Math.pow(2, shift));
  }

  var SIMS = {};

  // ================= 01 · packetize =================
  SIMS.packetize = function (root) {
    var ta = h('textarea', { class: 'ns-in ns-ta', maxlength: '200', rows: '2', 'aria-label': 'message to send' });
    ta.value = 'Meet me at the station at 6pm. Bring the blue umbrella.';
    var size = range(4, 16, 8), sizeV = h('b'), loss = range(0, 50, 20, 5), lossV = h('b');
    var sent = h('div', { class: 'ns-pkts' }), arrived = h('div', { class: 'ns-pkts' });
    var naive = h('div', { class: 'ns-out' }), fixed = h('div', { class: 'ns-out' });
    var pkts = [], got = [];

    function cut() {
      sizeV.textContent = size.value + ' bytes'; lossV.textContent = loss.value + '%';
      var msg = ta.value || ' ', n = Number(size.value);
      pkts = [];
      for (var i = 0; i < msg.length; i += n) pkts.push({ no: pkts.length + 1, at: i, data: msg.slice(i, i + n) });
      set(sent, pkts.map(function (p) { return card(p, ''); }));
      set(arrived, h('span', { class: 'ns-muted', text: 'press "send" to push these through the network' }));
      set(naive); set(fixed);
    }
    function card(p, cls, note) {
      return h('div', { class: 'ns-pkt ' + cls },
        h('span', { class: 'ns-pkt-h', text: '#' + p.no + ' · byte ' + p.at }),
        h('span', { class: 'ns-pkt-d', text: p.data.split('').map(vis).join('') }),
        note ? h('span', { class: 'ns-pkt-n', text: note }) : null);
    }
    function send() {
      var p = Number(loss.value) / 100;
      got = [];
      var lost = 0;
      pkts.forEach(function (x) {
        if (Math.random() < p) { lost++; return; }
        got.push(x);
        if (Math.random() < 0.12) got.push(Object.assign({ dup: true }, x));
      });
      shuffle(got);
      set(arrived, got.length ? got.map(function (x) { return card(x, x.dup ? 'is-dup' : '', x.dup ? 'duplicate' : null); }) : h('span', { class: 'ns-muted', text: 'nothing arrived at all' }));
      set(naive, k('if the app just glued them together in arrival order (' + lost + ' lost):'),
        h('code', { text: got.map(function (x) { return x.data; }).join('') || '(empty)' }));
      set(fixed, btn('now let TCP fix it', function () {
        set(fixed, k('with numbering, reordering and resending (parts 05–10):'), h('code', { class: 'ns-good', text: ta.value }),
          h('p', { class: 'ns-small', text: 'Duplicates were recognised by their byte numbers and ignored, the shuffle was undone using those same numbers, and the ' + lost + ' missing packet' + (lost === 1 ? ' was' : 's were') + ' sent again.' }));
      }));
    }
    [ta, size, loss].forEach(function (el) { el.addEventListener('input', cut); });
    set(root,
      h('label', { class: 'ns-field' }, k('your message (up to 200 characters)'), ta),
      h('div', { class: 'ns-row' },
        h('label', { class: 'ns-ctl' }, 'packet size ', size, sizeV),
        h('label', { class: 'ns-ctl' }, 'loss ', loss, lossV),
        btn('send through the network', send, 'is-primary')),
      k('what you sent'), sent, k('what arrived, in arrival order'), arrived, naive, fixed);
    cut();
  };

  // ================= 02 · layers =================
  SIMS.layers = function (root) {
    var where = ['your laptop', 'home router', 'ISP + backbone', 'server'];
    var APP = { cls: 'l-app', name: 'HTTP request', f: ['GET / HTTP/1.1', 'Host: www.example.com'] };
    function TCP(src) { return { cls: 'l-tcp', name: 'TCP segment', f: ['from port ' + src, 'to port 443', 'seq 1001', 'ack 5001'] }; }
    function IP(src, ttl) { return { cls: 'l-ip', name: 'IP datagram', f: ['from ' + src, 'to 198.51.100.20', 'TTL ' + ttl] }; }
    function LINK(kind, a, b) { return { cls: 'l-link', name: kind + ' frame', f: ['from ' + a, 'to ' + b] }; }
    var S = [
      { at: 0, t: 'The browser writes the request', d: 'It is a few lines of text. (Over HTTPS this text would be encrypted by TLS first. It is shown plain here.)', w: [APP] },
      { at: 0, t: 'TCP wraps it', d: 'The operating system adds a TCP header: which program sent it (a temporary port, 51724), which program should get it (443, the web server), and sequence and ack numbers so it can be reassembled and acknowledged.', w: [TCP(51724), APP] },
      { at: 0, t: 'IP wraps that', d: 'Now the addresses of the two computers, and a TTL of 64. This envelope stays on for the whole trip.', w: [IP('192.168.1.23', 64), TCP(51724), APP] },
      { at: 0, t: 'Wi-Fi wraps that', d: 'The outermost envelope is only for this hop: from the laptop’s MAC to the home router’s MAC. (Finding that MAC is ARP, part 13.)', w: [LINK('Wi-Fi', 'laptop MAC', 'router MAC'), IP('192.168.1.23', 64), TCP(51724), APP] },
      { at: 1, t: 'The home router opens two envelopes, no more', d: 'It throws away the Wi-Fi frame, reads the IP destination, finds no better route than "send to the ISP", lowers TTL to 63, and (NAT) swaps the private source for its one public address and port. Then it puts everything in a new frame for the next hop. It never looks at your HTTP.', w: [LINK('Ethernet', 'router MAC', 'ISP MAC'), IP('203.0.113.7', 63), TCP(40001), APP] },
      { at: 2, t: 'Every router on the way does the same', d: 'New outer frame at every hop, TTL one lower each time, IP destination unchanged. After about a dozen hops TTL might be in the low 50s.', w: [LINK('Ethernet', 'core MAC', 'next MAC'), IP('203.0.113.7', 52), TCP(40001), APP] },
      { at: 3, t: 'The server unwraps, layer by layer', d: 'The frame is addressed to it, so it is opened. The IP destination is this machine, so it is opened. Port 443 belongs to the web server, so the bytes go into that connection’s byte stream, in order. The app reads "GET / HTTP/1.1".', w: [APP] }
    ];
    var i = 0, path = h('div', { class: 'ns-path' }), title = h('h4', { class: 'ns-h4' }), desc = h('p', { class: 'ns-small' }), stage = h('div', { class: 'ns-doll-wrap' }), count = h('span', { class: 'ns-count' });
    function draw() {
      var s = S[i];
      set(path, where.map(function (w, j) { return h('span', { class: 'ns-node' + (j === s.at ? ' is-on' : j < s.at ? ' is-past' : ''), text: w }); }));
      title.textContent = s.t; desc.textContent = s.d; count.textContent = (i + 1) + ' / ' + S.length;
      var inner = null;
      for (var j = s.w.length - 1; j >= 0; j--) {
        var L = s.w[j];
        inner = h('div', { class: 'ns-doll ' + L.cls },
          h('div', { class: 'ns-doll-h' }, h('b', { text: L.name }), L.f.map(function (f) { return h('span', { class: 'ns-tag', text: f }); })),
          inner);
      }
      set(stage, inner);
    }
    set(root, path, stage, title, desc,
      h('div', { class: 'ns-row' }, btn('◂ back', function () { i = (i + S.length - 1) % S.length; draw(); }), btn('next ▸', function () { i = (i + 1) % S.length; draw(); }, 'is-primary'), count));
    draw();
  };

  // ================= 03 · ip bits =================
  SIMS.ipbits = function (root) {
    var inp = h('input', { class: 'ns-in', type: 'text', value: '192.168.1.23', maxlength: '15', spellcheck: 'false', 'aria-label': 'IPv4 address' });
    var out = h('div'), err = h('p', { class: 'ns-err' });
    function kind(n) {
      var a = n >>> 24, b = n >>> 16 & 255;
      if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return ['private', 'Only meaningful inside a home or company network. NAT rewrites it on the way out.'];
      if (a === 127) return ['loopback', 'Always means "this same computer". Packets never leave the machine.'];
      if (a === 169 && b === 254) return ['link-local', 'Self-assigned when no router hands out addresses. CS144’s class network uses this range.'];
      if (a === 100 && b >= 64 && b <= 127) return ['carrier-grade NAT', 'Your ISP is sharing one public address among many customers.'];
      if (a >= 224 && a <= 239) return ['multicast', 'Delivered to a group of listeners, not one computer.'];
      if (a >= 240) return ['reserved', 'Not used on the public internet.'];
      if (a === 0) return ['"this network"', 'Used as "any" or "unknown", e.g. 0.0.0.0/0 is the default route.'];
      if ((a === 192 && b === 0 && (n >>> 8 & 255) === 2) || (a === 198 && b === 51 && (n >>> 8 & 255) === 100) || (a === 203 && b === 0 && (n >>> 8 & 255) === 113)) return ['documentation', 'Reserved for examples in books and guides, like this one. Never routed.'];
      return ['public', 'Globally unique and routable: routers anywhere can deliver to it.'];
    }
    function draw() {
      var n = parseIP(inp.value);
      if (n === null) { err.textContent = 'Enter four numbers from 0 to 255, separated by dots.'; set(out); return; }
      err.textContent = '';
      var b = bits(n), kd = kind(n);
      set(out,
        h('div', { class: 'ns-bits' }, [0, 1, 2, 3].map(function (o) {
          return h('div', { class: 'ns-octet' }, h('b', { text: String(n >>> (24 - 8 * o) & 255) }), h('code', { text: b.slice(o * 8, o * 8 + 8) }));
        })),
        h('p', { class: 'ns-small' }, h('span', { class: 'ns-badge', text: kd[0] }), ' ', kd[1]),
        h('p', { class: 'ns-small ns-muted', text: 'As one number: ' + fmt(n) + ' of 4,294,967,296 possible addresses.' }));
    }
    inp.addEventListener('input', draw);
    var presets = ['192.168.1.23', '8.8.8.8', '127.0.0.1', '10.0.0.1', '169.254.144.1', '198.51.100.20'];
    set(root, h('div', { class: 'ns-row' }, inp, presets.map(function (p) { return btn(p, function () { inp.value = p; draw(); }, 'is-small'); })), err, out);
    draw();
  };

  // ================= 04 · terminal replay =================
  SIMS.terminal = function (root) {
    var screen = h('pre', { class: 'ns-term', 'aria-live': 'polite' });
    var timer = null;
    var SESS = {
      http: [
        ['cmd', 'telnet cs144.keithw.org http'],
        ['out', 'Trying <server address>...\nConnected to cs144.keithw.org.\nEscape character is \'^]\'.'],
        ['in', 'GET /hello HTTP/1.1'], ['in', 'Host: cs144.keithw.org'], ['in', 'Connection: close'], ['in', ''],
        ['out', 'HTTP/1.1 200 OK\n<a few header lines: date, server, content type and length>\n\n<the page’s text>\nConnection closed by foreign host.'],
        ['note', 'abbreviated: your real output will show actual addresses, headers and text']
      ],
      chat: [
        ['note', 'two terminals on the same computer'],
        ['cmd', '[A] netcat -v -l -p 9090'], ['out', '[A] Listening on 0.0.0.0 9090'],
        ['cmd', '[B] telnet localhost 9090'], ['out', '[B] Connected to localhost.\n[A] Connection received on localhost'],
        ['in', '[B] hi from the client'], ['out', '[A] hi from the client'],
        ['in', '[A] hi back from the server'], ['out', '[B] hi back from the server'],
        ['note', 'what you type travels as bytes in a TCP stream, in both directions']
      ]
    };
    function play(name) {
      if (timer) clearTimeout(timer);
      screen.replaceChildren();
      var lines = SESS[name], li = 0, ci = 0, cur = null;
      function tick() {
        if (li >= lines.length) return;
        var L = lines[li], typed = L[0] === 'cmd' || L[0] === 'in';
        if (!cur) {
          cur = h('span', { class: 'ns-t-' + L[0] });
          screen.appendChild(cur);
          if (L[0] === 'cmd') cur.appendChild(h('span', { class: 'ns-t-ps', text: '$ ' }));
          if (L[0] === 'note') { cur.textContent = '# ' + L[1]; }
        }
        if (typed && !reduced && ci < L[1].length) {
          cur.appendChild(document.createTextNode(L[1][ci++]));
          timer = setTimeout(tick, 28);
          return;
        }
        if (typed && reduced) cur.appendChild(document.createTextNode(L[1]));
        if (L[0] === 'out') cur.textContent = L[1];
        screen.appendChild(document.createTextNode('\n'));
        li++; ci = 0; cur = null;
        timer = setTimeout(tick, typed ? 260 : 420);
      }
      tick();
    }
    set(root, h('div', { class: 'ns-row' }, btn('fetch a page with telnet', function () { play('http'); }, 'is-primary'), btn('chat with netcat', function () { play('chat'); })), screen);
    play('http');
  };

  // ================= 05 · byte stream =================
  SIMS.bytestream = function (root) {
    var CAP = 12, buf = '', pushed = 0, popped = 0, closed = false, readerGot = '';
    var inp = h('input', { class: 'ns-in', type: 'text', value: 'hello, world! this is a stream', maxlength: '40', 'aria-label': 'bytes to push' });
    var n = h('input', { class: 'ns-in ns-num', type: 'number', min: '1', max: '12', value: '4', 'aria-label': 'bytes to pop' });
    var cells = h('div', { class: 'ns-cells' }), msg = h('p', { class: 'ns-small' }), got = h('code', { class: 'ns-good' });
    var sPush = h('b'), sPop = h('b'), sBuf = h('b'), sAvail = h('b'), sState = h('b');
    function draw() {
      var c = [];
      for (var i = 0; i < CAP; i++) c.push(h('div', { class: 'ns-cell' + (i < buf.length ? ' is-hold' : '') }, i < buf.length ? vis(buf[i]) : ''));
      set(cells, c);
      sPush.textContent = pushed; sPop.textContent = popped; sBuf.textContent = buf.length; sAvail.textContent = CAP - buf.length;
      sState.textContent = closed ? (buf.length ? 'closed' : 'finished') : 'open';
      got.textContent = readerGot || '(nothing yet)';
    }
    function push() {
      if (closed) { msg.textContent = 'The writer already closed the stream. Nothing more can be pushed.'; return; }
      var data = inp.value, room = CAP - buf.length, take = data.slice(0, room);
      buf += take; pushed += take.length;
      inp.value = data.slice(take.length);
      msg.textContent = take.length === data.length ? 'Pushed all ' + take.length + ' bytes.' :
        'Only ' + take.length + ' of ' + data.length + ' bytes fit. The rest stay with the writer until the reader makes room. That is flow control.';
      draw();
    }
    function pop() {
      var k2 = clamp(n.value, 1, CAP), out = buf.slice(0, k2);
      buf = buf.slice(out.length); popped += out.length; readerGot += out;
      msg.textContent = out.length ? 'Reader popped ' + out.length + ' bytes: "' + out + '". Oldest first, always.' : 'Nothing buffered to pop.';
      if (closed && !buf.length) msg.textContent += ' The stream is now finished: closed and fully drained.';
      draw();
    }
    function close() { closed = true; msg.textContent = buf.length ? 'Closed. The reader can still drain the ' + buf.length + ' buffered bytes; then the stream is finished.' : 'Closed and empty, so finished.'; draw(); }
    function reset() { buf = ''; pushed = popped = 0; closed = false; readerGot = ''; inp.value = 'hello, world! this is a stream'; msg.textContent = ''; draw(); }
    set(root,
      h('div', { class: 'ns-row' }, k('writer'), inp, btn('push', push, 'is-primary'), btn('close', close)),
      cells,
      h('div', { class: 'ns-row' }, k('reader'), n, btn('pop', pop, 'is-primary'), btn('reset', reset)),
      msg,
      h('div', { class: 'ns-row' }, stat('pushed', sPush), stat('popped', sPop), stat('buffered', sBuf), stat('room left', sAvail), stat('state', sState)),
      h('p', { class: 'ns-small' }, 'reader has received: ', got));
    draw();
  };

  // ================= 06 · reassembler =================
  SIMS.reassembler = function (root) {
    var MSG = 'HELLO FROM STANFORD!', CAP = 10;
    var PIECES = [
      { id: 'A', at: 0, s: 'HELLO' }, { id: 'B', at: 3, s: 'LO FR' }, { id: 'C', at: 6, s: 'FROM' },
      { id: 'D', at: 8, s: 'OM ST' }, { id: 'E', at: 13, s: 'ANFOR' }, { id: 'F', at: 16, s: 'ORD!', last: true }
    ];
    var have, next, lastSeen, log;
    var cells = h('div', { class: 'ns-cells ns-cells-20' }), pieces = h('div', { class: 'ns-row' }), logEl = h('div', { class: 'ns-log' });
    var sNext = h('b'), sPend = h('b'), sOut = h('code', { class: 'ns-good' });
    function reset() { have = []; next = 0; lastSeen = false; log = ['Click the pieces in any order. Each one carries the index of its first byte.']; draw(); }
    function insert(p) {
      var kept = [], held = [], dropped = [], dup = 0;
      for (var j = 0; j < p.s.length; j++) {
        var idx = p.at + j;
        if (idx < next || have[idx]) { dup++; continue; }
        if (idx >= next + CAP) { dropped.push(idx); continue; }
        have[idx] = true; held.push(idx);
      }
      if (p.last && p.at + p.s.length - 1 < next + CAP) lastSeen = true;
      var before = next;
      while (have[next]) next++;
      var line = 'piece ' + p.id + ' [' + p.at + '] "' + p.s + '": ';
      var parts = [];
      if (next > before) parts.push('bytes ' + before + '–' + (next - 1) + ' written to the stream');
      var stillHeld = held.filter(function (x) { return x >= next; }).length;
      if (stillHeld) parts.push(stillHeld + ' byte' + (stillHeld > 1 ? 's' : '') + ' held (gap before them)');
      if (dup) parts.push(dup + ' byte' + (dup > 1 ? 's' : '') + ' already known, ignored');
      if (dropped.length) parts.push('bytes ' + dropped[0] + '–' + dropped[dropped.length - 1] + ' discarded: beyond capacity (room only up to ' + (next + CAP - 1) + ')');
      log.unshift(line + (parts.join('; ') || 'nothing new') + '.');
      if (next >= MSG.length && lastSeen) log.unshift('All ' + MSG.length + ' bytes in order, and the last piece has arrived. The writer closes the stream.');
      log = log.slice(0, 6); draw();
    }
    function draw() {
      var c = [];
      for (var i = 0; i < MSG.length; i++) {
        var st = i < next ? ' is-ok' : have[i] ? ' is-hold' : i >= next + CAP ? ' is-out' : '';
        c.push(h('div', { class: 'ns-cell' + st, title: 'byte ' + i }, i < next || have[i] ? vis(MSG[i]) : '', h('small', { text: String(i) })));
      }
      set(cells, c);
      set(pieces, PIECES.map(function (p) { return btn(p.id + ' [' + p.at + '] ' + p.s.split('').map(vis).join('') + (p.last ? ' (last)' : ''), function () { insert(p); }, 'is-mono'); }), btn('reset', reset));
      var pend = 0; for (var i2 = next; i2 < MSG.length; i2++) if (have[i2]) pend++;
      sNext.textContent = next; sPend.textContent = pend; sOut.textContent = MSG.slice(0, next) || '(nothing yet)';
      set(logEl, log.map(function (l) { return h('p', { text: l }); }));
    }
    set(root, k('pieces from the network: click to deliver'), pieces, cells,
      h('p', { class: 'ns-legend' }, h('span', { class: 'ns-dot ns-ok' }), 'in the stream ', h('span', { class: 'ns-dot ns-hold' }), 'held ', h('span', { class: 'ns-dot ns-out' }), 'beyond capacity right now'),
      h('div', { class: 'ns-row' }, stat('next byte needed', sNext), stat('bytes pending', sPend)),
      h('p', { class: 'ns-small' }, 'stream so far: ', sOut), logEl);
    reset();
  };

  // ================= 07 · seqno =================
  SIMS.seqno = function (root) {
    var isn = h('input', { class: 'ns-in', type: 'number', min: '0', max: String(TWO32 - 1), value: String(TWO32 - 2), 'aria-label': 'initial sequence number' });
    var abs = h('input', { class: 'ns-in', type: 'number', min: '0', max: '1000000000000', value: '3', 'aria-label': 'absolute sequence number' });
    var odo = h('div', { class: 'ns-odo', 'aria-live': 'polite' }), wrapTxt = h('p', { class: 'ns-small' });
    var sq = h('input', { class: 'ns-in', type: 'number', min: '0', max: String(TWO32 - 1), value: '17', 'aria-label': 'seqno to unwrap' });
    var cp = h('input', { class: 'ns-in', type: 'number', min: '0', max: '1000000000000', value: String(TWO32 * 3), 'aria-label': 'checkpoint' });
    var cands = h('div', { class: 'ns-cands' }), err = h('p', { class: 'ns-err' });
    function read(el, max) { var v = Number(el.value); return Number.isInteger(v) && v >= 0 && v <= max ? v : null; }
    function draw() {
      var I = read(isn, TWO32 - 1), A = read(abs, 1e12), S = read(sq, TWO32 - 1), C = read(cp, 1e12);
      if (I === null || A === null || S === null || C === null) { err.textContent = 'Use whole numbers: ISN and seqno from 0 to 4,294,967,295, others from 0 to 10¹².'; return; }
      err.textContent = '';
      var w = (I + A) % TWO32, digits = String(w).padStart(10, '0');
      set(odo, digits.split('').map(function (d) { return h('span', { text: d }); }));
      wrapTxt.textContent = 'wrap: (ISN ' + fmt(I) + ' + absolute ' + fmt(A) + ') mod 2³² = seqno ' + fmt(w) + (I + A >= TWO32 ? '. The odometer rolled over ' + fmt(Math.floor((I + A) / TWO32)) + ' time' + (Math.floor((I + A) / TWO32) > 1 ? 's' : '') + '.' : '.');
      var off = ((S - I) % TWO32 + TWO32) % TWO32, base = Math.floor(C / TWO32) * TWO32 + off, list = [];
      [base - TWO32, base, base + TWO32].forEach(function (c) { if (c >= 0) list.push(c); });
      var best = list.reduce(function (a, b) { return Math.abs(b - C) < Math.abs(a - C) ? b : a; });
      set(cands, k('seqno ' + fmt(S) + ' could mean any of these absolute numbers (every 2³² apart). The one closest to the checkpoint wins:'),
        list.map(function (c) { return h('div', { class: 'ns-cand' + (c === best ? ' is-best' : '') }, h('b', { text: fmt(c) }), h('span', { text: 'distance from checkpoint: ' + fmt(Math.abs(c - C)) + (c === best ? '  ← unwrap returns this' : '') })); }));
    }
    [isn, abs, sq, cp].forEach(function (el) { el.addEventListener('input', draw); });
    set(root,
      k('wrap: absolute → seqno'),
      h('div', { class: 'ns-row' }, h('label', { class: 'ns-ctl' }, 'ISN ', isn), btn('random ISN', function () { isn.value = String(rand(TWO32)); draw(); }, 'is-small'), h('label', { class: 'ns-ctl' }, 'absolute seqno ', abs)),
      odo, wrapTxt,
      k('unwrap: seqno → absolute (needs a checkpoint)'),
      h('div', { class: 'ns-row' }, h('label', { class: 'ns-ctl' }, 'seqno ', sq), h('label', { class: 'ns-ctl' }, 'checkpoint ', cp)),
      err, cands);
    draw();
  };

  // ================= 08 · handshake =================
  SIMS.handshake = function (root) {
    var x, y, i, rows = h('div', { class: 'ns-seq' }), note = h('p', { class: 'ns-small' }), count = h('span', { class: 'ns-count' });
    function m(n) { return ((n % TWO32) + TWO32) % TWO32; }
    function steps() {
      return [
        { d: 'C', f: 'SYN', seq: x, n: 'The client picks a random ISN and asks to connect. The SYN itself uses up one sequence number.' },
        { d: 'S', f: 'SYN ACK', seq: y, ack: x + 1, n: 'The server picks its own random ISN, and acknowledges the client’s SYN: "next I expect ' + fmt(m(x + 1)) + '".' },
        { d: 'C', f: 'ACK', seq: x + 1, ack: y + 1, n: 'The client acknowledges the server’s SYN. One round trip has passed. Both directions are open.' },
        { d: 'C', f: 'data', seq: x + 1, ack: y + 1, data: 'GET /', n: '5 bytes of data. They occupy seqnos ' + fmt(m(x + 1)) + ' to ' + fmt(m(x + 5)) + '.' },
        { d: 'S', f: 'data', seq: y + 1, ack: x + 6, data: '200 OK', n: 'The server acks the 5 bytes (ack = x + 6) and sends 6 bytes of its own in the same segment.' },
        { d: 'C', f: 'ACK', seq: x + 6, ack: y + 7, n: 'The client acks the server’s 6 bytes.' },
        { d: 'C', f: 'FIN', seq: x + 6, ack: y + 7, n: 'The client is done sending. FIN uses one sequence number, like SYN.' },
        { d: 'S', f: 'ACK', seq: y + 7, ack: x + 7, n: 'The server acks the FIN. The client→server stream is finished, but the server could still send more.' },
        { d: 'S', f: 'FIN', seq: y + 7, ack: x + 7, n: 'Now the server is done too.' },
        { d: 'C', f: 'ACK', seq: x + 7, ack: y + 8, n: 'Last ack. Both streams are finished and the connection is closed.' }
      ];
    }
    function fresh() { x = rand(TWO32); y = rand(TWO32); i = 0; draw(); }
    function draw() {
      var S = steps();
      set(rows, h('div', { class: 'ns-seq-hd' }, h('span', { text: 'client · ISN x = ' + fmt(x) }), h('span'), h('span', { text: 'server · ISN y = ' + fmt(y) })),
        S.slice(0, i + 1).map(function (s, j) {
          var label = [h('b', { text: s.f }), ' seq=' + fmt(m(s.seq))];
          if (s.ack !== undefined) label.push(' ack=' + fmt(m(s.ack)));
          if (s.data) label.push(' "' + s.data + '"');
          return h('div', { class: 'ns-seq-row ' + (s.d === 'C' ? 'is-right' : 'is-left') + (j === i ? ' is-now' : '') },
            h('span', { class: 'ns-seq-end' }), h('div', { class: 'ns-seq-arrow' }, h('span', null, label)), h('span', { class: 'ns-seq-end' }));
        }));
      note.textContent = S[i].n; count.textContent = (i + 1) + ' / ' + S.length;
    }
    set(root, rows, note, h('div', { class: 'ns-row' },
      btn('◂ back', function () { if (i > 0) { i--; draw(); } }),
      btn('next ▸', function () { if (i < steps().length - 1) { i++; draw(); } }, 'is-primary'),
      btn('new connection (new ISNs)', fresh), count));
    fresh();
  };

  // ================= 09 · receive window =================
  SIMS.window = function (root) {
    var CAP = 16, MSS = 6, buf, acked, hist, t;
    var speed = range(0, 8, 2), speedV = h('b'), tank = h('div', { class: 'ns-cells ns-cells-16' }), spark = h('div', { class: 'ns-spark', 'aria-hidden': 'true' });
    var msg = h('p', { class: 'ns-small' }), sWin = h('b'), sAck = h('b'), sRead = h('b'), playBtn = btn('play', function () {}, 'is-primary');
    var readTotal;
    function reset() { buf = 0; acked = 0; readTotal = 0; hist = []; t = 0; msg.textContent = 'Press step or play. Each step: the app reads, then the sender sends what the window allows.'; draw(); }
    function step() {
      t++;
      var r = Math.min(buf, Number(speed.value)); buf -= r; readTotal += r;
      var win = CAP - buf, send = Math.min(win, MSS), probe = false;
      if (win === 0) { send = 0; probe = true; }
      buf += send; acked += send;
      var w = CAP - buf;
      hist.push(w); if (hist.length > 40) hist.shift();
      msg.textContent = probe ? 'Window is 0: the sender may not send data. It sends a 1-byte probe; the receiver has no room and drops it, but the reply carries the current window, still 0.' :
        'App read ' + r + ' byte' + (r === 1 ? '' : 's') + '. Sender sent ' + send + ' (window allowed ' + win + ', at most ' + MSS + ' per segment). Receiver replies: ackno ' + acked + ', window ' + w + '.';
      draw();
    }
    function draw() {
      speedV.textContent = speed.value + ' bytes/step';
      var c = []; for (var i = 0; i < CAP; i++) c.push(h('div', { class: 'ns-cell' + (i < buf ? ' is-hold' : '') }, i < buf ? '■' : ''));
      set(tank, c);
      set(spark, hist.map(function (w) { return h('i', { style: 'height:' + Math.max(4, w / CAP * 100) + '%', class: w === 0 ? 'is-zero' : '' }); }));
      sWin.textContent = CAP - buf; sAck.textContent = acked; sRead.textContent = readTotal;
    }
    speed.addEventListener('input', draw);
    player(step, 700, playBtn);
    set(root,
      h('div', { class: 'ns-row' }, h('label', { class: 'ns-ctl' }, 'app reads ', speed, speedV), btn('step', step), playBtn, btn('reset', reset)),
      k('receive buffer (capacity 16): filled squares are bytes the app hasn’t read yet'), tank,
      h('div', { class: 'ns-row' }, stat('advertised window', sWin), stat('ackno (bytes received)', sAck), stat('bytes read by app', sRead)),
      msg, k('window over time (red = zero)'), spark);
    reset();
  };

  // ================= 10 · sender: the whole of TCP =================
  SIMS.sender = function (root) {
    var MSG = 'HELLO, INTERNET', L = 3, WIN = 9, RTO0 = 200;
    var segs, rcv, ack, rto, elapsed, timer, retx, round;
    var loss = range(0, 60, 30, 5), lossV = h('b'), reo = h('input', { type: 'checkbox', checked: true }), dup = h('input', { type: 'checkbox', checked: true });
    var snd = h('div', { class: 'ns-row' }), net = h('div', { class: 'ns-row' }), rc = h('div', { class: 'ns-cells ns-cells-15' }), logEl = h('div', { class: 'ns-log' });
    var sR = h('b'), sA = h('b'), sT = h('b'), sX = h('b'), playBtn = btn('play', function () {}, 'is-primary');
    function txt(s) { return MSG.slice(s.i, s.i + L).split('').map(vis).join(''); }
    function reset() {
      segs = []; for (var i = 0; i < MSG.length; i += L) segs.push({ i: i, sent: false, acked: false });
      rcv = []; ack = 0; rto = RTO0; elapsed = 0; timer = false; retx = 0; round = 0;
      set(net, h('span', { class: 'ns-muted', text: 'nothing in flight yet' }));
      set(logEl, h('p', { text: 'Press step. Each step is one trip across the network, about 100 ms.' }));
      draw();
    }
    function draw() {
      lossV.textContent = loss.value + '%';
      set(snd, segs.map(function (s) { return h('span', { class: 'ns-chip ' + (s.acked ? 'is-ok' : s.sent ? 'is-info' : ''), text: '[' + s.i + '] ' + txt(s) + (s.acked ? ' ✓' : '') }); }));
      set(rc, MSG.split('').map(function (ch, j) { return h('div', { class: 'ns-cell' + (rcv[j] === 2 ? ' is-ok' : rcv[j] === 1 ? ' is-hold' : '') }, rcv[j] ? vis(ch) : '?', h('small', { text: String(j) })); }));
      sR.textContent = round; sA.textContent = ack; sT.textContent = rto + ' ms'; sX.textContent = retx;
    }
    function step() {
      if (ack >= MSG.length) return false;
      round++;
      var log = [], out = [], prevAck = ack;
      if (timer) {
        elapsed += 100;
        if (elapsed >= rto) {
          var o = segs.filter(function (s) { return s.sent && !s.acked; })[0];
          out.push({ s: o, retx: true }); retx++;
          log.push('Timer expired after ' + rto + ' ms with no progress. Resend the oldest unacked segment [' + o.i + '] and double the RTO to ' + (rto * 2) + ' ms.');
          rto *= 2; elapsed = 0;
        }
      }
      var fresh = 0;
      segs.forEach(function (s) { if (!s.sent && s.i < ack + WIN) { s.sent = true; out.push({ s: s }); fresh++; } });
      if (fresh) log.push('Sender fills the window with ' + fresh + ' new segment' + (fresh > 1 ? 's' : '') + '.');
      if (out.length && !timer) { timer = true; elapsed = 0; }
      var p = Number(loss.value) / 100, pk = [], shown = [];
      out.forEach(function (o) {
        if (Math.random() < p) shown.push({ o: o, f: 'lost' });
        else { pk.push(o); if (dup.checked && Math.random() < 0.25) pk.push({ s: o.s, retx: o.retx, dup: true }); }
      });
      var lostN = shown.length;
      if (reo.checked) shuffle(pk);
      pk.forEach(function (q) {
        var s = q.s, early = s.i > ack, seen = !!rcv[s.i];
        for (var j = s.i; j < Math.min(s.i + L, MSG.length); j++) if (j < ack + WIN && !rcv[j]) rcv[j] = 1;
        while (ack < MSG.length && rcv[ack] === 1) { rcv[ack] = 2; ack++; }
        shown.push({ o: q, f: seen ? 'dup' : early ? 'early' : 'ok' });
      });
      segs.forEach(function (s) { if (!s.acked && s.i + L <= ack) s.acked = true; });
      var lab = { lost: 'lost', dup: 'duplicate, ignored', early: 'early, held', ok: 'in order' }, cls = { lost: 'is-drop', dup: '', early: 'is-hold', ok: 'is-ok' };
      set(net, shown.length ? shown.map(function (x) { return h('span', { class: 'ns-chip ' + cls[x.f], text: '[' + x.o.s.i + '] ' + txt(x.o.s) + (x.o.retx ? ' (resend)' : '') + ' · ' + lab[x.f] }); }) :
        h('span', { class: 'ns-muted', text: 'nothing sent: waiting for the timer' }));
      if (lostN) log.push(lostN + ' segment' + (lostN > 1 ? 's' : '') + ' vanished in the network. Nobody tells the sender.');
      if (ack > prevAck) { log.push('Receiver replies ackno = ' + ack + ': "I have everything before byte ' + ack + '." Progress, so the RTO resets to ' + RTO0 + ' ms.'); rto = RTO0; elapsed = 0; }
      else if (pk.length) log.push('Receiver replies ackno = ' + ack + ' again. Anything after the gap is held, not delivered.');
      if (ack >= MSG.length) { timer = false; log.push('All ' + MSG.length + ' bytes arrived in order. The app reads "' + MSG + '" and never sees the chaos.'); }
      else if (!segs.some(function (s) { return s.sent && !s.acked; })) timer = false;
      set(logEl, log.map(function (l) { return h('p', { text: l }); }));
      draw();
      return ack < MSG.length;
    }
    loss.addEventListener('input', draw);
    var pl = player(step, 1100, playBtn);
    set(root,
      h('div', { class: 'ns-row' },
        h('label', { class: 'ns-ctl' }, 'loss ', loss, lossV),
        h('label', { class: 'ns-ctl' }, reo, ' reorder'), h('label', { class: 'ns-ctl' }, dup, ' duplicate')),
      h('div', { class: 'ns-row' }, btn('step', step), playBtn, btn('reset', function () { pl.stop(); reset(); })),
      k('sender: the message cut into 3-byte segments (window = 9 bytes)'), snd,
      k('the network this step'), net,
      k('receiver: green = in the byte stream, amber = held until the gap fills'), rc,
      h('div', { class: 'ns-row' }, stat('step', sR), stat('ackno', sA), stat('RTO', sT), stat('retransmits', sX)),
      logEl);
    reset();
  };

  // ================= 11 · rtt =================
  SIMS.rtt = function (root) {
    var R = [
      ['across town', 20], ['London → Paris', 344], ['New York → Los Angeles', 3940], ['London → New York', 5570],
      ['London → Sydney', 16990], ['halfway round the Earth', 20000], ['via a geostationary satellite', -1]
    ];
    var km = range(1, 20000, 5570, 1), out = h('div'), sel = 3;
    var chips = h('div', { class: 'ns-row' });
    function draw() {
      set(chips, R.map(function (r, j) { return btn(r[0], function () { sel = j; if (r[1] > 0) km.value = String(r[1]); draw(); }, 'is-small' + (j === sel ? ' is-on' : '')); }));
      var geo = R[sel][1] === -1, d = Number(km.value), ms;
      if (geo) { ms = 4 * 35786 / 299792 * 1000; }
      else { ms = 2 * d / 200000 * 1000; }
      var pct = Math.min(100, ms / 500 * 100);
      set(out,
        h('div', { class: 'ns-big' }, h('b', { text: ms < 10 ? ms.toFixed(2) : Math.round(ms) }), ' ms minimum round trip'),
        h('div', { class: 'ns-bar' }, h('i', { style: 'width:' + pct + '%' })),
        h('p', { class: 'ns-small', text: geo ?
          'A geostationary satellite sits 35,786 km up. A request goes up and down, then the reply goes up and down: about 143,000 km at the speed of light. That’s why old satellite internet felt sluggish. Low-orbit constellations fly about 550 km up and cut this to tens of milliseconds.' :
          fmt(d) + ' km each way is ' + fmt(2 * d) + ' km there and back, at 200,000 km/s in glass. Real pings are often noticeably higher: cables follow coastlines and seabeds rather than straight lines, and every router adds a little queueing delay.' }));
    }
    km.addEventListener('input', function () { if (R[sel][1] === -1) sel = 0; draw(); });
    set(root, chips, h('div', { class: 'ns-row' }, h('label', { class: 'ns-ctl ns-grow' }, 'distance ', km)), out);
    draw();
  };

  // ================= 12 · aimd =================
  SIMS.aimd = function (root) {
    var CAP = 100, W = 640, H = 200, a, b, hist, drops;
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'ns-chart'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Sending rates of two flows over time, converging toward an equal share');
    var msg = h('p', { class: 'ns-small' }), sA = h('b'), sB = h('b'), sF = h('b'), playBtn = btn('play', function () {}, 'is-primary');
    function sv(tag, attrs) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k2) { e.setAttribute(k2, attrs[k2]); }); return e; }
    function reset(randomStart) { a = randomStart ? 5 + rand(80) : 80; b = randomStart ? 5 + rand(20) : 6; hist = [[a, b]]; drops = 0; msg.textContent = 'Flow A starts fast and flow B starts slow. Both add 2 units per round trip. When the link (capacity 100) overflows, both halve.'; draw(); }
    function step() {
      a += 2; b += 2;
      if (a + b > CAP) { a = a / 2; b = b / 2; drops++; msg.textContent = 'Overflow: the queue dropped packets, so both flows halved. Halving shrinks the gap between them by half too.'; }
      else msg.textContent = 'No loss: both add 2. The gap between them stays the same.';
      hist.push([a, b]); if (hist.length > 160) hist.shift();
      draw();
    }
    function draw() {
      svg.replaceChildren();
      svg.appendChild(sv('line', { x1: 0, y1: H - CAP / 100 * (H - 10), x2: W, y2: H - CAP / 100 * (H - 10), class: 'ns-cap' }));
      svg.appendChild(sv('line', { x1: 0, y1: H - 50 / 100 * (H - 10), x2: W, y2: H - 50 / 100 * (H - 10), class: 'ns-fair' }));
      [0, 1].forEach(function (f) {
        var pts = hist.map(function (p, j) { return (j * W / 159).toFixed(1) + ',' + (H - p[f] / 100 * (H - 10)).toFixed(1); }).join(' ');
        svg.appendChild(sv('polyline', { points: pts, class: f ? 'ns-fb' : 'ns-fa', fill: 'none' }));
      });
      sA.textContent = Math.round(a); sB.textContent = Math.round(b);
      sF.textContent = Math.round(Math.min(a, b) / Math.max(a, b) * 100) + '%';
    }
    player(step, 160, playBtn);
    set(root,
      h('div', { class: 'ns-row' }, btn('step', step), playBtn, btn('reset', function () { reset(false); }), btn('random start', function () { reset(true); })),
      svg,
      h('p', { class: 'ns-legend' }, h('span', { class: 'ns-sw ns-sw-a' }), 'flow A ', h('span', { class: 'ns-sw ns-sw-b' }), 'flow B ', h('span', { class: 'ns-sw ns-sw-cap' }), 'link capacity ', h('span', { class: 'ns-sw ns-sw-fair' }), 'fair share (50 each)'),
      h('div', { class: 'ns-row' }, stat('flow A', sA), stat('flow B', sB), stat('fairness (smaller ÷ larger)', sF)),
      msg);
    reset(false);
  };

  // ================= 13 · arp =================
  SIMS.arp = function (root) {
    var DEV = [
      { name: 'your laptop', ip: '192.168.1.23', mac: 'a4:83:e7:12:9b:01', me: true },
      { name: 'home router', ip: '192.168.1.1', mac: '3c:22:fb:00:00:01' },
      { name: 'printer', ip: '192.168.1.50', mac: '00:1b:a9:44:10:7e' },
      { name: 'phone', ip: '192.168.1.77', mac: 'f2:6c:1d:aa:52:93', sleepy: true }
    ];
    var targets = ['192.168.1.1', '192.168.1.50', '192.168.1.77', '192.168.1.99'];
    var t, cache, pending, log, heard;
    var sel = h('select', { class: 'ns-in', 'aria-label': 'destination IP' }, targets.map(function (ip) {
      var d = DEV.filter(function (x) { return x.ip === ip; })[0];
      return h('option', { value: ip, text: ip + ' (' + (d ? d.name : 'nobody has this address') + ')' });
    }));
    var asleep = h('input', { type: 'checkbox' });
    var devs = h('div', { class: 'ns-devs' }), tbl = h('div', { class: 'ns-arp' }), logEl = h('div', { class: 'ns-log' }), clock = h('b');
    function say(s) { log.unshift('t=' + t + 's · ' + s); log = log.slice(0, 7); }
    function reset() { t = 0; cache = {}; pending = {}; log = []; heard = null; say('Empty ARP cache. Pick a destination and send a datagram.'); draw(); }
    function owner(ip) { return DEV.filter(function (d) { return d.ip === ip && !d.me; })[0]; }
    function send() {
      var ip = sel.value; heard = null;
      if (cache[ip]) { say('Cache hit: ' + ip + ' is at ' + cache[ip].mac + '. Frame sent straight to that MAC.'); draw(); return; }
      if (pending[ip] && t - pending[ip].at < 5) {
        pending[ip].q++;
        say('Already asked about ' + ip + ' ' + (t - pending[ip].at) + 's ago, less than 5s ago. Not asking again. Datagram queued (' + pending[ip].q + ' waiting).');
        draw(); return;
      }
      pending[ip] = { at: t, q: (pending[ip] ? pending[ip].q : 0) + 1 };
      heard = ip;
      say('Broadcast to ff:ff:ff:ff:ff:ff: "Who has ' + ip + '? Tell 192.168.1.23." Datagram queued. Everyone on the network hears it.');
      var o = owner(ip);
      if (o && !(o.sleepy && asleep.checked)) {
        cache[ip] = { mac: o.mac, exp: t + 30 };
        var n = pending[ip].q; delete pending[ip];
        say(o.name + ' replies: "' + ip + ' is at ' + o.mac + '." Cached for 30s. ' + n + ' queued datagram' + (n > 1 ? 's' : '') + ' sent.');
      } else {
        say(o ? 'The ' + o.name + ' is asleep and doesn’t answer.' : 'Nobody owns ' + ip + '. No reply.');
      }
      draw();
    }
    function wait(s) {
      heard = null;
      for (var i = 0; i < s; i++) {
        t++;
        Object.keys(cache).forEach(function (ip) { if (cache[ip].exp <= t) { delete cache[ip]; say('Forgot ' + ip + ': its 30 seconds are up. The next send will have to ask again.'); } });
        Object.keys(pending).forEach(function (ip) { if (t - pending[ip].at >= 5) { say('No reply for ' + ip + ' in 5s. Dropped ' + pending[ip].q + ' queued datagram' + (pending[ip].q > 1 ? 's' : '') + '. (A real host might report "host unreachable".)'); delete pending[ip]; } });
      }
      draw();
    }
    function draw() {
      clock.textContent = t + ' s';
      set(devs, DEV.map(function (d) {
        var cls = 'ns-dev' + (d.me ? ' is-me' : '') + (heard && !d.me ? ' is-heard' : '') + (heard === d.ip ? ' is-target' : '');
        return h('div', { class: cls }, h('b', { text: d.name }), h('code', { text: d.ip }), h('code', { class: 'ns-muted', text: d.mac }),
          d.sleepy && asleep.checked ? h('span', { class: 'ns-badge', text: 'asleep' }) : null);
      }));
      var rows = Object.keys(cache).map(function (ip) { return h('div', { class: 'ns-arp-row' }, h('code', { text: ip }), h('code', { text: cache[ip].mac }), h('span', { text: 'forget in ' + (cache[ip].exp - t) + 's' })); })
        .concat(Object.keys(pending).map(function (ip) { return h('div', { class: 'ns-arp-row is-pend' }, h('code', { text: ip }), h('code', { text: '(waiting for reply)' }), h('span', { text: pending[ip].q + ' queued · asked ' + (t - pending[ip].at) + 's ago' })); }));
      set(tbl, h('div', { class: 'ns-arp-row is-h' }, h('span', { text: 'IP' }), h('span', { text: 'MAC' }), h('span', { text: 'status' })), rows.length ? rows : h('div', { class: 'ns-arp-row' }, h('span', { class: 'ns-muted', text: 'empty' })));
      set(logEl, log.map(function (l) { return h('p', { text: l }); }));
    }
    asleep.addEventListener('change', draw);
    set(root,
      devs,
      h('div', { class: 'ns-row' }, k('send a datagram to'), sel, btn('send', send, 'is-primary')),
      h('div', { class: 'ns-row' }, btn('wait 1 s', function () { wait(1); }), btn('wait 5 s', function () { wait(5); }), btn('wait 30 s', function () { wait(30); }),
        h('label', { class: 'ns-ctl' }, asleep, ' phone is asleep'), btn('reset', reset), stat('clock', clock)),
      k('laptop’s ARP cache'), tbl, logEl);
    reset();
  };

  // ================= 14a · router =================
  SIMS.router = function (root) {
    var ROUTES = [
      { p: '0.0.0.0', l: 0, via: '171.67.76.1', ifc: 'default' },
      { p: '10.0.0.0', l: 8, via: null, ifc: 'eth0' },
      { p: '10.3.0.0', l: 16, via: '10.0.0.2', ifc: 'eth0', extra: true },
      { p: '172.16.0.0', l: 16, via: null, ifc: 'eth1' },
      { p: '192.168.0.0', l: 24, via: null, ifc: 'eth2' }
    ];
    var dst = h('input', { class: 'ns-in', type: 'text', value: '10.3.7.9', maxlength: '15', spellcheck: 'false', 'aria-label': 'destination IP' });
    var ttl = h('input', { class: 'ns-in ns-num', type: 'number', min: '0', max: '255', value: '64', 'aria-label': 'TTL' });
    var tbl = h('div', { class: 'ns-rt' }), verdict = h('div', { class: 'ns-verdict' }), err = h('p', { class: 'ns-err' });
    function draw() {
      var n = parseIP(dst.value), T = Number(ttl.value);
      if (n === null || !Number.isInteger(T) || T < 0 || T > 255) { err.textContent = 'Enter a valid IPv4 address and a TTL from 0 to 255.'; set(tbl); set(verdict); return; }
      err.textContent = '';
      var best = null;
      ROUTES.forEach(function (r) { r.m = prefixMatch(n, parseIP(r.p), r.l); if (r.m && (!best || r.l > best.l)) best = r; });
      var db = bits(n);
      set(tbl, h('div', { class: 'ns-rt-row is-h' }, h('span', { text: 'route' }), h('span', { text: 'first bits of destination vs route' }), h('span', { text: 'match?' }), h('span', { text: 'send to' })),
        ROUTES.map(function (r) {
          var rb = bits(parseIP(r.p)).slice(0, r.l);
          var cmp = r.l === 0 ? '(no bits: matches anything)' : db.slice(0, r.l).replace(/(.{8})(?=.)/g, '$1 ') + '\n' + rb.replace(/(.{8})(?=.)/g, '$1 ');
          return h('div', { class: 'ns-rt-row' + (r === best ? ' is-best' : '') + (r.m ? '' : ' is-no') },
            h('code', { text: r.p + '/' + r.l + (r.extra ? ' *' : '') }),
            h('code', { class: 'ns-rt-bits', text: cmp }),
            h('span', { text: r.m ? (r === best ? 'yes ← longest' : 'yes') : 'no' }),
            h('span', { text: r.ifc + (r.via ? ' via ' + r.via : ' (direct)') }));
        }));
      var v;
      if (!best) v = 'No route matches, so the packet is dropped.';
      else if (T <= 1) v = 'Route found (' + best.p + '/' + best.l + '), but TTL ' + T + (T === 0 ? ' is already 0' : ' hits 0 after the decrement') + ', so the packet is dropped. A real router would also send an ICMP "time exceeded" message back to the source.';
      else v = 'Forward out ' + best.ifc + ' to ' + (best.via ? 'next hop ' + best.via : 'the destination itself, which is directly attached') + ', with TTL ' + T + ' → ' + (T - 1) + '.';
      verdict.textContent = v;
    }
    [dst, ttl].forEach(function (el) { el.addEventListener('input', draw); });
    set(root,
      h('div', { class: 'ns-row' }, h('label', { class: 'ns-ctl' }, 'destination ', dst), h('label', { class: 'ns-ctl' }, 'TTL ', ttl),
        ['10.3.7.9', '10.200.1.1', '172.16.4.4', '192.168.0.77', '8.8.8.8'].map(function (p) { return btn(p, function () { dst.value = p; draw(); }, 'is-small'); })),
      err, tbl, verdict,
      h('p', { class: 'ns-small ns-muted', text: '* 10.3.0.0/16 is added for this demo, to show longest-prefix match. The other four routes are from the CS144 checkpoint 6 example.' }));
    draw();
  };

  // ================= 14b · traceroute =================
  SIMS.traceroute = function (root) {
    var HOPS = [
      ['home router', '192.168.1.1', 1], ['ISP edge', '203.0.113.1', 8], ['ISP core', '203.0.113.65', 11],
      ['internet exchange', '192.0.2.10', 17], ['destination network', '198.51.100.1', 23], ['server', '198.51.100.20', 24]
    ];
    var n, path = h('div', { class: 'ns-path' }), tbl = h('div', { class: 'ns-rt' }), msg = h('p', { class: 'ns-small' }), found;
    function reset() { n = 0; found = []; msg.textContent = 'traceroute sends a probe with TTL 1, then TTL 2, and so on. Press "send next probe".'; draw(-1); }
    function probe() {
      if (n >= HOPS.length) return;
      n++;
      var hop = HOPS[n - 1], last = n === HOPS.length;
      found.push(hop);
      msg.textContent = 'Probe with TTL ' + n + ': ' + (n > 1 ? 'each of the first ' + (n - 1) + ' router' + (n > 2 ? 's' : '') + ' lowers TTL by one. ' : '') +
        (last ? 'It reaches the server, which replies. Trace complete.' : 'At the ' + hop[0] + ' TTL hits 0, the packet is dropped, and the ' + hop[0] + ' sends back "time exceeded". That reply reveals its address.');
      draw(n - 1);
    }
    function draw(at) {
      set(path, h('span', { class: 'ns-node is-me', text: 'you' }), HOPS.map(function (hp, j) { return h('span', { class: 'ns-node' + (j === at ? ' is-on' : j < at ? ' is-past' : ''), text: hp[0] }); }));
      set(tbl, h('div', { class: 'ns-rt-row ns-tr is-h' }, h('span', { text: 'TTL' }), h('span', { text: 'who replied' }), h('span', { text: 'address' }), h('span', { text: 'RTT' })),
        found.map(function (hp, j) { return h('div', { class: 'ns-rt-row ns-tr' }, h('span', { text: String(j + 1) }), h('span', { text: hp[0] }), h('code', { text: hp[1] }), h('span', { text: hp[2] + ' ms' })); }));
    }
    set(root, path, h('div', { class: 'ns-row' }, btn('send next probe', probe, 'is-primary'), btn('reset', reset)), msg, tbl,
      h('p', { class: 'ns-small ns-muted', text: 'Illustrative path using documentation addresses. Run your own: traceroute example.com (Linux, macOS) or tracert example.com (Windows).' }));
    reset();
  };

  // ================= 15 · journey =================
  SIMS.journey = function (root) {
    var N = ['laptop', 'Wi-Fi', 'home router', 'ISP', 'backbone', 'server'];
    var S = [
      { at: 0, p: ['03'], t: 'You press Enter on example.com', d: 'The browser needs an IP address, not a name. It asks a DNS server, which is itself a small exchange of UDP packets to port 53. The answer is 198.51.100.20.' },
      { at: 0, p: ['07', '08'], t: 'Open a TCP connection', d: 'The OS picks a free local port (say 51724) and a random ISN, and builds a SYN for 198.51.100.20 port 443.' },
      { at: 0, p: ['14'], t: 'Where to send it first?', d: 'The laptop’s own routing table: 198.51.100.20 isn’t on the home network, so the default route applies. Next hop: the router at 192.168.1.1. The IP header gets TTL 64.' },
      { at: 1, p: ['13', '02'], t: 'Find the router’s MAC, then send', d: 'If the ARP cache has no entry for 192.168.1.1, broadcast "who has 192.168.1.1?" and queue the packet. With the reply, wrap the packet in a Wi-Fi frame to the router’s MAC and transmit it.' },
      { at: 2, p: ['02', '03', '14'], t: 'The home router forwards it', d: 'Strip the Wi-Fi frame. Longest-prefix match: only the default route matches, toward the ISP. TTL 64 → 63. NAT swaps 192.168.1.23:51724 for 203.0.113.7:40001 and notes the swap. New frame onto the cable or fiber.' },
      { at: 3, p: ['14'], t: 'The ISP and the backbone', d: 'About ten more routers, each doing the same: a new link frame, a lookup in a table of around a million prefixes learned by BGP, TTL one lower. Different packets of the same connection may take different paths.' },
      { at: 4, p: ['12'], t: 'A busy queue somewhere', d: 'At a congested link, a router’s queue is full and one of your packets is dropped. Nobody sends an error. The sender will notice by the missing acks.' },
      { at: 5, p: ['08'], t: 'The server answers the SYN', d: 'The frame is for it, the IP is for it, port 443 belongs to the web server. It replies SYN-ACK, which makes the whole trip in reverse (NAT translates it back to 192.168.1.23:51724), and the laptop’s ACK completes the handshake. One round trip has passed.' },
      { at: 5, p: ['04', '05'], t: 'Encryption, then the request', d: 'A TLS handshake (one more round trip), then the browser writes "GET / HTTP/1.1 …" into its outbound byte stream. TCP cuts it into segments, numbers each byte, and keeps copies.' },
      { at: 0, p: ['06', '09', '10'], t: 'The page comes back, with a gap', d: 'The server sends many segments. One is lost. Your reassembler holds the later ones, and your acks keep repeating the same ackno. The server resends the missing segment, after its timer fires or, in real TCP, after three duplicate acks. The gap fills, and everything held is released in order.' },
      { at: 0, p: ['09', '12'], t: 'Speed finds its level', d: 'The server keeps within your advertised window and its own congestion window, growing until it sees loss, then backing off, sharing each link with everyone else’s traffic.' },
      { at: 0, p: ['05', '08'], t: 'The browser reads a perfect byte stream', d: 'In order, complete, no duplicates, as if the network had been perfect. The page renders. Later, each side sends a FIN, or the connection stays open for the next request.' }
    ];
    var i = 0, path = h('div', { class: 'ns-path' }), title = h('h4', { class: 'ns-h4' }), desc = h('p', { class: 'ns-small' }), refs = h('div', { class: 'ns-row' }), count = h('span', { class: 'ns-count' });
    function draw() {
      var s = S[i];
      set(path, N.map(function (w, j) { return h('span', { class: 'ns-node' + (j === s.at ? ' is-on' : ''), text: w }); }));
      title.textContent = (i + 1) + '. ' + s.t; desc.textContent = s.d; count.textContent = (i + 1) + ' / ' + S.length;
      set(refs, k('explained in part'), s.p.map(function (p) { return h('a', { class: 'ns-ref', href: '#' + document.querySelectorAll('.zt-part')[Number(p) - 1].id, text: p }); }));
    }
    set(root, path, title, desc, refs, h('div', { class: 'ns-row' },
      btn('◂ back', function () { i = (i + S.length - 1) % S.length; draw(); }),
      btn('next ▸', function () { i = (i + 1) % S.length; draw(); }, 'is-primary'), count));
    draw();
  };

  // ---------- mount ----------
  function mount() {
    document.querySelectorAll('.ns-sim[data-sim]').forEach(function (box) {
      var fn = SIMS[box.getAttribute('data-sim')], body = box.querySelector('.ns-sim-body');
      if (!fn || !body) return;
      try { fn(body); box.classList.add('is-live'); }
      catch (e) { set(body, h('p', { class: 'ns-err', text: 'This simulator failed to start.' })); if (window.console) console.error(e); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
