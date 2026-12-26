/* Leitura normalizada de gamepad (Gamepad API): layout "standard" ou cru (Select/Start em 6/7, D-pad em eixos 6/7). */
var PadLib = (function () {
  var lastBtn = -1, info = '';
  function first() {
    var gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < gps.length; i++) { if (gps[i] && gps[i].connected !== false) return gps[i]; }
    return null;
  }
  /* m = máscara de botões no formato libretro (B=0 Y=1 Select=2 Start=3 Up=4 Down=5 Left=6 Right=7 A=8 X=9 L=10 R=11) */
  function read() {
    var g = first(); if (!g) { info = ''; return null; }
    var b = g.buttons || [], ax = g.axes || [], std = (g.mapping === 'standard'), anyPressed = false, i;
    function B(n) { return !!(b[n] && (b[n].pressed || b[n].value > 0.5)); }
    var up = B(12), dn = B(13), lf = B(14), rt = B(15);
    if (ax[1] < -0.5) up = true; if (ax[1] > 0.5) dn = true; if (ax[0] < -0.5) lf = true; if (ax[0] > 0.5) rt = true;
    if (!std && ax.length > 7) { if (ax[7] < -0.5) up = true; if (ax[7] > 0.5) dn = true; if (ax[6] < -0.5) lf = true; if (ax[6] > 0.5) rt = true; }
    var sel = B(8) || (!std && B(6)), sta = B(9) || (!std && B(7));
    var m = 0;
    if (B(0)) m |= 1; if (B(1)) m |= 1 << 8; if (B(2)) m |= 1 << 1; if (B(3)) m |= 1 << 9; if (B(4)) m |= 1 << 10; if (B(5)) m |= 1 << 11;
    if (sel) m |= 1 << 2; if (sta) m |= 1 << 3; if (up) m |= 1 << 4; if (dn) m |= 1 << 5; if (lf) m |= 1 << 6; if (rt) m |= 1 << 7;
    for (i = 0; i < b.length; i++) { if (B(i)) { lastBtn = i; anyPressed = true; break; } }
    if (!anyPressed) { for (i = 0; i < ax.length; i++) { if (Math.abs(ax[i]) > 0.5) { anyPressed = true; break; } } }
    info = (g.mapping || 'cru') + ' ' + b.length + 'b/' + ax.length + 'e';
    return { m: m, ok: B(0), back: B(1), north: B(3), guide: B(16) || (B(10) && B(11)), any: anyPressed || m !== 0 };
  }
  return { read: read, info: function () { return info; }, last: function () { return lastBtn; } };
})();
