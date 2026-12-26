/* Biblioteca de ROMs: varre o pacote do app (wgt-package/roms) e pendrives USB pela Filesystem API da Samsung,
   lê arquivos e extrai .zip. Formatos: .sfc .smc .swc .fig (SNES), .sms .gg (Master System/Game Gear), .zip */
var RomLib = (function () {
  var SYS = { sfc: 'snes', smc: 'snes', swc: 'snes', fig: 'snes', sms: 'sms', gg: 'sms', nes: 'nes', unf: 'nes', unif: 'nes', a26: 'a2600', bin: 'a2600' };
  var IMG = { jpg: 1, jpeg: 1, png: 1, gif: 1, bmp: 1, webp: 1 }, IMG_MAX = 8 * 1048576;
  var MAXNAME = 128, MAX_DIRS = 400, MAX_DEPTH = 4;

  function extOf(n) { var i = n.lastIndexOf('.'); return i < 0 ? '' : n.slice(i + 1).toLowerCase(); }
  function baseOf(n) { var s = n.lastIndexOf('/'); return s < 0 ? n : n.slice(s + 1); }
  function stripExt(n) { var i = n.lastIndexOf('.'); return i <= 0 ? n : n.slice(0, i); }
  function display(n) { var b = stripExt(n); if (b.length > MAXNAME) b = b.slice(0, MAXNAME - 1) + '\u2026'; return b; }
  function wanted(n, size) {
    var e = extOf(n);
    if (e === 'bin') return size === undefined || (size >= 1024 && size <= 524288);   // .bin solto só conta se tiver tamanho de cartucho de Atari
    return e === 'zip' || !!SYS[e];
  }
  function wantedImg(n, size) { return !!IMG[extOf(n)] && (size === undefined || (size > 0 && size <= IMG_MAX)); }
  function hasFS() { return typeof tizen !== 'undefined' && tizen.filesystem && typeof tizen.filesystem.resolve === 'function'; }
  function encPath(p) { var a = p.split('/'), o = []; for (var i = 0; i < a.length; i++) o.push(encodeURIComponent(a[i])); return o.join('/'); }

  function entry(file, path, source, size, rel) {
    var e = extOf(file);
    return { file: file, ext: e, kind: e === 'zip' ? 'zip' : SYS[e], name: display(file), source: source, size: size || 0,
             id: source === 'usb' ? 'usb:' + path : (rel || path), fsPath: path, rel: rel || null };
  }

  function imgEntry(file, path, source, size, rel) {
    return { file: file, ext: extOf(file), kind: 'img', name: display(file), source: source, size: size || 0,
             id: source === 'usb' ? 'usb:' + path : (rel || path), fsPath: path, rel: rel || null };
  }

  /* ---------- Filesystem Tizen ---------- */
  function fsResolve(path, cb) {
    try { tizen.filesystem.resolve(path, function (f) { cb(f); }, function () { cb(null); }, 'r'); }
    catch (e) { cb(null); }
  }
  function listFiles(dir, cb) {
    try { dir.listFiles(function (fs) { cb(fs || []); }, function () { cb(null); }); }
    catch (e) { cb(null); }
  }
  function walk(dir, depth, ctx, done, dirPath) {                 // dirPath: caminho montado por nós (não depende de fullPath)
    if (ctx.dirs++ > MAX_DIRS) { done(); return; }
    listFiles(dir, function (files) {
      if (!files) { done(); return; }
      var subs = [], i, f;
      for (i = 0; i < files.length; i++) {
        f = files[i];
        if (!f || !f.name || f.name.charAt(0) === '.') continue;
        if (f.isDirectory) { if (depth < MAX_DEPTH) subs.push(f); }
        else if (ctx.wanted(f.name, f.fileSize) && (f.fileSize === undefined || f.fileSize > 0)) ctx.add(f, dirPath + '/' + f.name);
      }
      var k = 0;
      (function next() { if (k >= subs.length) { done(); return; } var s = subs[k++]; walk(s, depth + 1, ctx, next, dirPath + '/' + s.name); })();
    });
  }

  function scanPackage(out, done, sub, wantedFn, mk) {
    if (!hasFS()) { done(); return; }
    fsResolve('wgt-package/' + sub, function (dir) {
      if (!dir) { done(); return; }
      walk(dir, 0, { dirs: 0, wanted: wantedFn, add: function (f, path) {              // path = <sub>/subpasta/arquivo
        out.push(mk(f.name, 'wgt-package/' + path, 'pkg', f.fileSize, path));
      } }, done, sub);
    });
  }

  function scanUsb(out, done, wantedFn, mk) {
    if (!hasFS() || !tizen.filesystem.listStorages) { done(); return; }
    try {
      tizen.filesystem.listStorages(function (list) {
        var st = [], i;
        for (i = 0; i < list.length; i++) { if (/^removable_/.test(list[i].label) && (!list[i].state || list[i].state === 'MOUNTED')) st.push(list[i].label); }
        var k = 0;
        (function next() {
          if (k >= st.length) { done(); return; }
          var label = st[k++];
          fsResolve(label, function (dir) {
            if (!dir) { next(); return; }
            walk(dir, 0, { dirs: 0, wanted: wantedFn, add: function (f, path) { out.push(mk(f.name, path, 'usb', f.fileSize)); } }, next, label);
          });
        })();
      }, function () { done(); });
    } catch (e) { done(); }
  }

  /* ---------- manifesto e índice de diretório (fora da TV / compatibilidade) ---------- */
  function getText(url, cb) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.onload = function () { cb((x.status === 0 || x.status < 400) ? x.responseText : null); };
    x.onerror = function () { cb(null); };
    try { x.send(); } catch (e) { cb(null); }
  }
  function scanManifest(out, done) {
    getText('roms/roms.json', function (t) {
      if (!t) { done(); return; }
      try {
        var arr = JSON.parse(t);
        for (var i = 0; i < arr.length; i++) {
          var it = arr[i], url = (typeof it === 'string') ? it : it.url;
          if (!url || !wanted(url)) continue;
          var abs = /^https?:/i.test(url);
          var e = entry(baseOf(url), url, abs ? 'url' : 'pkg', 0, abs ? null : url.replace(/^\.\//, ''));
          e.fsPath = abs ? url : 'wgt-package/' + e.rel;
          if (it && it.name) e.name = it.name.length > MAXNAME ? it.name.slice(0, MAXNAME - 1) + '\u2026' : it.name;
          e.manifest = true;
          if (!abs && hasFS()) e.renameOnly = true;       // na TV a varredura manda; o manifesto só renomeia
          out.push(e);
        }
      } catch (e) {}
      done();
    });
  }
  function scanIndex(out, done) {
    getText('roms/', function (t) {
      if (!t) { done(); return; }
      var re = /href="([^"?#]+)"/g, m;
      while ((m = re.exec(t)) !== null) {
        var name; try { name = decodeURIComponent(m[1]); } catch (e) { name = m[1]; }
        name = baseOf(name.replace(/\/$/, ''));
        if (name && name.charAt(0) !== '.' && wanted(name)) out.push(entry(name, 'wgt-package/roms/' + name, 'pkg', 0, 'roms/' + name));
      }
      done();
    });
  }

  function finish(raw, cb) {
    var map = {}, list = [], i, e;
    for (i = 0; i < raw.length; i++) { e = raw[i]; if (!e.manifest) { if (!map[e.id]) { map[e.id] = e; list.push(e); } } }
    for (i = 0; i < raw.length; i++) {
      e = raw[i]; if (!e.manifest) continue;
      if (map[e.id]) { map[e.id].name = e.name; continue; }                         // renomeia a entrada já encontrada
      if (!e.renameOnly) { map[e.id] = e; list.push(e); }                           // fora da TV o manifesto também adiciona
    }
    list.sort(function (a, b) { var x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : (a.id < b.id ? -1 : 1); });
    cb(list);
  }

  function scan(cb) {
    var out = [];
    scanPackage(out, function () {
      scanUsb(out, function () {
        scanManifest(out, function () {
          if (out.length || hasFS()) { finish(out, cb); return; }
          scanIndex(out, function () { finish(out, cb); });
        });
      }, wanted, entry);
    }, 'roms', wanted, entry);
  }

  /* imagens para o fundo: pasta "fundos/" do app e pendrives USB */
  function scanImages(cb) {
    var out = [];
    scanPackage(out, function () {
      scanUsb(out, function () {
        out.sort(function (a, b) { var x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
        cb(out);
      }, wantedImg, imgEntry);
    }, 'fundos', wantedImg, imgEntry);
  }

  /* ---------- leitura ---------- */
  function xhrBytes(url, cb) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true); x.responseType = 'arraybuffer';
    x.onload = function () { if (x.status && x.status >= 400) cb('HTTP ' + x.status); else cb(null, new Uint8Array(x.response)); };
    x.onerror = function () { cb('falha de leitura'); };
    try { x.send(); } catch (e) { cb(String(e.message || e)); }
  }
  function fsRead(path, size, cb) {
    fsResolve(path, function (f) {
      if (!f) { cb('arquivo não encontrado: ' + path); return; }
      try {
        f.openStream('r', function (st) {
          try {
            var total = f.fileSize || size, out = new Uint8Array(total), pos = 0, CH = 393216;
            while (pos < total) {
              var n = Math.min(CH, total - pos), bin = atob(st.readBase64(n));
              if (!bin.length) break;
              for (var i = 0; i < bin.length; i++) out[pos + i] = bin.charCodeAt(i);
              pos += bin.length;
            }
            st.close();
            cb(null, pos === total ? out : out.subarray(0, pos));
          } catch (e) { try { st.close(); } catch (_) {} cb('erro lendo: ' + (e.message || e)); }
        }, function (e) { cb('erro abrindo: ' + ((e && e.message) || e)); }, 'UTF-8');
      } catch (e) { cb('erro abrindo: ' + (e.message || e)); }
    });
  }
  function read(e, cb) {
    if (e.source === 'usb') { fsRead(e.fsPath, e.size, cb); return; }
    var url = e.source === 'url' ? e.fsPath : encPath(e.rel);
    xhrBytes(url, function (err, bytes) {
      if (err && hasFS() && e.source === 'pkg') { fsRead(e.fsPath, e.size, cb); return; }
      cb(err, bytes);
    });
  }

  /* ---------- ZIP (stored e deflate) ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function zname(b, o, n, utf8) {
    var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(b[o + i]);
    if (utf8) { try { return decodeURIComponent(escape(s)); } catch (e) {} }
    return s;
  }
  function zipList(b) {
    var i = b.length - 22, lim = Math.max(0, b.length - 22 - 65535), eocd = -1;
    for (; i >= lim; i--) { if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { eocd = i; break; } }
    if (eocd < 0) throw new Error('arquivo .zip inválido');
    var count = u16(b, eocd + 10), p = u32(b, eocd + 16), out = [];
    for (var k = 0; k < count; k++) {
      if (u32(b, p) !== 0x02014b50) throw new Error('.zip corrompido');
      var flags = u16(b, p + 8), nlen = u16(b, p + 28), elen = u16(b, p + 30), clen = u16(b, p + 32);
      out.push({ flags: flags, method: u16(b, p + 10), csize: u32(b, p + 20), usize: u32(b, p + 24), lho: u32(b, p + 42), name: zname(b, p + 46, nlen, !!(flags & 0x800)) });
      p += 46 + nlen + elen + clen;
    }
    return out;
  }
  function zipData(b, en) {
    if (en.flags & 1) throw new Error('.zip com senha não é suportado');
    if (en.csize === 0xFFFFFFFF || en.usize === 0xFFFFFFFF) throw new Error('.zip64 não é suportado');
    var o = en.lho;
    if (u32(b, o) !== 0x04034b50) throw new Error('.zip corrompido');
    var start = o + 30 + u16(b, o + 26) + u16(b, o + 28), raw = b.subarray(start, start + en.csize);
    if (en.method === 0) return raw;
    if (en.method === 8) {
      if (typeof pako === 'undefined') throw new Error('descompactador não carregado');
      var r = pako.inflateRaw(raw);
      if (!r || r.length !== en.usize) throw new Error('falha ao descompactar');
      return r;
    }
    throw new Error('compressão .zip não suportada (' + en.method + ')');
  }
  function zipExtractRom(b) {
    var list = zipList(b), best = null, i;
    for (i = 0; i < list.length; i++) {
      var n = baseOf(list[i].name);
      if (n.charAt(0) === '.' || list[i].name.slice(-1) === '/') continue;
      if (SYS[extOf(n)]) { best = list[i]; break; }
    }
    if (!best) throw new Error('nenhuma ROM (.sfc .smc .sms .gg) dentro do .zip');
    return { file: baseOf(best.name), data: zipData(b, best) };
  }

  /* devolve {bytes, file, ext, system} pronto para o core */
  function prepare(e, cb) {
    read(e, function (err, bytes) {
      if (err) { cb('Não consegui ler "' + e.file + '": ' + err); return; }
      try {
        var file = e.file;
        if (e.kind === 'zip') { var z = zipExtractRom(bytes); bytes = z.data; file = z.file; }
        var ext = extOf(file);
        cb(null, { bytes: bytes, file: file, ext: ext, system: SYS[ext] });
      } catch (ex) { cb(ex.message || String(ex)); }
    });
  }

  /* avisa quando um pendrive é conectado/removido */
  function onStorageChange(fn) {
    try { if (hasFS() && tizen.filesystem.addStorageStateChangeListener) tizen.filesystem.addStorageStateChangeListener(function () { fn(); }, function () {}); } catch (e) {}
  }

  return { scan: scan, scanImages: scanImages, prepare: prepare, read: read, IMG_MAX: IMG_MAX, systemOf: function (x) { return SYS[x]; }, extOf: extOf, display: display,
           zipList: zipList, zipExtractRom: zipExtractRom, onStorageChange: onStorageChange, MAXNAME: MAXNAME };
})();
