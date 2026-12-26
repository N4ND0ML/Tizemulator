/* Armazenamento de save states: IndexedDB (binário, cota grande) com fallback para localStorage. */
var Store = (function () {
  var db = null, opening = false, failed = false, queue = [];

  function flush(d) { var q = queue; queue = []; for (var i = 0; i < q.length; i++) q[i](d); }
  function open(cb) {
    if (db) { cb(db); return; }
    if (failed || !window.indexedDB) { cb(null); return; }
    queue.push(cb);
    if (opening) return;
    opening = true;
    var req;
    try { req = indexedDB.open('tizemulator', 1); } catch (e) { failed = true; opening = false; flush(null); return; }
    req.onupgradeneeded = function () { try { req.result.createObjectStore('kv'); } catch (e) {} };
    req.onsuccess = function () { db = req.result; opening = false; flush(db); };
    req.onerror = req.onblocked = function () { failed = true; opening = false; flush(null); };
  }

  /* ---- fallback localStorage (base64) ---- */
  function b64(u8) { var s = '', CH = 8192; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CH))); return btoa(s); }
  function unb64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function lsPut(key, v, cb) {
    try { localStorage.setItem('kv:' + key, JSON.stringify({ t: v.t, sys: v.sys, d: b64(v.data) })); if (cb) cb(true); }
    catch (e) { if (cb) cb(false); }
  }
  function lsGet(key, cb) {
    try { var s = localStorage.getItem('kv:' + key); if (!s) { cb(null); return; } var o = JSON.parse(s); cb({ t: o.t, sys: o.sys, data: unb64(o.d) }); }
    catch (e) { cb(null); }
  }

  function put(key, value, cb) {
    open(function (d) {
      if (!d) { lsPut(key, value, cb); return; }
      try {
        var tx = d.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(value, key);
        tx.oncomplete = function () { if (cb) cb(true); };
        tx.onerror = tx.onabort = function () { lsPut(key, value, cb); };
      } catch (e) { lsPut(key, value, cb); }
    });
  }
  function get(key, cb) {
    open(function (d) {
      if (!d) { lsGet(key, cb); return; }
      try {
        var r = d.transaction('kv', 'readonly').objectStore('kv').get(key);
        r.onsuccess = function () { if (r.result) cb(r.result); else lsGet(key, cb); };
        r.onerror = function () { lsGet(key, cb); };
      } catch (e) { lsGet(key, cb); }
    });
  }
  function del(key, cb) {
    try { localStorage.removeItem('kv:' + key); } catch (e) {}
    open(function (d) {
      if (!d) { if (cb) cb(true); return; }
      try { var tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv')['delete'](key); tx.oncomplete = function () { if (cb) cb(true); }; tx.onerror = function () { if (cb) cb(false); }; }
      catch (e) { if (cb) cb(false); }
    });
  }
  return { put: put, get: get, del: del };
})();
