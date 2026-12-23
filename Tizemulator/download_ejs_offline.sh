#!/usr/bin/env bash
# OPCIONAL: baixa o EmulatorJS para uso offline em ejs/data/
# Rode no PC (não na TV). Depois mude EJS_DATA_PATH para 'ejs/data/' no index.html.
set -e
B=https://cdn.emulatorjs.org/stable/data
D=ejs/data
mkdir -p $D/cores $D/src $D/compression $D/localization
for f in loader.js emulator.min.js emulator.min.css version.json \
         cores/reports/snes9x.json cores/snes9x-wasm.data \
         compression/extract7z.js compression/extractzip.js compression/libunrar.js \
         compression/libunrar.wasm compression/extract7z.wasm \
         localization/pt-BR.json; do
  mkdir -p "$D/$(dirname $f)"
  curl -fL "$B/$f" -o "$D/$f" || echo "aviso: $f não baixado (pode não existir nesta versão)"
done
echo "Pronto. Confira a pasta $D"
