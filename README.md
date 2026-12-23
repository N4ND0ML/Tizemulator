# Tizemulator – Super Nintendo e Master System para Samsung Tizen (testado para a 43T5300 / Tizen 5.5)

Cores próprios compilados para WebAssembly básico (compatível com o Chromium 69 da TV):
**snes9x2005** (SNES) e **smsplus-gx** (Master System / Game Gear). Sem EmulatorJS.

## Colocando jogos
Formatos: **.sfc .smc .swc .fig** (SNES), **.sms .gg** (Master System / Game Gear) e **.zip** contendo uma dessas ROMs.
- **Dentro do app:** copie para a pasta `roms/` (pode ter subpastas) e reinstale.
- **Pendrive USB (sem reinstalar):** coloque as ROMs em qualquer pasta do pendrive e espetre na TV.
  O app varre o pendrive sozinho (até 4 níveis de pastas) e atualiza a lista quando ele é conectado.
- A tela inicial lista tudo automaticamente, em ordem alfabética, com o nome do arquivo (até 128 caracteres).
  O nome completo aparece no painel inferior. AMARELO atualiza a lista.
- `roms/roms.json` é opcional: só serve para dar um nome diferente a uma ROM já existente.

## Controles
| Controle remoto | Jogo |
|---|---|
| Setas | Direcional |
| OK | A (botão 2 no Master System) |
| Vermelho | B (botão 1 no Master System) |
| Verde / Amarelo | Y / X |
| Azul ou Stop | Select |
| Play/Pause ou tecla 1 | Start |
| Rewind (<<) / Fast-forward (>>) ou teclas 3 / 4 | L / R |
| **RETURN** | **abre o menu do jogo** (no controle remoto, Play + Stop apertados juntos = Start + Select) |

Gamepad USB/Bluetooth também funciona. **Start + Select juntos abrem (e fecham) o menu**; o botão Home ou L3+R3 também.
O rodapé do menu mostra a última tecla e o controle detectados (útil para diagnosticar).
Teclado de PC: setas, X=A, Z=B, S=X, A=Y, Q=L, W=R, Shift=Select, Espaço=Start, Esc ou Tab = menu.

## Menu do jogo (RETURN)
- **Continuar**
- **Slot do estado** (◀▶ escolhe 1–4, mostra data) · **Salvar estado** · **Carregar estado**
  Os estados ficam no IndexedDB da TV, separados por jogo. A memória do cartucho (saves normais do jogo) é gravada automaticamente.
- **Imagem e desempenho:** resolução da tela, escala, filtro, frameskip, qualidade do áudio (SNES) e linha de diagnóstico.
  Resolução e áudio pedem reinício: o app salva um estado, recarrega e **volta exatamente de onde estava**.
  O restante vale na hora. Tudo fica salvo para a próxima vez.
- **Abrir outro jogo** (lista completa, sem voltar à tela inicial)
- **Sair para a tela inicial**

## Desempenho
`viewportWidth` (resolução da página do jogo; a TV amplia para a tela) é o ajuste que mais pesa. Padrão 480.
Leia a linha amarela: `jogo 100% tela 30fps emu 11.2/7.1ms desenho 0.8ms skip 1/2 webgl vp 480x270`
- **jogo**: velocidade (100% = tempo real). **tela**: quadros desenhados por segundo.
- **emu A/B**: ms para emular um quadro com/sem desenho (limite ~16,7). **vp**: resolução que a TV aplicou.
O filtro "suave" usa o upscaling do compositor da TV; "pixel" deixa a imagem nítida.
Os valores padrão (antes de você mexer no menu) ficam em `core/config.js`.

## Estrutura
`index.html` lista de jogos · `game.html` jogo (viewport reduzido) · `core/` config, player, roms, storage, cores WASM.
Permissões em `config.xml`: internet, tv.inputdevice, **filesystem.read** (varredura de ROMs e pendrive).
