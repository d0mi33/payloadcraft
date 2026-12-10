/* awslearn.js — simulators and the recall deck for "aws security, learned from zero".
   vanilla js, no dependencies, no network requests, no eval.
   every piece of text reaches the dom through textContent (never innerHTML).
   the only thing stored is recall-deck progress, in this browser's localStorage. */
(function () {
  'use strict';

  // ---------- tiny dom helpers (same shape as netstack.js) ----------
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
  function k(text) { return h('div', { class: 'ns-k', text: text }); }
  function code(t) { return h('code', { text: t }); }

  // a row of mutually exclusive buttons. opts: [[value, label], ...]
  function seg(label, opts, get, setv) {
    var wrap = h('div', { class: 'al-seg', role: 'group', 'aria-label': label });
    function paint() {
      Array.prototype.forEach.call(wrap.children, function (b) {
        var on = b.dataset.v === String(get());
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    opts.forEach(function (o) {
      var b = btn(o[1], function () { setv(o[0]); paint(); }, 'is-small');
      b.dataset.v = String(o[0]);
      wrap.appendChild(b);
    });
    paint();
    wrap.repaint = paint;
    return h('div', { class: 'al-ctl' }, h('span', { class: 'al-ctl-l', text: label }), wrap);
  }

  // a verdict banner
  function verdict(ok, title, why) {
    return h('div', { class: 'al-verdict ' + (ok === true ? 'is-allow' : ok === 'warn' ? 'is-warn' : 'is-deny') },
      h('b', { text: title }), h('span', { text: why }));
  }

  // one line of a trace. st: ok | warn | stop | skip | info
  function line(st, label, text) {
    var mark = { ok: '✓', warn: '!', stop: '✕', skip: '·', info: '→' }[st] || '·';
    return h('li', { class: 'al-tr al-' + st },
      h('span', { class: 'al-tr-m', 'aria-hidden': 'true', text: mark }),
      h('span', { class: 'al-tr-l', text: label }),
      h('span', { class: 'al-tr-t', text: text }));
  }

  var SIMS = {};

  // ================= 02 · assume a role =================
  SIMS.assume = function (root) {
    var callers = [
      { id: 'lambda', label: 'Lambda service', who: 'lambda.amazonaws.com', same: true, trust: true, idp: true, ext: null,
        note: 'The trust policy names the Lambda service, so Lambda can wear this hat for any function you attach it to.' },
      { id: 'deployer', label: 'deployer role (same account)', who: 'arn:aws:iam::111122223333:role/deployer', same: true, trust: true, idp: true, ext: null,
        note: 'The trust policy names this role\'s ARN directly. In the same account, a trust policy that names you is enough.' },
      { id: 'intern', label: 'intern role (same account)', who: 'arn:aws:iam::111122223333:role/intern', same: true, trust: false, idp: true, ext: null,
        note: 'Being in the same account doesn\'t matter. The trust policy doesn\'t name this role, so STS says no.' },
      { id: 'vendor', label: 'vendor, for you', who: 'arn:aws:iam::999988887777:role/scanner', same: false, trust: true, idp: true, ext: 'c-7f3a',
        note: 'The vendor\'s account is trusted and it sends your ExternalId, c-7f3a. Its own account also lets its role call sts:AssumeRole. Both sides agree.' },
      { id: 'tricked', label: 'vendor, tricked by another customer', who: 'arn:aws:iam::999988887777:role/scanner', same: false, trust: true, idp: true, ext: 'c-19bd',
        note: 'Another customer gave the vendor YOUR role ARN as if it were theirs. The vendor sends that customer\'s ExternalId, c-19bd, which doesn\'t match. This is the confused deputy problem, stopped.' }
    ];
    var cur = callers[0], out = h('div');

    var policy = h('pre', { class: 'ns-pre al-policy' }, code(
      '// trust policy on role/report-reader\n' +
      '"Statement": [\n' +
      '  { "Effect": "Allow", "Principal": { "Service": "lambda.amazonaws.com" },\n' +
      '    "Action": "sts:AssumeRole" },\n' +
      '  { "Effect": "Allow", "Principal": { "AWS": "arn:aws:iam::111122223333:role/deployer" },\n' +
      '    "Action": "sts:AssumeRole" },\n' +
      '  { "Effect": "Allow", "Principal": { "AWS": "arn:aws:iam::999988887777:root" },\n' +
      '    "Action": "sts:AssumeRole",\n' +
      '    "Condition": { "StringEquals": { "sts:ExternalId": "c-7f3a" } } }\n' +
      ']'));

    function run() {
      var c = cur, rows = [], ok = true;
      rows.push(line('info', 'call', c.who + ' → sts:AssumeRole(role/report-reader' + (c.ext ? ', ExternalId=' + c.ext : '') + ')'));
      if (!c.trust) { rows.push(line('stop', 'trust policy', 'No statement names this principal.')); ok = false; }
      else if (c.ext && c.ext !== 'c-7f3a') { rows.push(line('stop', 'trust policy', 'Account matches, but the ExternalId condition fails (' + c.ext + ' ≠ c-7f3a).')); ok = false; }
      else rows.push(line('ok', 'trust policy', 'A statement names this principal' + (c.ext ? ' and the ExternalId matches.' : '.')));
      if (ok) {
        if (c.same) rows.push(line('ok', 'caller\'s own side', 'Same account, and the trust policy names the caller directly, so nothing else is needed.'));
        else rows.push(line('ok', 'caller\'s own side', 'Cross-account: the vendor\'s own identity policy must also allow sts:AssumeRole on your role. It does.'));
        rows.push(line('ok', 'STS returns', 'AccessKeyId ASIAEXAMPLE7Q2H, a secret, a session token. Expires in 1 hour.'));
        rows.push(line('info', 'from now on', 'Every call made with these keys is checked against role/report-reader\'s permission policy, not the caller\'s.'));
      }
      set(out,
        h('ol', { class: 'al-trace' }, rows),
        verdict(ok, ok ? 'AssumeRole succeeds' : 'AccessDenied', c.note));
    }

    set(root,
      seg('who is asking', callers.map(function (c) { return [c.id, c.label]; }),
        function () { return cur.id; },
        function (v) { cur = callers.filter(function (c) { return c.id === v; })[0]; run(); }),
      k('the role\'s trust policy'), policy,
      k('what happens'), out);
    run();
  };

  // ================= 03 · policy evaluator =================
  SIMS.evaluator = function (root) {
    var s;
    var presets = {
      happy:   { label: 'everything allows', cross: false, deny: false, scp: 'allow', rcp: 'allow', bnd: 'none', ses: 'none', idp: true, res: false },
      cross:   { label: 'cross-account, bucket silent', cross: true, deny: false, scp: 'allow', rcp: 'allow', bnd: 'none', ses: 'none', idp: true, res: false },
      bucket:  { label: 'only the bucket policy allows', cross: false, deny: false, scp: 'allow', rcp: 'allow', bnd: 'none', ses: 'none', idp: false, res: true },
      scponly: { label: 'SCP allows, nothing grants', cross: false, deny: false, scp: 'allow', rcp: 'allow', bnd: 'none', ses: 'none', idp: false, res: false },
      bound:   { label: 'boundary leaves it out', cross: false, deny: false, scp: 'allow', rcp: 'allow', bnd: 'omit', ses: 'none', idp: true, res: true },
      deny:    { label: 'allow everywhere + one deny', cross: false, deny: true, scp: 'allow', rcp: 'allow', bnd: 'allow', ses: 'allow', idp: true, res: true }
    };
    function load(p) { s = JSON.parse(JSON.stringify(presets[p])); }
    load('happy');

    var ctlBox = h('div', { class: 'al-ctls' }), out = h('div');
    var request = h('p', { class: 'ns-small' }, 'Request: role ', code('app'), ' calls ', code('s3:GetObject'), ' on ', code('arn:aws:s3:::reports/q3.pdf'), '.');

    function controls() {
      var g = function (key) { return function () { return s[key]; }; };
      var p = function (key) { return function (v) { s[key] = v; run(); }; };
      set(ctlBox,
        seg('accounts', [[false, 'same account'], [true, 'cross-account']], g('cross'), p('cross')),
        seg('explicit deny anywhere', [[false, 'none'], [true, 'yes, a Deny matches']], g('deny'), p('deny')),
        seg('SCP (org)', [['allow', 'includes s3:GetObject'], ['omit', 'leaves it out']], g('scp'), p('scp')),
        seg('RCP (org)', [['allow', 'includes it'], ['omit', 'leaves it out']], g('rcp'), p('rcp')),
        seg('permission boundary', [['none', 'not attached'], ['allow', 'includes it'], ['omit', 'leaves it out']], g('bnd'), p('bnd')),
        seg('session policy', [['none', 'not used'], ['allow', 'includes it'], ['omit', 'leaves it out']], g('ses'), p('ses')),
        seg('identity policy (on the role)', [[true, 'allows'], [false, 'silent']], g('idp'), p('idp')),
        seg('bucket policy (on the resource)', [[true, 'allows this role'], [false, 'silent']], g('res'), p('res')));
    }

    function run() {
      var rows = [], ok = null, why = '';
      rows.push(line('info', 'start', 'Implicit deny. Nothing is allowed yet.'));
      if (s.deny) { rows.push(line('stop', 'explicit deny', 'A Deny statement matches. Nothing can override it.')); ok = false; why = 'An explicit deny always wins, even over an Allow in every other policy.'; }
      else rows.push(line('ok', 'explicit deny', 'No Deny matches.'));

      function guard(name, v, absentOk) {
        if (ok === false) { rows.push(line('skip', name, 'not reached')); return; }
        if (v === 'none') { rows.push(line('skip', name, absentOk)); return; }
        if (v === 'allow') { rows.push(line('ok', name, 'Includes the action, so it doesn\'t block. (It grants nothing.)')); return; }
        rows.push(line('stop', name, 'Doesn\'t include the action, so it caps it out.')); ok = false;
        why = 'The ' + name + ' is a guardrail. Leaving the action out blocks it, whatever the grants say.';
      }
      guard('SCP', s.scp); guard('RCP', s.rcp);
      guard('permission boundary', s.bnd, 'Not attached, so no cap here.');
      guard('session policy', s.ses, 'Not used, so no cap here.');

      if (ok === false) { rows.push(line('skip', 'grants', 'not reached')); }
      else if (s.cross) {
        rows.push(line(s.idp ? 'ok' : 'stop', 'identity policy', s.idp ? 'Allows it (caller\'s account).' : 'Silent. Cross-account needs the caller\'s side too.'));
        rows.push(line(s.res ? 'ok' : 'stop', 'bucket policy', s.res ? 'Allows this role (resource\'s account).' : 'Silent. Cross-account needs the resource\'s side too.'));
        ok = s.idp && s.res;
        why = ok ? 'Cross-account: both the caller\'s identity policy and the bucket policy said yes.'
                 : 'Cross-account needs BOTH sides to allow. ' + (!s.idp && !s.res ? 'Neither does.' : (s.idp ? 'The bucket in the other account never let this role in.' : 'The caller\'s own account never allowed it.'));
      } else {
        rows.push(line(s.idp ? 'ok' : 'skip', 'identity policy', s.idp ? 'Allows it.' : 'Silent.'));
        rows.push(line(s.res ? 'ok' : 'skip', 'bucket policy', s.res ? 'Allows this role.' : 'Silent.'));
        ok = s.idp || s.res;
        why = ok ? 'Same account: one grant is enough, and ' + (s.idp && s.res ? 'both' : s.idp ? 'the identity policy' : 'the bucket policy') + ' gave it.'
                 : 'Nothing granted it. Guardrails that "allow" only mean "not blocked here". Someone still has to say yes.';
      }
      set(out, h('ol', { class: 'al-trace' }, rows), verdict(ok, ok ? 'ALLOW' : 'DENY (AccessDenied)', why));
    }

    var presetRow = h('div', { class: 'ns-row' }, h('span', { class: 'ns-k', text: 'try' }),
      Object.keys(presets).map(function (key) {
        return btn(presets[key].label, function () { load(key); controls(); run(); }, 'is-small');
      }));

    set(root, request, presetRow, ctlBox, k('decision'), out,
      h('p', { class: 'ns-muted' }, 'Simplified to the four rules. AWS documents a few edge cases where a resource policy naming a principal directly is not capped by a boundary or session policy.'));
    controls(); run();
  };

  // ================= 04 · s3 request tracer =================
  SIMS.s3trace = function (root) {
    var s = { proto: 'https', who: 'role', path: 'endpoint', denyHttp: true, onlyVpce: true, pub: false, idp: true, bpa: true, enc: 'kms-ok', de: true };
    var ctlBox = h('div', { class: 'al-ctls' }), out = h('div');

    function controls() {
      var g = function (key) { return function () { return s[key]; }; };
      var p = function (key) { return function (v) { s[key] = v; run(); }; };
      set(ctlBox,
        seg('client speaks', [['https', 'HTTPS'], ['http', 'plain HTTP']], g('proto'), p('proto')),
        seg('signed by', [['role', 'role session'], ['expired', 'expired session'], ['anon', 'nobody (anonymous)']], g('who'), p('who')),
        seg('network path', [['endpoint', 'our VPC endpoint'], ['internet', 'public internet']], g('path'), p('path')),
        seg('bucket policy: deny plain HTTP', [[true, 'present'], [false, 'absent']], g('denyHttp'), p('denyHttp')),
        seg('bucket policy: deny unless our endpoint', [[true, 'present'], [false, 'absent']], g('onlyVpce'), p('onlyVpce')),
        seg('bucket policy: public read (Principal *)', [[false, 'no'], [true, 'yes']], g('pub'), p('pub')),
        seg('role\'s identity policy', [[true, 'allows GetObject on reports/*'], [false, 'silent']], g('idp'), p('idp')),
        seg('Block Public Access', [[true, 'on'], [false, 'off']], g('bpa'), p('bpa')),
        seg('object encryption', [['sse-s3', 'SSE-S3'], ['kms-ok', 'SSE-KMS, role may decrypt'], ['kms-no', 'SSE-KMS, no kms:Decrypt']], g('enc'), p('enc')),
        seg('CloudTrail data events', [[true, 'on'], [false, 'off']], g('de'), p('de')));
    }

    function run() {
      var rows = [], stopped = null, warn = null;
      function step(n, name, st, text) {
        if (stopped) { rows.push(line('skip', n + ' ' + name, 'not reached')); return; }
        rows.push(line(st, n + ' ' + name, text));
        if (st === 'stop') stopped = n + ' · ' + name + ': ' + text;
        if (st === 'warn' && !warn) warn = text;
      }
      // 1 pipe
      if (s.proto === 'http' && s.denyHttp) step('01', 'connection', 'stop', 'aws:SecureTransport is false, and the bucket policy denies that.');
      else if (s.proto === 'http') step('01', 'connection', 'warn', 'Plain HTTP is accepted. The request and the file travel unencrypted.');
      else step('01', 'connection', 'ok', 'HTTPS with TLS 1.2 or newer (AWS refuses older versions).');
      // 2 signature
      if (s.who === 'expired') step('02', 'signature', 'stop', 'ExpiredToken: the session credentials are past their expiry.');
      else if (s.who === 'anon') step('02', 'signature', 'info', 'No signature. The principal is anonymous.');
      else step('02', 'signature', 'ok', 'SigV4 checks out. Principal: role/app session.');
      // 3 path
      if (s.onlyVpce && s.path === 'internet') step('03', 'network path', 'stop', 'Bucket policy denies requests where aws:SourceVpce isn\'t our endpoint.');
      else step('03', 'network path', 'ok', s.path === 'endpoint' ? 'Through vpce-0abc123. The endpoint policy allows our org\'s buckets.' : 'Over the internet. Nothing restricts the path.');
      // 4 policies
      var grantFromPublic = s.pub, grant;
      if (s.who === 'anon') grant = grantFromPublic;
      else grant = s.idp || grantFromPublic;
      if (!grant) step('04', 'policies', 'stop', s.who === 'anon' ? 'Nothing grants anonymous access. Implicit deny.' : 'Neither the identity policy nor the bucket policy grants it. Implicit deny.');
      else step('04', 'policies', 'ok', s.who === 'anon' ? 'The Principal * statement grants it to everyone.' : (s.idp ? 'The identity policy grants it (same account).' : 'Only the public Principal * statement grants it.'));
      // 5 guardrails
      var reliesOnPublic = (s.who === 'anon') || (!s.idp && s.pub);
      if (reliesOnPublic && s.pub && s.bpa) step('05', 'guardrails', 'stop', 'Block Public Access ignores the public statement. The only grant is gone.');
      else if (s.pub && !s.bpa) step('05', 'guardrails', 'warn', 'Block Public Access is off and the bucket is public. Anyone on the internet can read this.');
      else step('05', 'guardrails', 'ok', s.bpa ? 'Block Public Access is on. Nothing here depends on public access.' : 'Block Public Access is off, but nothing is public.');
      // 6 keys
      if (s.enc === 'sse-s3') step('06', 'encryption', 'ok', 'SSE-S3: S3 decrypts it transparently. No extra permission needed.');
      else if (s.who === 'anon') step('06', 'encryption', 'stop', 'SSE-KMS: an anonymous caller can never be allowed kms:Decrypt.');
      else if (s.enc === 'kms-no') step('06', 'encryption', 'stop', 'SSE-KMS: the key policy doesn\'t let this role call kms:Decrypt. A second, separate door.');
      else step('06', 'encryption', 'ok', 'SSE-KMS: kms:Decrypt is allowed, and the decrypt is logged.');
      // 7 protection
      step('07', 'protection', 'info', 'Reads change nothing. Versioning and Object Lock matter for writes and deletes.');
      // 8 proof
      if (stopped) rows.push(line(s.de ? 'info' : 'warn', '08 proof', s.de ? 'Even the denied attempt is logged as a data event.' : 'Data events are off: CloudTrail has no record of this attempt.'));
      else if (s.de) step('08', 'proof', 'ok', 'The data event records who read which object, when, and from where.');
      else step('08', 'proof', 'warn', 'It works, but nothing records that this object was read.');

      var v = stopped ? verdict(false, 'AccessDenied', 'Stopped at ' + stopped)
        : warn ? verdict('warn', '200 OK, with a problem', warn)
        : verdict(true, '200 OK', 'Every check passed, and you could prove it later.');
      set(out, h('ol', { class: 'al-trace' }, rows), v);
    }

    function locked() { return { proto: 'https', who: 'role', path: 'endpoint', denyHttp: true, onlyVpce: true, pub: false, idp: true, bpa: true, enc: 'kms-ok', de: true }; }
    function preset(label, change) { return btn(label, function () { s = locked(); change(s); controls(); run(); }, 'is-small'); }
    var presetRow = h('div', { class: 'ns-row' }, h('span', { class: 'ns-k', text: 'try' }),
      preset('locked down', function () {}),
      preset('the 2017 leak', function (x) { x.who = 'anon'; x.path = 'internet'; x.denyHttp = false; x.onlyVpce = false; x.pub = true; x.idp = false; x.bpa = false; x.enc = 'sse-s3'; x.de = false; }),
      preset('HTTP from an old client', function (x) { x.proto = 'http'; }),
      preset('HTTP, no deny in place', function (x) { x.proto = 'http'; x.denyHttp = false; }),
      preset('forgot kms:Decrypt', function (x) { x.enc = 'kms-no'; }),
      preset('called from a laptop', function (x) { x.path = 'internet'; }));

    set(root, h('p', { class: 'ns-small' }, 'Request: ', code('GET /q3.pdf'), ' on bucket ', code('reports'), ', from an app in our VPC.'),
      presetRow, ctlBox, k('trace'), out);
    controls(); run();
  };

  // ================= 05 · envelope encryption =================
  SIMS.envelope = function (root) {
    var steps = [
      { kms: 'KMS key K (never leaves KMS)', app: '—', disk: '—', t: 'Start. KMS holds key K inside its hardware. Your app has nothing yet.' },
      { kms: 'K', app: 'plaintext data key D · wrapped copy [D]K', disk: '—', t: 'App calls GenerateDataKey(K). KMS returns a fresh data key D twice: once in the clear, once wrapped (encrypted) under K.' },
      { kms: 'K', app: 'D · [D]K · file → [file]D', disk: '—', t: 'App encrypts the file locally with D (AES-256-GCM). This is fast, and KMS never sees your data.' },
      { kms: 'K', app: '[D]K · [file]D', disk: '—', t: 'App wipes plaintext D from memory. From now on, only KMS can turn [D]K back into D.' },
      { kms: 'K', app: '—', disk: '[file]D + [D]K stored side by side', t: 'Store the encrypted file next to its wrapped key. On their own, both are useless to whoever steals the disk.' },
      { kms: 'K · checks key policy, logs to CloudTrail', app: '[D]K', disk: '[file]D + [D]K', t: 'To read: app sends [D]K to KMS Decrypt. KMS checks the key policy for this caller and records the call.' },
      { kms: 'K', app: 'D → file', disk: '[file]D + [D]K', t: 'KMS returns D. App decrypts the file locally, then wipes D again. Disable K, and every file under it is unreadable at once.' }
    ];
    var i = 0, view = h('div');
    function paint() {
      var st = steps[i];
      set(view,
        h('div', { class: 'al-env' },
          h('div', { class: 'al-env-box al-env-kms' }, h('span', { class: 'zt-k', text: 'inside KMS' }), h('b', { text: st.kms })),
          h('div', { class: 'al-env-box' }, h('span', { class: 'zt-k', text: 'your app (memory)' }), h('b', { text: st.app })),
          h('div', { class: 'al-env-box' }, h('span', { class: 'zt-k', text: 'storage (S3, EBS…)' }), h('b', { text: st.disk }))),
        h('div', { class: 'ns-log' }, h('p', { text: 'step ' + (i + 1) + ' of ' + steps.length }), h('p', { text: st.t })));
    }
    set(root,
      h('div', { class: 'ns-row' },
        btn('◂ back', function () { if (i > 0) { i--; paint(); } }, 'is-small'),
        btn('next ▸', function () { if (i < steps.length - 1) { i++; paint(); } }, 'is-primary is-small'),
        btn('restart', function () { i = 0; paint(); }, 'is-small')),
      view);
    paint();
  };

  // ================= 06 · vpc packet path =================
  SIMS.vpc = function (root) {
    var s = { igw: true, naclIn: true, naclOut: false, sg: true };
    var ctlBox = h('div', { class: 'al-ctls' }), out = h('div');
    function controls() {
      var g = function (key) { return function () { return s[key]; }; };
      var p = function (key) { return function (v) { s[key] = v; run(); }; };
      set(ctlBox,
        seg('route table: 0.0.0.0/0 → igw', [[true, 'present'], [false, 'missing']], g('igw'), p('igw')),
        seg('NACL inbound: allow tcp 443', [[true, 'yes'], [false, 'no']], g('naclIn'), p('naclIn')),
        seg('NACL outbound: allow tcp 1024-65535', [[true, 'yes'], [false, 'no']], g('naclOut'), p('naclOut')),
        seg('security group inbound: allow tcp 443', [[true, 'yes'], [false, 'no']], g('sg'), p('sg')));
    }
    function hop(st, t) { return h('span', { class: 'al-hop al-' + st, text: t }); }
    function run() {
      var dead = null, there = [], back = [];
      function go(list, ok, label, fail) {
        if (dead) { list.push(hop('skip', label)); return; }
        if (ok) list.push(hop('ok', label)); else { list.push(hop('stop', label)); dead = fail; }
      }
      there.push(hop('info', 'you 203.0.113.9:51544'));
      go(there, s.igw, 'internet gateway', 'The subnet has no route to the internet gateway, so it isn\'t public. Nothing from outside can reach it.');
      go(there, s.naclIn, 'NACL in :443', 'The NACL has no inbound rule for 443. The final * rule denies it.');
      go(there, s.sg, 'security group :443', 'The security group has no rule allowing 443. Security groups only allow, so no rule means no.');
      go(there, true, 'web server 10.0.1.20:443', '');
      back.push(hop(dead ? 'skip' : 'ok', 'security group (stateful: reply allowed)'));
      go(back, s.naclOut, 'NACL out :51544', 'The request got in, but the NACL is stateless. The reply to port 51544 has no outbound rule, so it\'s dropped and the browser hangs.');
      go(back, s.igw, 'internet gateway', '');
      go(back, true, 'you', '');
      set(out,
        h('div', { class: 'al-path' }, h('span', { class: 'ns-k', text: 'request' }), h('div', { class: 'al-hops' }, there)),
        h('div', { class: 'al-path' }, h('span', { class: 'ns-k', text: 'reply' }), h('div', { class: 'al-hops' }, back)),
        dead ? verdict(false, 'connection fails', dead) : verdict(true, 'page loads', 'Route, NACL both ways, and the security group all agree.'));
    }
    set(root, h('p', { class: 'ns-small' }, 'A browser at ', code('203.0.113.9'), ' opens ', code('https://10.0.1.20'), ' (via its public IP) on a server in a subnet.'),
      ctlBox, out);
    controls(); run();
  };

  // ================= 07 · imds ssrf =================
  SIMS.imds = function (root) {
    var ver = 'v1', i = 0, view = h('div');
    var base = 'GET /preview?url=http://169.254.169.254';
    var scripts = {
      v1: [
        ['atk', base + '/latest/meta-data/iam/security-credentials/'],
        ['srv', '200 OK · web-app-role'],
        ['atk', base + '/latest/meta-data/iam/security-credentials/web-app-role'],
        ['srv', '200 OK · { "AccessKeyId": "ASIAEXAMPLE4TQ", "SecretAccessKey": "wJalr…EXAMPLE", "Token": "IQoJ…", "Expiration": "+6h" }'],
        ['bad', 'The attacker now acts as web-app-role from their own laptop: aws s3 ls, aws s3 sync … Every bucket that role can read is theirs.']
      ],
      v2: [
        ['atk', base + '/latest/meta-data/iam/security-credentials/'],
        ['srv', '401 Unauthorized · no session token'],
        ['atk', 'needs: PUT /latest/api/token with header X-aws-ec2-metadata-token-ttl-seconds'],
        ['srv', 'The vulnerable endpoint only fetches URLs with GET and can\'t set custom headers, so there\'s no token.'],
        ['ok', 'No credentials leak. The SSRF bug is still a bug, but it no longer hands over the role.']
      ]
    };
    function paint() {
      var sc = scripts[ver];
      set(view, h('div', { class: 'al-term' }, sc.slice(0, i + 1).map(function (r) {
        return h('p', { class: 'al-term-' + r[0] }, h('span', { text: { atk: 'attacker ▸ ', srv: 'server  ◂ ', bad: 'result  ✕ ', ok: 'result  ✓ ' }[r[0]] }), r[1]);
      })));
    }
    var nextB = btn('next ▸', function () { if (i < scripts[ver].length - 1) { i++; paint(); } }, 'is-primary is-small');
    set(root,
      seg('instance requires', [['v1', 'IMDSv1 allowed'], ['v2', 'IMDSv2 only']], function () { return ver; }, function (v) { ver = v; i = 0; paint(); }),
      h('div', { class: 'ns-row' }, nextB, btn('show all', function () { i = scripts[ver].length - 1; paint(); }, 'is-small'), btn('restart', function () { i = 0; paint(); }, 'is-small')),
      view);
    paint();
  };

  // ================= 12 · recall deck (leitner boxes) =================
  SIMS.recall = function (root) {
    var cards = [], parts = [];
    try { cards = JSON.parse(document.getElementById('al-cards').textContent) || []; } catch (e) { cards = []; }
    try { parts = JSON.parse(document.getElementById('al-parts').textContent) || []; } catch (e) { parts = []; }
    var partName = {}; parts.forEach(function (p, i) { partName[p.id] = String(i + 1).padStart(2, '0') + ' · ' + p.t; });

    // a stable id per card, from its question
    function hash(str) { var x = 5381; for (var i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0; return 'c' + (x >>> 0).toString(36); }
    // new cards come in page order: part 01 first
    var partIdx = {}; parts.forEach(function (p, i) { partIdx[p.id] = i; });
    cards.forEach(function (c, i) { c.id = hash(c.q); c.o = i; });
    cards.sort(function (a, b) { return ((partIdx[a.p] || 0) - (partIdx[b.p] || 0)) || (a.o - b.o); });

    var KEY = 'pc-awslearn-v1', DAY = 86400000, GAP = [0, 1, 3, 7, 16, 35]; // box n → days until due again
    var store = {};
    var canStore = (function () { try { localStorage.setItem(KEY + '-t', '1'); localStorage.removeItem(KEY + '-t'); return true; } catch (e) { return false; } })();
    if (canStore) { try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { store = {}; } }
    function save() { if (canStore) { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* quota: keep in memory */ } } }

    var filter = 'all', queue = [], cur = null, shown = false;
    var stats = h('div', { class: 'ns-row al-stats' }), stage = h('div'), sel = h('select', { class: 'ns-in', 'aria-label': 'which part' });
    add(sel, h('option', { value: 'all', text: 'all parts' }));
    parts.forEach(function (p) { if (p.id !== 'scenarios' && p.id !== 'recall') add(sel, h('option', { value: p.id, text: partName[p.id] })); });
    sel.addEventListener('change', function () { filter = sel.value; build(); });

    function now() { return Date.now(); }
    function inScope(c) { return filter === 'all' || c.p === filter; }
    function isDue(c) { var r = store[c.id]; return !r || r.due <= now(); }
    function build() {
      var due = cards.filter(function (c) { return inScope(c) && store[c.id] && isDue(c); });
      var fresh = cards.filter(function (c) { return inScope(c) && !store[c.id]; });
      for (var i = due.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = due[i]; due[i] = due[j]; due[j] = t; }
      queue = due.concat(fresh.slice(0, 15));
      next();
    }
    function next() { cur = queue.shift() || null; shown = false; paint(); }
    function grade(knew) {
      var r = store[cur.id] || { b: 0 };
      r.b = knew ? Math.min(r.b + 1, GAP.length - 1) : 1;
      r.due = now() + GAP[r.b] * DAY - 3600000; // an hour early, so "tomorrow" means tomorrow
      store[cur.id] = r; save();
      if (!knew) queue.splice(Math.min(3, queue.length), 0, cur); // see it again soon in this session
      next();
    }
    function counts() {
      var scope = cards.filter(inScope), c = { due: 0, fresh: 0, learning: 0, solid: 0 };
      scope.forEach(function (x) { var r = store[x.id]; if (!r) c.fresh++; else { if (r.due <= now()) c.due++; if (r.b >= 4) c.solid++; else c.learning++; } });
      return c;
    }
    function stat(label, v) { return h('div', { class: 'ns-stat' }, h('span', { text: label }), h('b', { text: String(v) })); }
    function paint() {
      var c = counts();
      set(stats, sel, stat('due now', c.due), stat('new', c.fresh), stat('learning', c.learning), stat('solid', c.solid));
      if (!cur) {
        set(stage, h('div', { class: 'al-card is-done' },
          h('p', { class: 'al-card-q', text: 'Nothing due right now.' }),
          h('p', { class: 'ns-small', text: c.fresh ? 'There are still new cards. Press "more" to start another batch.' : 'Come back tomorrow. Cards you knew come back later, on purpose.' }),
          h('div', { class: 'ns-row' }, c.fresh ? btn('more', build, 'is-primary') : null)));
        return;
      }
      var r = store[cur.id];
      set(stage, h('div', { class: 'al-card' },
        h('div', { class: 'al-card-h' }, h('span', { text: partName[cur.p] || cur.p }), h('span', { text: r ? 'box ' + r.b + ' of ' + (GAP.length - 1) : 'new card' })),
        h('p', { class: 'al-card-q', text: cur.q }),
        shown ? h('p', { class: 'al-card-a', text: cur.a }) : null,
        h('div', { class: 'ns-row' },
          shown ? [btn('I knew it', function () { grade(true); }, 'is-primary'), btn('not yet', function () { grade(false); })]
                : btn('reveal answer', function () { shown = true; paint(); }, 'is-primary'),
          h('span', { class: 'ns-count', text: queue.length + ' more in this round' }))));
    }
    var reset = btn('reset progress', function () {
      if (window.confirm('Forget all recall progress on this page? This only affects this browser.')) { store = {}; save(); build(); }
    }, 'is-small');

    set(root, stats, stage,
      h('div', { class: 'ns-row' }, h('span', { class: 'ns-muted', text: cards.length + ' cards · ' + (canStore ? 'saved in this browser only, never sent anywhere' : 'storage is off in this browser, so progress resets on reload') }), h('span', { class: 'ns-grow' }), reset));
    build();
  };

  // ---------- mount ----------
  function boot() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-sim]'), function (box) {
      var fn = SIMS[box.getAttribute('data-sim')];
      var body = box.querySelector('.ns-sim-body');
      if (!fn || !body) return;
      try { fn(body); } catch (e) { /* leave the noscript summary text alone if a sim fails */ if (window.console) console.error(e); }
    });
  }
  // jump links: open whatever folded <details> the target sits in, then bring it into view
  function reveal(id) {
    var el = id && document.getElementById(id);
    if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    var own = el.querySelector && el.querySelector(':scope > details');
    if (own) own.open = true;
    for (var p = el.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
    el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.al a[href^="#"]');
    if (!a) return;
    var id = decodeURIComponent(a.getAttribute('href').slice(1));
    if (!document.getElementById(id)) return;
    e.preventDefault();
    if (history.replaceState) history.replaceState(null, '', '#' + id);
    reveal(id);
  });
  window.addEventListener('hashchange', function () { reveal(decodeURIComponent(location.hash.slice(1))); });

  function start() { boot(); if (location.hash) reveal(decodeURIComponent(location.hash.slice(1))); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
