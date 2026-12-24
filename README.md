# Tizemulator

![Platform](https://img.shields.io/badge/Platform-Samsung%20Tizen-1428A0?style=flat-square&logo=samsung)
![Tested On](https://img.shields.io/badge/Tested%20On-43T5300%20%7C%20Tizen%205.5-0078D4?style=flat-square)
![Cores](https://img.shields.io/badge/Cores-snes9x2005%20%7C%20smsplus--gx-654FF0?style=flat-square&logo=webassembly)
![Engine](https://img.shields.io/badge/Engine-Native%20WASM%20-2EA043?style=flat-square)


<img width="1671" height="941" alt="Nostalgia dos Videogames Retrô na TV" src="https://github.com/user-attachments/assets/3eae0d81-7323-42ca-96af-20f00a4f964a" />


**Tizemulator** is a lightweight **Super Nintendo (SNES)** and **Master System / Game Gear** emulator built for Samsung Tizen TVs (tested on the **43T5300 / Tizen 5.5**).

It runs custom cores compiled for baseline WebAssembly—compatible with the TV's built-in **Chromium 69**—using **`snes9x2005`** (SNES) and **`smsplus-gx`** (Master System / Game Gear). No EmulatorJS required.

---

## Quick Start

1. **Get your ROMs** in a supported format: `.sfc`, `.smc`, `.swc`, `.fig` (SNES), `.sms`, `.gg` (Master System / Game Gear), or `.zip` archives containing one of those ROMs.
2. **Load them** either via a **USB flash drive** (no reinstall needed—just drop them in any folder and plug the drive into your TV) or inside the app's `roms/` folder before installing.
3. **Launch Tizemulator** on your TV. Games appear automatically in alphabetical order—press **YELLOW** to refresh the list.
4. **Open the in-game menu** anytime by pressing **RETURN** on your remote (or **Start + Select** on a gamepad).

---

## Adding Games

**Supported formats:**
- **SNES:** `.sfc`, `.smc`, `.swc`, `.fig`
- **Master System / Game Gear:** `.sms`, `.gg`
- **Archives:** `.zip` (containing any supported ROM above)

**Loading methods:**
- **USB Flash Drive (Recommended — No Reinstall):** Copy your ROMs to any folder on a USB drive and plug it into the TV. Tizemulator automatically scans up to **4 folder levels deep** and refreshes the list as soon as the drive is connected.
- **Bundled Inside the App:** Place your ROMs inside the `roms/` folder (subfolders are allowed) and reinstall the package.

**Game list & naming:**
- The home screen lists all detected ROMs alphabetically by filename (up to 128 characters). The full filename is displayed in the bottom panel.
- Press the **YELLOW** button to manually refresh the list.
- **`roms/roms.json` (Optional):** Can be used to override the display name of an existing ROM.

---

## Controls

### TV Remote Control

| Remote Button | In-Game Action |
| :--- | :--- |
| **Arrows** | D-Pad |
| **OK** | A *(Button 2 on Master System)* |
| **Red** | B *(Button 1 on Master System)* |
| **Green / Yellow** | Y / X |
| **Blue** or **Stop** | Select |
| **Play/Pause** or **Key `1`** | Start |
| **Rewind (`<<`) / Fast-Forward (`>>`)** or **Keys `3` / `4`** | L / R |
| **`RETURN`** | **Open in-game menu** *(Hold **Play + Stop** together = **Start + Select**)* |

### USB / Bluetooth Gamepad
Plug-and-play support for USB and Bluetooth controllers.
- **Open / close the menu:** **Start + Select** pressed together, **Home** button, or **L3 + R3**.
- The menu footer displays the **last detected key and controller** to help with troubleshooting.

### PC Keyboard

| Key(s) | Action | Key(s) | Action |
| :--- | :--- | :--- | :--- |
| **Arrow Keys** | D-Pad | **`Q` / `W`** | L / R |
| **`X` / `Z`** | A / B | **`Shift`** | Select |
| **`S` / `A`** | X / Y | **`Space`** | Start |
| **`Esc` / `Tab`** | Open / Close Menu | | |

---

## In-Game Menu (`RETURN`)

- **Resume:** Return immediately to gameplay.
- **Save States:**
  - **Save slot** (`◀ ▶`): Choose between slots **1–4** (displays save date).
  - **Save state** / **Load state**: Stored in the TV's `IndexedDB`, separated per game.
  - **Cartridge battery saves** (normal in-game saves) are saved automatically.
- **Video & Performance:** Adjust screen resolution, scaling, filter, frameskip, audio quality (SNES), and toggle the diagnostic overlay.
  - *Note:* Changing **resolution** or **audio** triggers a quick reload—the app automatically saves a state, reloads, and **picks up right where you left off**. All other settings apply immediately and persist across sessions.
- **Open another game:** Browse the full game list without returning to the home screen.
- **Exit to home screen:** Close the current game and return to the launcher.

---

## Performance & Diagnostics

`viewportWidth` (the game page's internal resolution, scaled up by the TV) has the **biggest impact on performance**. Default: **`480`**.

Enable the yellow diagnostic line to monitor performance in real time:

```text
jogo 100% tela 30fps emu 11.2/7.1ms desenho 0.8ms skip 1/2 webgl vp 480x270
jogo (game): Emulation speed (100% = full real-time speed).tela (screen): Frames rendered per second.emu A/B: Milliseconds to emulate a frame with / without drawing (target budget: ~16.7ms).desenho (draw): Frame rendering time in milliseconds.vp: Active viewport resolution applied by the TV.Filtering:suave (smooth): Uses the TV compositor's built-in upscaling.pixel: Keeps pixels crisp and sharp.Default configuration values (prior to any in-game menu changes) are defined in core/config.js.Project Structure.
├── index.html          # Game launcher / ROM list
├── game.html           # Active game view (reduced viewport)
├── config.xml          # Tizen manifest & permissions
├── roms/               # Optional bundled ROMs & roms.json
└── core/               # Config, player, ROM loader, storage, and WASM cores
Required Permissions (config.xml)internettv.inputdevicefilesystem.read (required for local ROM and USB flash drive scanning)
