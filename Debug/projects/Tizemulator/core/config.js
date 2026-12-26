/* ===== AJUSTES PADRÃO (os valores alterados no menu do jogo ficam salvos e têm prioridade) ===== */
var SNES_DEFAULTS = {
  // Resolução com que a página do jogo é renderizada; a TV amplia para a tela. Menor = mais leve.
  //   320 (320x180) | 400 (400x225, ~nativo) | 480 (480x270) | 640 (640x360) | 0 = padrão da TV
  viewportWidth: 480,
  filter:    'nearest',  // 'nearest' (pixel duro, o mais rápido) | 'linear' (suave, mais pesado)
  scale:     'int',      // tamanho da imagem: 'int' (múltiplo inteiro, nítido e mais leve) | 1 (maior possível) | 0.75 | 0.5 ...
  priority:  'velocidade', // 'velocidade' (o jogo mantém o ritmo; o desenho acompanha o que a TV aguenta) | 'quadros' (todos desenhados; pode ficar em câmera lenta)
  audio:     'normal',   // 'normal' (32 kHz) | 'low' (16 kHz, mais leve; só SNES)
  stats:     true,       // linha amarela de diagnóstico
  // Fundo nas laterais (a imagem cobre a tela toda atrás do jogo): 'none' | 'aventura' | 'floresta' | 'neon' | 'espaco' |
  // 'synthwave' | 'castelo' | 'oceano' | 'deserto' | 'custom' (imagem escolhida do pendrive, pelo menu)
  background: 'none',
  customName: '',
  nesCore:   'rapido'    // NES: 'rapido' (QuickNES; cai para o fceumm se a ROM usar mapper raro) | 'compativel' (fceumm)
};

var SNES_CONFIG = (function () {
  var c = {}, k, s = null;
  for (k in SNES_DEFAULTS) c[k] = SNES_DEFAULTS[k];
  try { s = JSON.parse(localStorage.getItem('snes_settings') || 'null'); } catch (e) {}
  if (s && s.ver !== 2) { delete s.filter; delete s.background; }   // padrões de desempenho mudaram na v2: refaz filtro e fundo
  if (s) { for (k in s) { if (k in c) c[k] = s[k]; } }
  return c;
})();

function snesSaveSettings() {
  var o = { ver: 2 }, k;
  for (k in SNES_CONFIG) o[k] = SNES_CONFIG[k];
  try { localStorage.setItem('snes_settings', JSON.stringify(o)); } catch (e) {}
}
