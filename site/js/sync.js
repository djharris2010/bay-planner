/* Copyright (c) 2026 djharris2010. All rights reserved. No license granted; see LICENSE. */
/* Bay Planner account sync (Supabase). Optional: with no supabase.url in config.json, or when signed out, the page
 * works exactly as before from this browser's storage.
 *
 * No library: Supabase Auth (GoTrue) and the REST API (PostgREST) are called with fetch.
 * Sign in: email magic link, or Google when config supabase.google is true. Both return to this page with the session
 * in the URL hash (implicit flow).
 *
 * Sync is a three-way merge per record against the last synced copy (kept in localStorage):
 *   - changed here since the last sync: this browser wins and the record is pushed (a removed record becomes a
 *     deleted marker on the server);
 *   - unchanged here: the server copy wins (or the record is removed here when the server marks it deleted).
 * The first sync after signing in has no synced copy, so everything in this browser is uploaded once (the one-time
 * import) and everything on the server is pulled down. Thumbs never get deleted. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BPSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KINDS = ['spots', 'feedback', 'results'];

  /* ---------- pure helpers (tested in node) ---------- */
  function stable(v) { // JSON with sorted keys, so equal records compare equal
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
  }
  function resultId(e) { return e.id || ((e.at || '') + '|' + (e.spotId || '')); }
  function fbId(spotId, e) { return spotId + '|' + (e.at || ''); }
  // App state -> { kind: { id: record } }
  function toRows(state) {
    var out = { spots: {}, feedback: {}, results: {} };
    (state.mine || []).forEach(function (s) { if (s && s.id) out.spots[s.id] = s; });
    Object.keys(state.feedback || {}).forEach(function (sid) {
      (state.feedback[sid] || []).forEach(function (e) { out.feedback[fbId(sid, e)] = Object.assign({ spotId: sid }, e); });
    });
    (state.log || []).forEach(function (e) { out.results[resultId(e)] = e; });
    return out;
  }
  // { kind: { id: record } } -> app state (order: spots by id order given, feedback and results by time)
  function fromRows(rows) {
    var fb = {};
    Object.keys(rows.feedback).map(function (k) { return rows.feedback[k]; })
      .sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); })
      .forEach(function (e) { var sid = e.spotId, x = Object.assign({}, e); delete x.spotId; (fb[sid] = fb[sid] || []).push(x); });
    var log = Object.keys(rows.results).map(function (k) { return rows.results[k]; })
      .sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    return { mine: Object.keys(rows.spots).map(function (k) { return rows.spots[k]; }), feedback: fb, log: log };
  }
  // local, base: { id: record }; server: { id: { data, deleted } }. Returns { merged: { id: record }, push: [{ id, data, deleted }] }
  function merge3(local, server, base, neverDelete) {
    var ids = {}, merged = {}, push = [];
    [local, server, base].forEach(function (m) { Object.keys(m).forEach(function (k) { ids[k] = true; }); });
    Object.keys(ids).forEach(function (id) {
      var L = local[id], S = server[id], B = base[id];
      var l = L === undefined ? null : stable(L), b = B === undefined ? null : B; // base holds stable strings
      var s = S && !S.deleted ? S.data : null;
      if (l === b) { // unchanged here: server wins (a server delete removes it here)
        if (s != null) merged[id] = s;
      } else if (L !== undefined) { // added or edited here
        merged[id] = L;
        if (!S || S.deleted || stable(s) !== l) push.push({ id: id, data: L, deleted: false });
      } else if (!neverDelete) { // removed here
        if (S && !S.deleted) push.push({ id: id, data: S.data, deleted: true });
      } else if (s != null) merged[id] = s;
    });
    return { merged: merged, push: push };
  }
  function snapshot(rows) {
    var out = {};
    KINDS.forEach(function (k) { out[k] = {}; Object.keys(rows[k]).forEach(function (id) { out[k][id] = stable(rows[k][id]); }); });
    return out;
  }
  function parseHash(hash) {
    var h = String(hash || '').replace(/^#/, ''); if (!/access_token=/.test(h)) return null;
    var p = {}; h.split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); });
    if (!p.access_token) return null;
    var exp = p.expires_at ? Number(p.expires_at) : Math.floor(Date.now() / 1000) + Number(p.expires_in || 3600);
    return { access_token: p.access_token, refresh_token: p.refresh_token || null, expires_at: exp };
  }
  function jwtSub(token) {
    try { var s = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(s + '==='.slice((s.length + 3) % 4))).sub || null; } catch (e) { return null; }
  }

  /* ---------- browser runtime ---------- */
  var LS_SESSION = 'bayplanner.session.v1', LS_SYNC = 'bayplanner.sync.v1';
  var C = null, H = null, session = null, timer = null, busy = false, again = false;
  var status = { state: 'off', email: null, at: null, error: null, pushed: 0 };
  function rd(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function wr(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function notify() { if (H && H.status) H.status(Object.assign({}, status)); }
  function hdr(extra) {
    var h = { apikey: C.anonKey, 'Content-Type': 'application/json' };
    if (session) h.Authorization = 'Bearer ' + session.access_token;
    return Object.assign(h, extra || {});
  }
  function call(path, opts) {
    return fetch(C.url.replace(/\/$/, '') + path, opts).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { var e = new Error('HTTP ' + r.status + (t ? ': ' + t.slice(0, 160) : '')); e.status = r.status; throw e; });
      return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function fresh() {
    if (!session) return Promise.reject(new Error('signed out'));
    if (session.expires_at - 60 > Date.now() / 1000 || !session.refresh_token) return Promise.resolve(session);
    return call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: C.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) })
      .then(function (j) { session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: session.email }; wr(LS_SESSION, session); return session; })
      .catch(function (e) { if (e.status === 400 || e.status === 401) signOutLocal('Your sign-in expired. Sign in again to keep syncing.'); throw e; });
  }
  function signOutLocal(msg) {
    session = null; wr(LS_SESSION, null); wr(LS_SYNC, null);
    status = { state: 'signedout', email: null, at: null, error: msg || null, pushed: 0 }; notify();
  }
  function pullAll() {
    var out = {};
    return Promise.all(KINDS.map(function (k) {
      var sel = k === 'feedback' ? 'id,data' : 'id,data,deleted';
      return call('/rest/v1/' + k + '?select=' + sel, { headers: hdr() }).then(function (rows) {
        out[k] = {}; (rows || []).forEach(function (r) { out[k][r.id] = { data: r.data, deleted: !!r.deleted }; });
      });
    })).then(function () { return out; });
  }
  function pushRows(kind, list, uid) {
    if (!list.length) return Promise.resolve();
    var body = list.map(function (p) {
      var row = { user_id: uid, id: p.id, data: p.data };
      if (kind === 'feedback') { row.spot_id = p.data.spotId; row.at = p.data.at || new Date().toISOString(); }
      else if (kind === 'results') { row.at = p.data.at || new Date().toISOString(); row.deleted = p.deleted; }
      else { row.deleted = p.deleted; row.updated_at = new Date().toISOString(); }
      return row;
    });
    return call('/rest/v1/' + kind + '?on_conflict=user_id,id', { method: 'POST', headers: hdr({ Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify(body) });
  }
  function sync() {
    if (!session) return Promise.resolve();
    if (busy) { again = true; return Promise.resolve(); }
    busy = true; status.state = 'syncing'; notify();
    var base = (rd(LS_SYNC) || {}).snap || { spots: {}, feedback: {}, results: {} };
    var uid;
    return fresh().then(function (s) {
      uid = jwtSub(s.access_token);
      return pullAll();
    }).then(function (server) {
      var local = toRows(H.get()), merged = {}, pushes = {}, n = 0;
      KINDS.forEach(function (k) {
        var m = merge3(local[k], server[k], base[k] || {}, k === 'feedback');
        merged[k] = m.merged; pushes[k] = m.push; n += m.push.length;
      });
      return Promise.all(KINDS.map(function (k) { return pushRows(k, pushes[k], uid); })).then(function () {
        wr(LS_SYNC, { user: uid, snap: snapshot(merged) });
        var after = fromRows(merged);
        if (stable(toRows(after)) !== stable(local)) H.apply(after);
        status = { state: 'synced', email: session && session.email, at: new Date().toISOString(), error: null, pushed: n }; notify();
      });
    }).catch(function (e) {
      status.state = session ? 'error' : 'signedout'; status.error = navigator.onLine === false ? 'Offline: changes stay in this browser and sync when you are back online.' : e.message; notify();
    }).then(function () { busy = false; if (again) { again = false; return sync(); } });
  }
  function loadUser() {
    return fresh().then(function () { return call('/auth/v1/user', { headers: hdr() }); })
      .then(function (u) { if (session) { session.email = u && u.email; wr(LS_SESSION, session); status.email = session.email; notify(); } })
      .catch(function () {});
  }
  var started = false;
  function start() {
    status.state = 'syncing'; status.email = session.email || null; notify();
    loadUser().then(sync);
    if (started) return; started = true;
    window.addEventListener('online', function () { api.changed(0); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') api.changed(0); });
  }
  var api = {
    toRows: toRows, fromRows: fromRows, merge3: merge3, snapshot: snapshot, stable: stable, parseHash: parseHash, jwtSub: jwtSub,
    enabled: function () { return !!(C && C.url && C.anonKey); },
    status: function () { return Object.assign({}, status); },
    // config: { url, anonKey, google }; hooks: { get() -> {mine, feedback, log}, apply(state), status(s) }
    init: function (config, hooks) {
      C = config || null; H = hooks;
      if (!api.enabled()) { status.state = 'off'; notify(); return; }
      var fromHash = parseHash(location.hash);
      if (fromHash) {
        // A different account signing in on this browser starts a fresh merge (no synced copy).
        var prev = rd(LS_SYNC); if (prev && prev.user !== jwtSub(fromHash.access_token)) wr(LS_SYNC, null);
        session = fromHash; wr(LS_SESSION, session);
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      } else session = rd(LS_SESSION);
      if (!session) { status.state = 'signedout'; notify(); return; }
      start();
    },
    // Sign in with the code from the email (DJ, Dec 9: home-screen app). A link opened from Mail lands in Safari, whose
    // storage is separate from the home-screen app, so the code is typed in the app itself. Supabase email OTP:
    // POST /auth/v1/verify {type: 'email', email, token}; the email template must show {{ .Token }}.
    verifyCode: function (email, code) {
      return call('/auth/v1/verify', { method: 'POST', headers: { apikey: C.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'email', email: email, token: String(code).replace(/\s+/g, '') }) })
        .then(function (j) {
          if (!j || !j.access_token) throw new Error('no session in the answer');
          var prev = rd(LS_SYNC); if (prev && prev.user !== jwtSub(j.access_token)) wr(LS_SYNC, null);
          session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: (j.user && j.user.email) || email };
          wr(LS_SESSION, session); start();
        });
    },
    changed: function (delay) {
      if (!session) return;
      clearTimeout(timer); timer = setTimeout(sync, delay == null ? 1500 : delay);
    },
    sync: sync,
    sendLink: function (email) {
      var to = location.origin + location.pathname;
      return call('/auth/v1/otp?redirect_to=' + encodeURIComponent(to), { method: 'POST', headers: { apikey: C.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, create_user: true }) });
    },
    googleUrl: function () { return C.url.replace(/\/$/, '') + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(location.origin + location.pathname); },
    signOut: function () {
      var s = session; signOutLocal(null);
      if (s) fetch(C.url.replace(/\/$/, '') + '/auth/v1/logout', { method: 'POST', headers: { apikey: C.anonKey, Authorization: 'Bearer ' + s.access_token } }).catch(function () {});
    }
  };
  return api;
});
