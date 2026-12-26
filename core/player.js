/* Player de SNES / Master System para Tizen 5.5 (Chromium 69).
   Cores WASM próprios (snes9x2005, smsplus-gx) + frontend leve: canvas 2D, áudio, entrada, menu in-game e save states. */
var SnesPlayer = (function () {
  var C = window.SNES_CONFIG || {};                // objeto vivo: mudanças no menu valem na hora
  var VP_LIST = [320, 400, 480, 640, 0], SCALE_LIST = ['int', 1, 0.9, 0.8, 0.75, 0.6, 0.5, 0.4], PRIO_LIST = ['velocidade', 'quadros'];
  var FILTER_LIST = ['nearest', 'linear'], AUDIO_LIST = ['normal', 'low'], NESCORE_LIST = ['rapido', 'compativel'];
  var SLOTS = 4;

  var M = null, canvas = null, running = false, rafId = 0, timerId = 0, actx = null, proc = null, coreKey = '', stateSys = '';
  var onExit = null, host = {}, entry = null, romId = '', romTitle = '', sys = 'snes', aspect = 4 / 3;
  var keys = {}, padMask = 0, padRep = {}, sramSnap = null;
  var chordLatch = false, guideLatch = false, supMask = 0, lastKey = 0, diagShown = '';
  var fps = 60, rate = 32040, frameTime = 1000 / 60, nextDue = 0, lastW = 0, lastH = 0, resumePending = false, runCount = 0;
  var sE = 0, sD = 0, emuFrames = 0, shown = 0, statT = 0, totE = 0, totD = 0, totF = 0, totS = 0, sramT = 0;
  var bench = null;
  var AMASK = 16383, abufSize = 2048, underruns = 0, ratioS = 1, underT = 0;
  var CAP = 16384, ringL = new Float32Array(CAP), ringR = new Float32Array(CAP), rHead = 0, rTail = 0, rCount = 0;
  var oPL = 0, oPR = 0, oCL = 0, oCR = 0, oPos = 0, oInit = false, primed = false;
  var PRIME = 1700, MAXBUF = 5200, TRIM = 2800, TARGET = 2800;
  function ringParams() { PRIME = Math.round(abufSize * 0.85); TARGET = Math.max(2800, Math.round(abufSize * 1.25)); MAXBUF = Math.min(15800, Math.round(TARGET * 2)); TRIM = Math.round(TARGET * 1.05); }
  /* menu */
  var menuOpen = false, igm = null, stack = [], slot = 1, pend = { viewportWidth: 0, audio: 'normal', nesCore: 'rapido' }, flashMsg = '', flashT = 0;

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
  function forceClose() { menuOpen = false; stack = []; if (igm) igm.style.display = 'none'; nextDue = performance.now(); }

  function onDown(e) {
    var k = e.keyCode; lastKey = k;
    if (KEYMAP[k] !== undefined) keys[k] = true;                    // sempre rastreia as teclas (inclusive com o menu aberto)
    if (actx && actx.state === 'suspended') actx.resume();
    if (menuOpen) { e.preventDefault(); e.stopPropagation(); safe(function () { menuKey(k === 27 ? 10009 : k); }); return; }
    if (MENUKEYS[k]) { e.preventDefault(); safe(openMenu); return; }
    if (KEYMAP[k] !== undefined) e.preventDefault();
  }
  function onUp(e) { var k = e.keyCode; if (KEYMAP[k] !== undefined) { e.preventDefault(); keys[k] = false; } }

  function padRead() { return PadLib.read(); }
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
  function diagText() { var pi = PadLib.info(), lb = PadLib.last(); return 'tecla ' + (lastKey || '-') + '   controle: ' + (pi || 'nenhum') + (lb >= 0 && pi ? ' (botão ' + lb + ')' : ''); }

  /* ===================== áudio ===================== */
  function resetAudio() { rHead = rTail = rCount = 0; oInit = false; primed = false; ratioS = 1; }
  function pushAudio() {
    var n = M._s_acount(); if (!n) return;
    var a = new Int16Array(M.HEAPU8.buffer, M._s_audio(), n * 2);
    if (rCount + n > MAXBUF) { var drop = rCount + n - TRIM; rTail = (rTail + drop) & AMASK; rCount -= drop; }
    var h = rHead;
    for (var i = 0; i < n; i++) { ringL[h] = a[i * 2] * 0.000030517578125; ringR[h] = a[i * 2 + 1] * 0.000030517578125; h = (h + 1) & AMASK; }
    rHead = h; rCount += n; M._s_areset();
  }
  function popIn() { oPL = oCL; oPR = oCR; oCL = ringL[rTail]; oCR = ringR[rTail]; rTail = (rTail + 1) & AMASK; rCount--; }
  function onAudio(e) {
    var L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1), n = L.length;
    if (!primed) {
      if (rCount < PRIME) { for (var z = 0; z < n; z++) { L[z] = 0; R[z] = 0; } return; }
      primed = true;
    }
    // Controle dinâmico de taxa, suavizado: se o jogo roda mais devagar, o som acompanha em vez de falhar
    var target = 1 + 0.5 * ((rCount - TARGET) / TARGET);
    if (target < 0.4) target = 0.4; else if (target > 1.04) target = 1.04;
    ratioS += (target - ratioS) * 0.12;
    var step = rate * ratioS / actx.sampleRate;
    for (var i = 0; i < n; i++) {
      if (!oInit) { if (rCount < 2) { L[i] = 0; R[i] = 0; primed = false; underruns++; continue; } popIn(); popIn(); oInit = true; oPos = 0; }
      while (oPos >= 1) { if (rCount < 1) { oPos = 1; break; } popIn(); oPos -= 1; }
      if (oPos >= 1) { L[i] = 0; R[i] = 0; if (primed) underruns++; primed = false; continue; }
      L[i] = oPL + (oCL - oPL) * oPos; R[i] = oPR + (oCR - oPR) * oPos;
      oPos += step;
    }
  }
  function makeProc() {
    ringParams();
    proc = actx.createScriptProcessor(abufSize, 0, 2);
    proc.onaudioprocess = onAudio;
    proc.connect(actx.destination);
  }
  function startAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC(); makeProc();
      if (actx.state === 'suspended') actx.resume();
    } catch (err) { log('Áudio indisponível: ' + err.message); actx = null; }
  }
  function growAudioBuffer() {                                     // som picotando: aumenta o buffer (mais tolerante, um pouco mais de atraso)
    if (!actx || abufSize >= 8192) return;
    try { proc.onaudioprocess = null; proc.disconnect(); } catch (e) {}
    abufSize *= 2; underruns = 0; makeProc();
    log('Som instável: buffer de áudio aumentado para ' + abufSize);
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
      Store.put(stKey(sl), { t: t, sys: stateSys, data: data }, function (ok) { if (ok && sl !== 'auto') metaSet(sl, t); cb(!!ok); });
    } catch (e) { log('Erro ao salvar estado: ' + e.message); cb(false); }
  }
  function loadState(sl, cb) {
    Store.get(stKey(sl), function (rec) {
      try {
        if (!rec || !rec.data || rec.sys !== stateSys || !M) { cb(false); return; }
        var sz = rec.data.length, b = M._s_state_buf(sz); if (!b) { cb(false); return; }
        M.HEAPU8.set(rec.data, b);
        var ok = M._s_state_load(sz);
        resetAudio(); cb(!!ok);
      } catch (e) { log('Erro ao carregar estado: ' + e.message); cb(false); }
    });
  }

  /* ===================== vídeo (canvas 2D) ===================== */
  var cctx = null, img = null, imgBuf = null, canvasRect = { x: 0, y: 0, w: 0, h: 0 };
  function applyFilter() {                                         // a ampliação é feita pelo compositor: "pixel" é o caminho mais barato
    if (canvas) canvas.style.imageRendering = (C.filter === 'linear') ? 'auto' : 'pixelated';
  }
  function ensureBars() {
    var bg = $('bg'); if (!bg) return null;
    if (bg.childNodes.length < 4) {
      while (bg.firstChild) bg.removeChild(bg.firstChild);
      for (var i = 0; i < 4; i++) { var d = document.createElement('div'); d.style.cssText = 'position:absolute;display:none;background-repeat:no-repeat'; bg.appendChild(d); }
    }
    return bg.childNodes;
  }
  function initCanvas() {
    canvas = $('screen');
    canvas.style.cssText = 'display:none;position:fixed;left:0;right:0;top:0;bottom:0;margin:auto;background:#000;z-index:1';
    cctx = canvas.getContext('2d', { alpha: false });
    img = null; lastW = lastH = 0;
    ensureBars(); applyFilter();
    return !!cctx;
  }
  /* o fundo só existe FORA da área do jogo (4 faixas): nada é desenhado por baixo da imagem */
  function layoutBars(W, H) {
    var bars = ensureBars(); if (!bars) return;
    var r = canvasRect, o = 1, none = (!C.background || C.background === 'none');
    var q = [[0, 0, W, r.y + o], [0, r.y + r.h - o, W, H - (r.y + r.h) + o], [0, r.y, r.x + o, r.h], [r.x + r.w - o, r.y, W - (r.x + r.w) + o, r.h]];
    for (var i = 0; i < 4; i++) {
      var b = bars[i].style;
      if (none || q[i][2] <= 0 || q[i][3] <= 0) { b.display = 'none'; continue; }
      b.display = 'block'; b.left = q[i][0] + 'px'; b.top = q[i][1] + 'px'; b.width = q[i][2] + 'px'; b.height = q[i][3] + 'px';
      b.backgroundSize = W + 'px ' + H + 'px'; b.backgroundPosition = (-q[i][0]) + 'px ' + (-q[i][1]) + 'px';
    }
  }
  function scaleName(v) { return v === 'int' ? 'inteira (nítida)' : Math.round(v * 100) + '%'; }
  function layout() {
    if (!canvas) return;
    var W = window.innerWidth, H = window.innerHeight, w = W, h = Math.round(W / aspect);
    if (h > H) { h = H; w = Math.round(H * aspect); }
    if (C.scale === 'int') {                                       // múltiplo inteiro da altura do jogo (em pixels físicos): nítido e mais barato de compor
      var dpr = window.devicePixelRatio || 1, sh = lastH || (M ? M._s_vh() : 0) || 224, k = Math.floor((h * dpr) / sh + 1e-6);
      if (k >= 1) { h = Math.round(k * sh / dpr); w = Math.round(h * aspect); }
    } else { w = Math.round(w * C.scale); h = Math.round(h * C.scale); }
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    canvasRect = { x: Math.floor((W - w) / 2), y: Math.floor((H - h) / 2), w: w, h: h };
    layoutBars(W, H);
  }
  function draw() {
    var w = M._s_vw(), h = M._s_vh();
    if (w !== lastW || h !== lastH) { canvas.width = w; canvas.height = h; lastW = w; lastH = h; img = null; if (C.scale === 'int') layout(); }
    M._s_convert();
    var buf = M.HEAPU8.buffer;
    if (!img || imgBuf !== buf) { imgBuf = buf; img = new ImageData(new Uint8ClampedArray(buf, M._s_video(), w * h * 4), w, h); }
    cctx.putImageData(img, 0, 0);
  }

  /* ===================== laço principal ===================== */
  /* prioridade "velocidade": todos os quadros são EMULADOS no ritmo certo (som estável); o desenho só acontece quando a TV está pronta
     prioridade "quadros": um quadro por vez, todos desenhados; se a TV não aguentar, o jogo fica em câmera lenta */
  function statsLine(secs) {
    var ne = emuFrames || 1, nd = shown || 1, emu = sE / ne, drw = sD / nd, spd = Math.round(emuFrames / secs / fps * 100);
    var period = emuFrames ? 1000 * secs / emuFrames : 0, why = '';
    if (spd < 95 && emuFrames) why = ((emu + drw) >= 0.8 * period) ? '  GARGALO: processador' : '  GARGALO: vídeo da TV';
    var vw = Math.round(window.innerWidth), warn = (C.viewportWidth > 0 && vw > C.viewportWidth * 1.3) ? ' (viewport ignorado)' : '';
    return 'jogo ' + spd + '%  tela ' + Math.round(shown / secs) + 'fps  emu ' + emu.toFixed(1) + 'ms  desenho ' + drw.toFixed(1) + 'ms  ' + vw + 'x' + Math.round(window.innerHeight) + warn + why +
      ((actx && actx.state === 'suspended') ? '  SOM: aperte uma tecla' : '');
  }
  function schedule(late) {
    if (!running) return;
    if (late) timerId = setTimeout(tick, 0); else rafId = requestAnimationFrame(tick);
  }
  function tick() {
    if (!running) return;
    var late = false;
    try {
      var now = performance.now();
      if (menuOpen) {                                              // pausado: só o menu responde
        safe(function () { menuPoll(now); });
        nextDue = now;
        if (flashMsg && now > flashT) { flashMsg = ''; if (menuOpen) renderMenu(); }
        schedule(false); return;
      }
      if (now + 1 < nextDue) { schedule(false); return; }          // adiantado: espera
      var n = 1, speedMode = (C.priority !== 'quadros');
      nextDue += frameTime;
      if (speedMode) { while (now + 1 >= nextDue && n < 6) { n++; nextDue += frameTime; } }     // recupera o atraso emulando mais quadros (só o último é desenhado)
      if (now > nextDue + frameTime) nextDue = now + frameTime;    // atraso grande demais: desiste de compensar (câmera lenta), nunca acelera
      pollInput();
      if (menuOpen) { schedule(false); return; }
      var t0 = performance.now(), i;
      for (i = 0; i < n; i++) { M._s_run(i === n - 1 ? 1 : 0); runCount++; emuFrames++; pushAudio(); }
      var t1 = performance.now(), drew = false;
      if (M._s_have_frame()) { draw(); shown++; drew = true; }
      var t2 = performance.now();
      sE += t1 - t0; totE += t1 - t0; totF += n;
      if (drew) { sD += t2 - t1; totD += t2 - t1; totS++; }
      if (!speedMode) late = (t2 >= nextDue - 1);                  // "todos os quadros": atrasado → próximo já, sem esperar o vídeo
      if (resumePending && runCount >= 3) {
        resumePending = false;
        loadState('auto', function (ok) { log(ok ? 'Jogo retomado.' : 'Não foi possível retomar o estado.'); });
      }
      if (bench) benchStep(t2);
      if (t2 - statT >= 1000) {
        var st = $('stats');
        if (st) st.textContent = bench ? benchText() : (C.stats ? statsLine((t2 - statT) / 1000) : '');
        sE = sD = 0; emuFrames = 0; shown = 0; statT = t2;
        if (underruns >= 4) growAudioBuffer();
        if (t2 - underT > 10000) { underT = t2; underruns = 0; }
      }
      if (t2 - sramT > 5000) { sramT = t2; sramSave(); }
    } catch (e) { log('ERRO no loop: ' + e.message); stop(); return; }
    schedule(late);
  }

  /* ===================== medição de desempenho da TV ===================== */
  var BENCH_SCALES = [1, 'int', 0.75, 0.5], BENCH_MIN_FPS = 40;
  function benchText() { return bench ? ('Medindo desempenho... imagem ' + scaleName(BENCH_SCALES[Math.min(bench.i, BENCH_SCALES.length - 1)]) + '  (' + (bench.i + 1) + '/' + BENCH_SCALES.length + ')') : ''; }
  function startBench() {
    closeMenu();
    bench = { i: 0, phase: 0, t0: performance.now(), orig: C.scale, prio: C.priority, res: [], f0: 0, e0: 0, d0: 0, s0: 0 };
    C.priority = 'quadros';                                        // mede a capacidade real de desenho: um quadro, um desenho
    C.scale = BENCH_SCALES[0]; layout(); nextDue = performance.now();
    var st = $('stats'); if (st) st.textContent = benchText();
  }
  function benchStep(now) {
    var b = bench;
    if (b.phase === 0) { if (now - b.t0 >= 700) { b.phase = 1; b.t0 = now; b.f0 = totF; b.e0 = totE; b.d0 = totD; b.s0 = totS; } return; }
    if (now - b.t0 < 1400) return;
    var fr = totF - b.f0 || 1, dr = totS - b.s0 || 1;
    b.res.push({ scale: BENCH_SCALES[b.i], fps: fr * 1000 / (now - b.t0), emu: (totE - b.e0) / fr, draw: (totD - b.d0) / dr });
    b.i++;
    if (b.i >= BENCH_SCALES.length) { finishBench(); return; }
    C.scale = BENCH_SCALES[b.i]; layout(); b.phase = 0; b.t0 = now;
    var st = $('stats'); if (st) st.textContent = benchText();
  }
  function finishBench() {
    var b = bench, best = null, i;
    bench = null; C.scale = b.orig; C.priority = b.prio; layout(); nextDue = performance.now();
    for (i = 0; i < b.res.length; i++) { if (b.res[i].fps >= BENCH_MIN_FPS) { best = b.res[i]; break; } }       // maior imagem que ainda passa de 40 quadros desenhados por segundo
    if (!best) { best = b.res[0]; for (i = 1; i < b.res.length; i++) { if (b.res[i].fps > best.fps) best = b.res[i]; } }
    var st = $('stats'); if (st) st.textContent = '';
    openMenu(); stack.push(buildBenchResult(b.res, best));
    renderMenu();
  }
  function buildBenchResult(res, best) {
    var vw = Math.round(window.innerWidth), vh = Math.round(window.innerHeight);
    var vpLine = 'Resolução da página: ' + vw + 'x' + vh + (C.viewportWidth > 0 ? (vw > C.viewportWidth * 1.3 ? '  (pedido ' + C.viewportWidth + ': a TV IGNOROU)' : '  (pedido ' + C.viewportWidth + ': ok)') : '  (padrão da TV)');
    var emu = res[res.length - 1].emu, drw = res[res.length - 1].draw;
    return { title: 'Resultado da medição', hint: 'fotografe esta tela', build: function () {
      var it = [{ t: vpLine }, { t: 'Emulação + som: ' + emu.toFixed(1) + ' ms por quadro  (limite ' + frameTime.toFixed(1) + ' ms)' }, { t: 'Conversão + desenho: ' + drw.toFixed(1) + ' ms por quadro' }];
      for (var i = 0; i < res.length; i++) it.push({ t: 'Imagem ' + scaleName(res[i].scale), v: res[i].fps.toFixed(0) + ' fps' });
      it.push({ t: 'Aplicar o tamanho recomendado: ' + scaleName(best.scale), ok: function () { C.scale = best.scale; layout(); save(); closeMenu(); } });
      it.push({ t: 'Manter o tamanho atual', ok: function () { closeMenu(); } });
      return it;
    }, note: 'fps = quadros desenhados por segundo' };
  }

  /* ===================== fundo das laterais ===================== */
  var BGS = [['none', 'Preto (nenhum)'], ['aventura', 'Mundo de Plataforma'], ['floresta', 'Floresta Mística'], ['neon', 'Cidade Neon'],
             ['espaco', 'Batalha Espacial'], ['synthwave', 'Arcade Synthwave'], ['castelo', 'Castelo Sombrio'], ['oceano', 'Mundo Submarino'], ['deserto', 'Deserto ao Pôr do Sol']];
  var MIMES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
  var customUrl = null;
  function bgList() { var l = [], i; for (i = 0; i < BGS.length; i++) l.push(BGS[i][0]); if (C.customName) l.push('custom'); return l; }
  function bgName(id) {
    if (id === 'custom') return 'USB: ' + (C.customName || 'imagem');
    for (var i = 0; i < BGS.length; i++) { if (BGS[i][0] === id) return BGS[i][1]; }
    return BGS[0][1];
  }
  function setBgImage(v) {
    var bars = ensureBars(); if (!bars) return;
    for (var i = 0; i < 4; i++) bars[i].style.backgroundImage = v;
    layout();
  }
  function applyBackground() {
    var id = C.background;
    if (id === 'custom') {
      Store.get('bg:custom', function (rec) {
        if (!rec || !rec.data) { setBgImage('none'); return; }
        try {
          var blob = new Blob([rec.data], { type: rec.mime || 'image/jpeg' });
          if (customUrl) { try { URL.revokeObjectURL(customUrl); } catch (e) {} }
          customUrl = URL.createObjectURL(blob);
          setBgImage('url("' + customUrl + '")');
        } catch (e) { log('Fundo: ' + e.message); }
      });
      return;
    }
    setBgImage((!id || id === 'none') ? 'none' : 'url(bg/' + id + '.jpg)');
  }
  function importBg(e) {                                           // lê a imagem do pendrive, ajusta para 16:9 (cobre a tela) e guarda
    if (e.size > RomLib.IMG_MAX) { flash('Imagem muito grande (máx. 8 MB)'); return; }
    flash('Carregando imagem...');
    RomLib.read(e, function (err, bytes) {
      if (err) { flash('Não consegui ler a imagem'); return; }
      var url, im = new Image();
      try { url = URL.createObjectURL(new Blob([bytes], { type: MIMES[e.ext] || 'image/jpeg' })); } catch (x) { flash('Erro ao abrir a imagem'); return; }
      im.onload = function () {
        try {
          var cw = 960, ch = 540, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
          var cx = cv.getContext('2d'), sc = Math.max(cw / im.width, ch / im.height), w = im.width * sc, h = im.height * sc;
          cx.drawImage(im, (cw - w) / 2, (ch - h) / 2, w, h);
          try { URL.revokeObjectURL(url); } catch (x) {}
          cv.toBlob(function (blob) {
            if (!blob) { flash('Não foi possível converter a imagem'); return; }
            var fr = new FileReader();
            fr.onerror = function () { flash('Erro ao processar a imagem'); };
            fr.onload = function () {
              var data = new Uint8Array(fr.result);
              Store.put('bg:custom', { t: Date.now(), sys: 'bg', mime: 'image/jpeg', data: data }, function (ok) {
                if (!ok) { flash('Sem espaço para guardar a imagem'); return; }
                C.background = 'custom'; C.customName = e.name.length > 60 ? e.name.slice(0, 59) + '\u2026' : e.name; save(); applyBackground();
                if (stack.length > 1) stack.pop();
                flash('Fundo definido: ' + C.customName);
              });
            };
            fr.readAsArrayBuffer(blob);
          }, 'image/jpeg', 0.88);
        } catch (x) { flash('Erro ao processar a imagem'); }
      };
      im.onerror = function () { try { URL.revokeObjectURL(url); } catch (x) {} flash('Formato de imagem não suportado'); };
      im.src = url;
    });
  }
  function buildImages() {
    var scr = { title: 'Imagem do pendrive (USB)', list: null, build: function () {
      var items = [{ t: '\u25C0 Voltar', ok: function () { stack.pop(); } }];
      if (!scr.list) { items.push({ t: 'Procurando imagens...' }); return items; }
      scr.list.forEach(function (e) { items.push({ t: e.name, v: e.source === 'usb' ? 'USB' : 'app', ok: function () { importBg(e); } }); });
      if (scr.list.length === 0) items.push({ t: 'Nenhuma imagem (.jpg .png .gif .bmp .webp) no pendrive' });
      return items;
    }, hint: 'a imagem é ajustada para cobrir a tela' };
    RomLib.scanImages(function (l) { scr.list = l; renderMenu(); });
    return scr;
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
  function pending() { return pend.viewportWidth !== C.viewportWidth || pend.audio !== C.audio || pend.nesCore !== C.nesCore; }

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
        { t: 'Medir desempenho da TV  (cerca de 8 s)', ok: startBench },
        { t: 'Prioridade', v: function () { return '\u25C0 ' + (C.priority === 'quadros' ? 'todos os quadros (pode ficar lento)' : 'velocidade do jogo') + ' \u25B6'; },
          l: function () { C.priority = cycle(PRIO_LIST, C.priority, -1); nextDue = performance.now(); save(); }, r: function () { C.priority = cycle(PRIO_LIST, C.priority, 1); nextDue = performance.now(); save(); } },
        { t: 'Fundo nas laterais', v: function () { return '\u25C0 ' + bgName(C.background) + ' \u25B6'; },
          l: function () { C.background = cycle(bgList(), C.background, -1); applyBackground(); save(); }, r: function () { C.background = cycle(bgList(), C.background, 1); applyBackground(); save(); } },
        { t: 'Escolher imagem do pendrive  \u25B8', ok: function () { stack.push(buildImages()); } },
        { t: 'Resolução da tela', v: function () { return '\u25C0 ' + (pend.viewportWidth ? pend.viewportWidth + ' px' : 'padrão da TV') + (pend.viewportWidth !== C.viewportWidth ? ' *' : '') + ' \u25B6'; },
          l: function () { pend.viewportWidth = cycle(VP_LIST, pend.viewportWidth, -1); }, r: function () { pend.viewportWidth = cycle(VP_LIST, pend.viewportWidth, 1); } },
        { t: 'Tamanho da imagem', v: function () { return '\u25C0 ' + scaleName(C.scale) + ' \u25B6'; },
          l: function () { C.scale = cycle(SCALE_LIST, C.scale, -1); layout(); save(); }, r: function () { C.scale = cycle(SCALE_LIST, C.scale, 1); layout(); save(); } },
        { t: 'Filtro', v: function () { return '\u25C0 ' + (C.filter === 'linear' ? 'suave' : 'pixel (mais rápido)') + ' \u25B6'; },
          l: function () { C.filter = cycle(FILTER_LIST, C.filter, -1); applyFilter(); save(); }, r: function () { C.filter = cycle(FILTER_LIST, C.filter, 1); applyFilter(); save(); } }
      ];
      if (sys === 'nes') items.push({ t: 'Emulador de NES', v: function () { return '\u25C0 ' + (pend.nesCore === 'compativel' ? 'compatível (fceumm)' : 'rápido (QuickNES)') + (pend.nesCore !== C.nesCore ? ' *' : '') + ' \u25B6'; },
          l: function () { pend.nesCore = cycle(NESCORE_LIST, pend.nesCore, -1); }, r: function () { pend.nesCore = cycle(NESCORE_LIST, pend.nesCore, 1); } });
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
        items.push({ t: (e.id === romId ? '\u25B6 ' : '') + e.name, v: TAGS[e.kind] || '', ok: function () { launch(e); } });
      });
      if (scr.list.length === 0) items.push({ t: 'Nenhuma ROM encontrada' });
      return items;
    } };
    if (host.scan) host.scan(function (l) { scr.list = l; renderMenu(); });
    else scr.list = [];
    return scr;
  }

  function applyReload() {
    C.viewportWidth = pend.viewportWidth; C.audio = pend.audio; C.nesCore = pend.nesCore; save();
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
  function cancelBench() { if (!bench) return; C.scale = bench.orig; C.priority = bench.prio; bench = null; layout(); }
  function openMenu() {
    cancelBench();
    ensureMenuDom();
    menuOpen = true; padMask = 0; padRep = {}; if (M) M._s_input(0, 0);
    pend.viewportWidth = C.viewportWidth; pend.audio = C.audio; pend.nesCore = C.nesCore;
    stack = [buildMain()]; flashMsg = '';
    igm.style.display = 'block'; renderMenu();
  }
  function closeMenu() {
    menuOpen = false; stack = []; if (igm) igm.style.display = 'none';
    nextDue = performance.now(); padRep = {};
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

  function begin(p, key) {
    sys = p.system; coreKey = key; stateSys = (key === 'snes_lo') ? 'snes' : key;
    var pb = M._s_pathbuf(); writeStr(pb, 'game.' + p.ext);
    var ptr = M._s_alloc(p.bytes.length); M.HEAPU8.set(p.bytes, ptr);
    M._s_init();
    if (!M._s_load(p.bytes.length)) return 'refused';
    fps = M._s_fps() || 60; rate = M._s_rate() || 32040; frameTime = 1000 / fps;
    aspect = (p.ext === 'gg') ? 10 / 9 : 4 / 3;
    sramLoad(); sramSnapshot();
    if (!initCanvas()) { log('Canvas 2D indisponível'); stop(); return 'ok'; }
    applyBackground();
    var l = $('loading'); if (l) l.style.display = 'none';
    canvas.style.display = 'block'; layout();
    document.addEventListener('keydown', onDown, true); document.addEventListener('keyup', onUp, true);
    window.addEventListener('resize', layout);
    running = true; nextDue = performance.now(); statT = nextDue; sramT = nextDue; runCount = 0;
    sE = sD = 0; emuFrames = 0; shown = 0; totE = totD = 0; totF = 0; totS = 0; bench = null; underruns = 0; underT = nextDue; resetAudio();
    try { if (localStorage.getItem('snes_resume') === romId) { localStorage.removeItem('snes_resume'); resumePending = true; } } catch (e) {}
    log('Rodando [' + sys + '/' + key + ']: ' + fps.toFixed(2) + ' fps, áudio ' + rate + ' Hz');
    if (window.dbgHide) window.dbgHide();
    schedule(false);
    return 'ok';
  }

  function teardown() {                                            // encerra tudo sem chamar o callback de saída
    running = false; cancelAnimationFrame(rafId); clearTimeout(timerId); bench = null;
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

  var CORES = { snes: ['createSnes', 'core/snes.js'], snes_lo: ['createSnesLo', 'core/snes_lo.js'], sms: ['createSms', 'core/sms.js'], nes: ['createNes', 'core/nes.js'], qnes: ['createQNes', 'core/qnes.js'], a2600: ['createA2600', 'core/a26.js'] };
  var TAGS = { snes: 'SNES', sms: 'SMS', nes: 'NES', a2600: 'ATARI', zip: 'ZIP' };
  function loadCore(key, ok, fail) {
    var c = CORES[key];
    if (!c) { fail('núcleo desconhecido: ' + key); return; }
    var name = c[0], file = c[1];
    if (window[name]) { ok(window[name]); return; }
    var sc = document.createElement('script'); sc.src = file;
    sc.onload = function () { if (window[name]) ok(window[name]); else fail('core inválido'); };
    sc.onerror = function () { fail('não achei ' + file); };
    document.head.appendChild(sc);
  }
  function coreChain(system) {                                     // ordem de tentativa dos núcleos para cada sistema
    if (system === 'snes') return [C.audio === 'low' ? 'snes_lo' : 'snes'];
    if (system === 'nes') return C.nesCore === 'compativel' ? ['nes'] : ['qnes', 'nes'];   // QuickNES é bem mais rápido; fceumm cobre os mappers raros
    return [system];
  }
  function openWith(keys, p) {
    var key = keys[0];
    loadCore(key, function (factory) {
      factory({}).then(function (mod) {
        M = mod; var r;
        try { r = begin(p, key); } catch (ex) { log('ERRO: ' + ex.message); stop(); return; }
        if (r === 'refused') {
          M = null;
          if (keys.length > 1) { log('O núcleo "' + key + '" não aceitou a ROM; tentando "' + keys[1] + '"'); openWith(keys.slice(1), p); }
          else { log('O core recusou a ROM (formato inválido ou não suportado).'); stop(); }
        }
      }, function (ex) { log('ERRO ao criar core: ' + ex); stop(); });
    }, function (msg) { log('ERRO: ' + msg); stop(); });
  }

  function start(e, exitCb, hostApi) {
    onExit = exitCb; host = hostApi || {}; entry = e; romId = e.id; romTitle = e.name; keys = {}; padMask = 0; chordLatch = guideLatch = false; supMask = 0;
    var l = $('loading'); if (l) { l.style.display = 'block'; l.textContent = 'Carregando ' + e.name + '...'; }
    applyBackground();
    startAudio();                                                  // dentro do gesto do usuário
    RomLib.prepare(e, function (err, p) {
      if (err) { log(err); stop(); return; }
      if (!p.system) { log('Formato não suportado: .' + p.ext); stop(); return; }
      openWith(coreChain(p.system), p);
    });
  }

  return { start: start, stop: stop };
})();
