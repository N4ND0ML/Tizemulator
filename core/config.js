/* ===== AJUSTES PADRÃO (os valores alterados no menu do jogo ficam salvos e têm prioridade) ===== */
var SNES_DEFAULTS = {
  // Resolução com que a página do jogo é renderizada; a TV amplia para a tela. Menor = mais leve.
  //   320 (320x180) | 400 (400x225, ~nativo) | 480 (480x270) | 640 (640x360) | 0 = padrão da TV
  viewportWidth: 480,
  filter:    'linear',   // 'linear' (suave) | 'nearest' (pixel duro)
  scale:     1,          // tamanho da imagem dentro da página: 1 = o maior possível
  frameskip: 'auto',     // 'auto' | 1 (nenhum) | 2 | 3 | 4  (desenha 1 a cada N quadros)
  maxSkip:   4,          // limite do modo auto
  audio:     'normal',   // 'normal' (32 kHz) | 'low' (16 kHz, mais leve; só SNES)
  stats:     true        // linha amarela de diagnóstico
};

var SNES_CONFIG = (function () {
  var c = {}, k, s = null;
  for (k in SNES_DEFAULTS) c[k] = SNES_DEFAULTS[k];
  try { s = JSON.parse(localStorage.getItem('snes_settings') || 'null'); } catch (e) {}
  if (s) { for (k in s) { if (k in c) c[k] = s[k]; } }
  return c;
})();

function snesSaveSettings() {
  try { localStorage.setItem('snes_settings', JSON.stringify(SNES_CONFIG)); } catch (e) {}
}
