/* Player de SNES / Master System para Tizen 5.5 (Chromium 69).
   Cores WASM próprios (snes9x2005, smsplus-gx) + frontend leve: canvas 2D, áudio, entrada, menu in-game e save states. */
var SnesPlayer = (function () {
  var C = window.SNES_CONFIG || {};                // objeto vivo: mudanças no menu valem na hora
  var VP_LIST = [320, 400, 480, 640, 0], SCALE_LIST = [1, 0.9, 0.8, 0.75, 0.6, 0.5];
  var FILTER_LIST = ['linear', 'nearest'], SKIP_LIST = ['auto', 1, 2, 3, 4], AUDIO_LIST = ['normal', 'low'];
  var SLOTS = 4;

  var M = null, canvas = null, running = false, rafId = 0, actx = null, proc = null;
  var onExit = null, host = {}, entry = null, romId = '', romTitle = '', sys = 'snes', aspect = 4 / 3;
  var keys = {}, padMask = 0, padRep = {}, sramSnap = null, sramT = 0;
  var chordLatch = false, guideLatch = false, supMask = 0, lastKey = 0, lastBtn = -1, padInfo = '', diagShown = '';
  var fps = 60, rate = 32040, frameTime = 1000 / 60, acc = 0, lastT = 0, lastW = 0, lastH = 0;
  var renderEvery = 1, runCount = 0, resumePending = false;
  var sR = 0, nR = 0, sN = 0, nN = 0, sD = 0, nD = 0, emuFrames = 0, shown = 0, statT = 0, eR = 0, eN = 0, eD = 0;
  var CAP = 16384, ringL = new Float32Array(CAP), ringR = new Float32Array(CAP), rHead = 0, rTail = 0, rCount = 0;
  var oPL = 0, oPR = 0, oCL = 0, oCR = 0, oPos = 0, oInit = false, primed = false;
  var PRIME = 1700, MAXBUF = 5000, TRIM = 2600;
  /* menu */
  var menuOpen = false, igm = null, stack = [], slot = 1, pend = { viewportWidth: 0, audio: 'normal' }, flashMsg = '', flashT = 0;

  var KEYMAP = {
    38: 4, 40: 5, 37: 6, 39: 7, 13: 8,
    403: 0, 404: 1, 405: 9, 406: 2, 412: 10, 417: 11,
    415: 3, 19: 3, 10252: 3, 413: 2, 49: 3, 50: 2, 51: 10, 52: 11,
    90: 0, 88: 8, 65: 1, 83: 9, 81: 10, 87: 11, 16: 2, 32: 3
  };
  var MENUKEYS = { 10009: 1, 27: 1, 457: 1, 10133: 1, 9: 1 };       // Back, Esc, Info, Menu, Tab

  function $(id) { return document.getElementById(id); }
  function log(t) { if (window.dbg) window.dbg(t); }
  function save() { if (window.snesSaveSettings) window.snesSaveSettings(); }

  /* ===================== entrada ===================== */
  function safe(fn) {                                              // nunca deixa o menu "travar" o jogo
    try { fn(); } catch (e) { log('Erro no menu: ' + (e && e.message)); forceClose(); }
  }
  function forceClose() { menuOpen = false; stack = []; if (igm) igm.style.display = 'none'; acc = 0; lastT = performance.now(); }

  function onDown(e) {
    var k = e.keyCode; lastKey = k;
    if (KEYMAP[k] !== undefined) keys[k] = true;                    // sempre rastreia as teclas (inclusive com o menu aberto)
    if (actx && actx.state === 'suspended') actx.resume();
    if (menuOpen) { e.preventDefault(); e.stopPropagation(); safe(function () { menuKey(k === 27 ? 10009 : k); }); return; }
    if (MENUKEYS[k]) { e.preventDefault(); safe(openMenu); return; }
    if (KEYMAP[k] !== undefined) e.preventDefault();
  }
  function onUp(e) { var k = e.keyCode; if (KEYMAP[k] !== undefined) { e.preventDefault(); keys[k] = false; } }

  function firstPad() {
    var gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < gps.length; i++) { if (gps[i] && gps[i].connected !== false) return gps[i]; }
    return null;
  }
  /* lê o gamepad e normaliza: padrão "standard" ou layout cru (Select/Start em 6/7, D-pad em eixos 6/7) */
  function padRead() {
    var g = firstPad(); if (!g) { padInfo = ''; return null; }
    var b = g.buttons || [], ax = g.axes || [], std = (g.mapping === 'standard');
    function B(n) { return !!(b[n] && (b[n].pressed || b[n].value > 0.5)); }
    var up = B(12), dn = B(13), lf = B(14), rt = B(15);
    if (ax[1] < -0.5) up = true; if (ax[1] > 0.5) dn = true; if (ax[0] < -0.5) lf = true; if (ax[0] > 0.5) rt = true;
    if (!std && ax.length > 7) { if (ax[7] < -0.5) up = true; if (ax[7] > 0.5) dn = true; if (ax[6] < -0.5) lf = true; if (ax[6] > 0.5) rt = true; }
    var sel = B(8) || (!std && B(6)), sta = B(9) || (!std && B(7));
    var m = 0;
    if (B(0)) m |= 1; if (B(1)) m |= 1 << 8; if (B(2)) m |= 1 << 1; if (B(3)) m |= 1 << 9; if (B(4)) m |= 1 << 10; if (B(5)) m |= 1 << 11;
    if (sel) m |= 1 << 2; if (sta) m |= 1 << 3; if (up) m |= 1 << 4; if (dn) m |= 1 << 5; if (lf) m |= 1 << 6; if (rt) m |= 1 << 7;
    for (var i = 0; i < b.length; i++) { if (B(i)) { lastBtn = i; break; } }
    padInfo = (g.mapping || 'cru') + ' ' + b.length + 'b/' + ax.length + 'e';
    return { m: m, ok: B(0), back: B(1), guide: B(16) || (B(10) && B(11)) };
  }
  function keyMask() { var m = 0, k; for (k in keys) { if (keys[k]) m |= (1 << KEYMAP[k]); } return m; }

  /* Start+Select (juntos) abrem e fecham o menu; o jogo não recebe esse comando */
  function chordStep(raw) {
    var ss = raw & 12;
    if (chordLatch) { if (ss === 0) chordLatch = false; return false; }
    if (ss === 12) { chordLatch = true; return true; }
    return false;
  }

  function pollInput() {
    var p = padRead(), raw = keyMask() | (p ? p.m : 0);
    if (chordStep(raw)) { safe(openMenu); return; }
    if (p && p.guide) { if (!guideLatch) { guideLatch = true; safe(openMenu); return; } } else guideLatch = false;
    var m = raw;
    if (chordLatch) m &= ~12;                                      // solta só um dos dois: não vaza Start/Select
    supMask &= raw; m &= ~supMask;                                 // botões ainda segurados ao fechar o menu
    if (m !== padMask) { padMask = m; M._s_input(0, m); }
  }

  var NAVKEYS = [[38, 4], [40, 5], [37, 6], [39, 7]];
  function menuPoll(now) {                                         // gamepad e atalhos com o menu aberto
    var p = padRead(), raw = keyMask() | (p ? p.m : 0);
    if (chordStep(raw)) { closeMenu(); return; }
    if (p) {
      if (p.guide) { if (!guideLatch) { guideLatch = true; closeMenu(); return; } } else guideLatch = false;
      var st = {}, i;
      for (i = 0; i < NAVKEYS.length; i++) st[NAVKEYS[i][0]] = !!((p.m >> NAVKEYS[i][1]) & 1);
      st[13] = p.ok; st[10009] = p.back;
      for (var k in st) {
        if (st[k]) {
          if (!padRep[k]) { padRep[k] = now + 380; menuKey(+k); if (!menuOpen) return; }
          else if (now > padRep[k] && k !== '13' && k !== '10009') { padRep[k] = now + 110; menuKey(+k); }
        } else padRep[k] = 0;
      }
    }
    var d = diagText();
    if (d !== diagShown) renderMenu();
  }
  function diagText() { return 'tecla ' + (lastKey || '-') + '   controle: ' + (padInfo || 'nenhum') + (lastBtn >= 0 && padInfo ? ' (botão ' + lastBtn + ')' : ''); }

  /* ===================== áudio ===================== */
  function resetAudio() { rHead = rTail = rCount = 0; oInit = false; primed = false; }
  function pushAudio() {
    var n = M._s_acount(); if (!n) return;
    var a = new Int16Array(M.HEAPU8.buffer, M._s_audio(), n * 2);
    if (rCount + n > MAXBUF) { var drop = rCount + n - TRIM; rTail = (rTail + drop) % CAP; rCount -= drop; }
    for (var i = 0; i < n; i++) { ringL[rHead] = a[i * 2] / 32768; ringR[rHead] = a[i * 2 + 1] / 32768; rHead = (rHead + 1) % CAP; }
    rCount += n; M._s_areset();
  }
  function popIn() { oPL = oCL; oPR = oCR; oCL = ringL[rTail]; oCR = ringR[rTail]; rTail = (rTail + 1) % CAP; rCount--; }
  function onAudio(e) {
    var L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1), n = L.length;
    var step = rate / actx.sampleRate;
    if (!primed) {
      if (rCount < PRIME) { for (var z = 0; z < n; z++) { L[z] = 0; R[z] = 0; } return; }
      primed = true;
    }
    for (var i = 0; i < n; i++) {
      if (!oInit) { if (rCount < 2) { L[i] = 0; R[i] = 0; primed = false; continue; } popIn(); popIn(); oInit = true; oPos = 0; }
      while (oPos >= 1) { if (rCount < 1) { oPos = 1; break; } popIn(); oPos -= 1; }
      if (oPos >= 1) { L[i] = 0; R[i] = 0; primed = false; continue; }
      L[i] = oPL + (oCL - oPL) * oPos; R[i] = oPR + (oCR - oPR) * oPos;
      oPos += step;
    }
  }
  function startAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      proc = actx.createScriptProcessor(2048, 0, 2);
      proc.onaudioprocess = onAudio;
      proc.connect(actx.destination);
      if (actx.state === 'suspended') actx.resume();
    } catch (err) { log('Áudio indisponível: ' + err.message); actx = null; }
  }

  /* ===================== saves ===================== */
  function sramRead() { var sz = M._s_sram_size(), ptr = M._s_sram_ptr(); return (sz && ptr) ? M.HEAPU8.subarray(ptr, ptr + sz) : null; }
  function sramLoad() {
    try {
      var cur = sramRead(); if (!cur) return;
      var s = localStorage.getItem('sram:' + romId); if (!s) return;
      var bin = atob(s), len = Math.min(bin.length, cur.length);
      for (var i = 0; i < len; i++) cur[i] = bin.charCodeAt(i);
      log('Save da memória do cartucho carregado (' + len + ' bytes)');
    } catch (e) {}
  }
  function sramSnapshot() { var cur = sramRead(); sramSnap = cur ? new Uint8Array(cur) : null; }
  function sramSave() {                                            // só grava se mudou desde o último snapshot
    try {
      var cur = sramRead(); if (!cur || !sramSnap) return;
      var changed = false, i, sz = cur.length;
      for (i = 0; i < sz; i++) { if (cur[i] !== sramSnap[i]) { changed = true; break; } }
      if (!changed) return;
      sramSnap = new Uint8Array(cur);
      var s = '', CH = 8192;
      for (var j = 0; j < sz; j += CH) s += String.fromCharCode.apply(null, sramSnap.subarray(j, Math.min(sz, j + CH)));
      localStorage.setItem('sram:' + romId, btoa(s));
    } catch (e) {}
  }

  function metaGet() { try { return JSON.parse(localStorage.getItem('stmeta:' + romId)) || {}; } catch (e) { return {}; } }
  function metaSet(sl, t) { var m = metaGet(); m[sl] = t; try { localStorage.setItem('stmeta:' + romId, JSON.stringify(m)); } catch (e) {} }
  function stKey(sl) { return 'st:' + romId + ':' + sl; }
  function fmtDate(t) {
    var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function saveState(sl, cb) {
    try {
      var sz = M._s_state_size(); if (!sz) { cb(false); return; }
      var b = M._s_state_buf(sz); if (!b || !M._s_state_save(sz)) { cb(false); return; }
      var data = new Uint8Array(M.HEAPU8.buffer.slice(b, b + sz)), t = Date.now();
      Store.put(stKey(sl), { t: t, sys: sys, data: data }, function (ok) { if (ok && sl !== 'auto') metaSet(sl, t); cb(!!ok); });
    } catch (e) { log('Erro ao salvar estado: ' + e.message); cb(false); }
  }
  function loadState(sl, cb) {
    Store.get(stKey(sl), function (rec) {
      try {
        if (!rec || !rec.data || rec.sys !== sys || !M) { cb(false); return; }
        var sz = rec.data.length, b = M._s_state_buf(sz); if (!b) { cb(false); return; }
        M.HEAPU8.set(rec.data, b);
        var ok = M._s_state_load(sz);
        resetAudio(); cb(!!ok);
      } catch (e) { log('Erro ao carregar estado: ' + e.message); cb(false); }
    });
  }

  /* ===================== vídeo (canvas 2D) ===================== */
  var cctx = null, img = null, imgBuf = null;
  function applyFilter() {                                         // a ampliação é feita pelo compositor: depende do CSS
    if (canvas) canvas.style.imageRendering = (C.filter === 'nearest') ? 'pixelated' : 'auto';
  }
  function initCanvas() {
    canvas = $('screen');
    canvas.style.cssText = 'display:none;position:fixed;left:0;right:0;top:0;bottom:0;margin:auto;background:#000';
    cctx = canvas.getContext('2d', { alpha: false });
    img = null; lastW = lastH = 0;
    applyFilter();
    return !!cctx;
  }
  function layout() {
    if (!canvas) return;
    var W = window.innerWidth, H = window.innerHeight, w = W, h = Math.round(W / aspect);
    if (h > H) { h = H; w = Math.round(H * aspect); }
    canvas.style.width = Math.round(w * C.scale) + 'px'; canvas.style.height = Math.round(h * C.scale) + 'px';
  }
  function draw() {
    var w = M._s_vw(), h = M._s_vh();
    if (w !== lastW || h !== lastH) { canvas.width = w; canvas.height = h; lastW = w; lastH = h; img = null; }
    M._s_convert();
    var buf = M.HEAPU8.buffer;
    if (!img || imgBuf !== buf) { imgBuf = buf; img = new ImageData(new Uint8ClampedArray(buf, M._s_video(), w * h * 4), w, h); }
    cctx.putImageData(img, 0, 0);
  }

  /* ===================== frameskip adaptativo ===================== */
  function adapt() {
    eR = nR ? sR / nR : eR; eN = nN ? sN / nN : (eR * 0.7); eD = nD ? sD / nD : eD;
    if (C.frameskip !== 'auto') { renderEvery = Math.max(1, Math.min(4, C.frameskip | 0)); return; }
    var budget = frameTime * 0.92, best = C.maxSkip || 4, k;
    for (k = 1; k <= (C.maxSkip || 4); k++) { if ((eR + (k - 1) * eN + eD) / k <= budget) { best = k; break; } }
    if (best < renderEvery && (eR + (best - 1) * eN + eD) / best > frameTime * 0.8) best = renderEvery;
    renderEvery = best;
  }
  function statsLine(secs) {
    return 'jogo ' + Math.round(emuFrames / secs / fps * 100) + '%  tela ' + Math.round(shown / secs) + 'fps  emu ' + eR.toFixed(1) + '/' + eN.toFixed(1) +
      'ms  desenho ' + eD.toFixed(1) + 'ms  skip 1/' + renderEvery + '  vp ' + Math.round(window.innerWidth) + 'x' + Math.round(window.innerHeight) +
      ((actx && actx.state === 'suspended') ? '  SOM: aperte uma tecla' : '');
  }

  function frame(t) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    try {
      if (menuOpen) {                                              // pausado: só o menu responde
        safe(function () { menuPoll(t); });
        lastT = t; acc = 0;
        if (flashMsg && t > flashT) { flashMsg = ''; if (menuOpen) renderMenu(); }
        return;
      }
      var dt = t - lastT; lastT = t; if (dt > 100) dt = 100; if (dt < 0) dt = 0;
      acc += dt;
      var n = Math.floor((acc + 0.5) / frameTime);
      if (n >= 1) {
        if (n > 3) { n = 3; acc = 0; } else { acc -= n * frameTime; }
        pollInput();
        if (menuOpen) return;
        for (var i = 0; i < n; i++) {
          var render = (i === n - 1) && ((runCount % renderEvery) === 0);
          var t0 = performance.now();
          M._s_run(render ? 1 : 0); runCount++; emuFrames++;
          pushAudio();
          var t1 = performance.now();
          if (render) { sR += t1 - t0; nR++; } else { sN += t1 - t0; nN++; }
          if (render && M._s_have_frame()) { draw(); sD += performance.now() - t1; nD++; shown++; }
        }
        if (resumePending && runCount >= 3) {                      // retoma o estado salvo antes de recarregar
          resumePending = false;
          loadState('auto', function (ok) { log(ok ? 'Jogo retomado.' : 'Não foi possível retomar o estado.'); });
        }
      }
      if (t - statT >= 1000) {
        var secs = (t - statT) / 1000; adapt();
        var st = $('stats'); if (st) st.textContent = C.stats ? statsLine(secs) : '';
        sR = nR = sN = nN = sD = nD = 0; emuFrames = 0; shown = 0; statT = t;
      }
      if (t - sramT > 5000) { sramT = t; sramSave(); }
    } catch (e) { log('ERRO no loop: ' + e.message); stop(); }
  }

  /* ===================== menu in-game ===================== */
  function cycle(list, cur, dir) {
    var i = -1, k;
    for (k = 0; k < list.length; k++) { if (list[k] === cur || Math.abs(list[k] - cur) < 1e-9) { i = k; break; } }
    if (i < 0) i = 0;
    return list[(i + dir + list.length) % list.length];
  }
  function flash(msg) { flashMsg = msg; flashT = performance.now() + 2500; renderMenu(); }
  function slotText(n) { var m = metaGet(); return 'Slot ' + n + (m[n] ? '  ·  ' + fmtDate(m[n]) : '  ·  vazio'); }
  function pending() { return pend.viewportWidth !== C.viewportWidth || pend.audio !== C.audio; }

  function buildMain() {
    return { title: romTitle, build: function () {
      return [
        { t: 'Continuar', ok: closeMenu },
        { t: 'Slot do estado', v: function () { return '\u25C0 ' + slotText(slot) + ' \u25B6'; }, l: function () { slot = slot > 1 ? slot - 1 : SLOTS; }, r: function () { slot = slot < SLOTS ? slot + 1 : 1; } },
        { t: 'Salvar estado', ok: function () { saveState(slot, function (ok) { flash(ok ? 'Estado salvo no slot ' + slot : 'Falha ao salvar o estado'); }); } },
        { t: 'Carregar estado', ok: function () { loadState(slot, function (ok) { if (ok) closeMenu(); else flash('Slot ' + slot + ' vazio ou incompatível'); }); } },
        { t: 'Imagem e desempenho  \u25B8', ok: function () { stack.push(buildVideo()); } },
        { t: 'Abrir outro jogo  \u25B8', ok: function () { stack.push(buildGames()); } },
        { t: 'Sair para a tela inicial', ok: function () { stop(true); } }
      ];
    } };
  }
  function buildVideo() {
    return { title: 'Imagem e desempenho', build: function () {
      var items = [
        { t: 'Resolução da tela', v: function () { return '\u25C0 ' + (pend.viewportWidth ? pend.viewportWidth + ' px' : 'padrão da TV') + (pend.viewportWidth !== C.viewportWidth ? ' *' : '') + ' \u25B6'; },
          l: function () { pend.viewportWidth = cycle(VP_LIST, pend.viewportWidth, -1); }, r: function () { pend.viewportWidth = cycle(VP_LIST, pend.viewportWidth, 1); } },
        { t: 'Escala da imagem', v: function () { return '\u25C0 ' + Math.round(C.scale * 100) + '% \u25B6'; },
          l: function () { C.scale = cycle(SCALE_LIST, C.scale, -1); layout(); save(); }, r: function () { C.scale = cycle(SCALE_LIST, C.scale, 1); layout(); save(); } },
        { t: 'Filtro', v: function () { return '\u25C0 ' + (C.filter === 'nearest' ? 'pixel (nítido)' : 'suave') + ' \u25B6'; },
          l: function () { C.filter = cycle(FILTER_LIST, C.filter, -1); applyFilter(); save(); }, r: function () { C.filter = cycle(FILTER_LIST, C.filter, 1); applyFilter(); save(); } },
        { t: 'Frameskip', v: function () { return '\u25C0 ' + (C.frameskip === 'auto' ? 'automático (1/' + renderEvery + ')' : '1/' + C.frameskip) + ' \u25B6'; },
          l: function () { C.frameskip = cycle(SKIP_LIST, C.frameskip, -1); adapt(); save(); }, r: function () { C.frameskip = cycle(SKIP_LIST, C.frameskip, 1); adapt(); save(); } }
      ];
      if (sys === 'snes') items.push({ t: 'Qualidade do áudio', v: function () { return '\u25C0 ' + (pend.audio === 'low' ? 'leve (16 kHz)' : 'normal (32 kHz)') + (pend.audio !== C.audio ? ' *' : '') + ' \u25B6'; },
          l: function () { pend.audio = cycle(AUDIO_LIST, pend.audio, -1); }, r: function () { pend.audio = cycle(AUDIO_LIST, pend.audio, 1); } });
      items.push({ t: 'Linha de diagnóstico', v: function () { return C.stats ? 'ligada' : 'desligada'; }, ok: function () { C.stats = !C.stats; var st = $('stats'); if (st && !C.stats) st.textContent = ''; save(); } });
      if (pending()) items.push({ t: 'Aplicar (reinicia o jogo e volta de onde parou)', ok: applyReload });
      items.push({ t: '\u25C0 Voltar', ok: function () { stack.pop(); } });
      return items;
    }, hint: '* muda ao aplicar' };
  }
  function buildGames() {
    var scr = { title: 'Abrir outro jogo', list: null, build: function () {
      if (!scr.list) return [{ t: 'Procurando jogos...' }, { t: '\u25C0 Voltar', ok: function () { stack.pop(); } }];
      var items = [{ t: '\u25C0 Voltar', ok: function () { stack.pop(); } }];
      scr.list.forEach(function (e) {
        items.push({ t: (e.id === romId ? '\u25B6 ' : '') + e.name, v: e.kind === 'zip' ? 'ZIP' : e.kind === 'sms' ? 'SMS' : 'SNES', ok: function () { launch(e); } });
      });
      if (scr.list.length === 0) items.push({ t: 'Nenhuma ROM encontrada' });
      return items;
    } };
    if (host.scan) host.scan(function (l) { scr.list = l; renderMenu(); });
    else scr.list = [];
    return scr;
  }

  function applyReload() {
    C.viewportWidth = pend.viewportWidth; C.audio = pend.audio; save();
    saveState('auto', function (ok) {
      try { if (ok) localStorage.setItem('snes_resume', romId); } catch (e) {}
      teardown(); if (host.reload) host.reload(); else location.reload();
    });
  }
  function launch(e) { teardown(); if (host.launch) host.launch(e); }

  function ensureMenuDom() {
    if (igm) return;
    igm = document.createElement('div'); igm.id = 'igm';
    igm.innerHTML = '<div class="box"><h2></h2><div class="list"></div><div class="msg"></div><div class="hint"></div></div>';
    document.body.appendChild(igm);
  }
  function openMenu() {
    ensureMenuDom();
    menuOpen = true; padMask = 0; padRep = {}; if (M) M._s_input(0, 0);
    pend.viewportWidth = C.viewportWidth; pend.audio = C.audio;
    stack = [buildMain()]; flashMsg = '';
    igm.style.display = 'block'; renderMenu();
  }
  function closeMenu() {
    menuOpen = false; stack = []; if (igm) igm.style.display = 'none';
    acc = 0; lastT = performance.now(); padRep = {};
    var p = padRead(); supMask = keyMask() | (p ? p.m : 0);        // o que ainda está apertado não vai para o jogo
    padMask = 0; if (M) M._s_input(0, 0);
  }
  function renderMenu() {
    if (!menuOpen || !stack.length) return;
    var scr = stack[stack.length - 1], items = scr.build();
    if (scr.sel === undefined || scr.sel >= items.length) scr.sel = 0;
    var box = igm.firstChild, h2 = box.childNodes[0], list = box.childNodes[1], msg = box.childNodes[2], hint = box.childNodes[3];
    h2.textContent = scr.title;
    while (list.firstChild) list.removeChild(list.firstChild);
    var VIS = 8, start = Math.max(0, Math.min(scr.sel - 3, items.length - VIS)), end = Math.min(items.length, start + VIS);
    for (var i = start; i < end; i++) {
      var it = items[i], row = document.createElement('div'), a = document.createElement('span'), b = document.createElement('span');
      row.className = 'it' + (i === scr.sel ? ' sel' : '');
      a.className = 't'; a.textContent = (typeof it.t === 'function') ? it.t() : it.t;
      b.className = 'v'; b.textContent = it.v ? ((typeof it.v === 'function') ? it.v() : it.v) : '';
      row.appendChild(a); row.appendChild(b); list.appendChild(row);
    }
    scr.items = items;
    msg.textContent = flashMsg;
    diagShown = diagText();
    hint.textContent = (items.length > VIS ? (scr.sel + 1) + '/' + items.length + '   ' : '') + '\u25B2\u25BC escolher   \u25C0\u25B6 alterar   OK confirmar   RETURN ou Start+Select: voltar' + (scr.hint ? '   ' + scr.hint : '') + '\n' + diagShown;
  }
  function menuKey(k) {
    var scr = stack[stack.length - 1]; if (!scr) return;
    var items = scr.items || scr.build(), it;
    if (scr.sel === undefined) scr.sel = 0;
    if (k === 38) scr.sel = (scr.sel - 1 + items.length) % items.length;
    else if (k === 40) scr.sel = (scr.sel + 1) % items.length;
    else if (k === 37 || k === 39) { it = items[scr.sel]; var fn = k === 37 ? it.l : it.r; if (fn) fn(); }
    else if (k === 13) { it = items[scr.sel]; if (it.ok) it.ok(); else if (it.r) it.r(); }
    else if (k === 10009 || MENUKEYS[k]) { if (stack.length > 1) stack.pop(); else closeMenu(); }
    renderMenu();
  }

  /* ===================== ciclo de vida ===================== */
  function writeStr(ptr, s) { for (var i = 0; i < s.length; i++) M.HEAPU8[ptr + i] = s.charCodeAt(i) & 127; M.HEAPU8[ptr + s.length] = 0; }

  function begin(p) {
    sys = p.system;
    var pb = M._s_pathbuf(); writeStr(pb, 'game.' + p.ext);
    var ptr = M._s_alloc(p.bytes.length); M.HEAPU8.set(p.bytes, ptr);
    M._s_init();
    if (!M._s_load(p.bytes.length)) { log('O core recusou a ROM (formato inválido?).'); stop(); return; }
    fps = M._s_fps() || 60; rate = M._s_rate() || 32040; frameTime = 1000 / fps;
    aspect = (p.ext === 'gg') ? 10 / 9 : 4 / 3;
    sramLoad(); sramSnapshot();
    if (!initCanvas()) { log('Canvas 2D indisponível'); stop(); return; }
    var l = $('loading'); if (l) l.style.display = 'none';
    canvas.style.display = 'block'; layout();
    document.addEventListener('keydown', onDown, true); document.addEventListener('keyup', onUp, true);
    window.addEventListener('resize', layout);
    running = true; acc = 0; lastT = performance.now(); statT = lastT; sramT = lastT; runCount = 0; renderEvery = 1;
    sR = nR = sN = nN = sD = nD = 0; emuFrames = 0; shown = 0; eR = eN = eD = 0; resetAudio();
    try { if (localStorage.getItem('snes_resume') === romId) { localStorage.removeItem('snes_resume'); resumePending = true; } } catch (e) {}
    log('Rodando [' + sys + ']: ' + fps.toFixed(2) + ' fps, áudio ' + rate + ' Hz');
    if (window.dbgHide) window.dbgHide();
    rafId = requestAnimationFrame(frame);
  }

  function teardown() {                                            // encerra tudo sem chamar o callback de saída
    running = false; cancelAnimationFrame(rafId);
    try { if (M) sramSave(); } catch (e) {}
    document.removeEventListener('keydown', onDown, true); document.removeEventListener('keyup', onUp, true);
    window.removeEventListener('resize', layout);
    try { if (proc) { proc.onaudioprocess = null; proc.disconnect(); } if (actx) actx.close(); } catch (e) {}
    proc = null; actx = null; M = null; keys = {}; padMask = 0; chordLatch = guideLatch = false; supMask = 0; resetAudio();
    menuOpen = false; if (igm) igm.style.display = 'none';
    if (canvas) canvas.style.display = 'none';
    var l = $('loading'); if (l) l.style.display = 'none';
    var st = $('stats'); if (st) st.textContent = '';
  }
  function stop(userExit) {
    if (!running && !M && !onExit) return;
    teardown();
    if (!userExit && window.dbgShow) window.dbgShow();
    var cb = onExit; onExit = null; if (cb) cb(!!userExit);
  }

  function loadCore(system, ok, fail) {
    var name = system === 'sms' ? 'createSms' : (C.audio === 'low' ? 'createSnesLo' : 'createSnes');
    var file = system === 'sms' ? 'core/sms.js' : (C.audio === 'low' ? 'core/snes_lo.js' : 'core/snes.js');
    if (window[name]) { ok(window[name]); return; }
    var s = document.createElement('script'); s.src = file;
    s.onload = function () { if (window[name]) ok(window[name]); else fail('core inválido'); };
    s.onerror = function () { fail('não achei ' + file); };
    document.head.appendChild(s);
  }

  function start(e, exitCb, hostApi) {
    onExit = exitCb; host = hostApi || {}; entry = e; romId = e.id; romTitle = e.name; keys = {}; padMask = 0; chordLatch = guideLatch = false; supMask = 0;
    var l = $('loading'); if (l) { l.style.display = 'block'; l.textContent = 'Carregando ' + e.name + '...'; }
    startAudio();                                                  // dentro do gesto do usuário
    RomLib.prepare(e, function (err, p) {
      if (err) { log(err); stop(); return; }
      if (!p.system) { log('Formato não suportado: .' + p.ext); stop(); return; }
      loadCore(p.system, function (factory) {
        factory({}).then(function (mod) { M = mod; try { begin(p); } catch (ex) { log('ERRO: ' + ex.message); stop(); } },
                          function (ex) { log('ERRO ao criar core: ' + ex); stop(); });
      }, function (msg) { log('ERRO: ' + msg); stop(); });
    });
  }

  return { start: start, stop: stop };
})();
