# Tizemulator

![Platform](https://img.shields.io/badge/Platform-Samsung%20Tizen-1428A0?style=flat-square&logo=samsung)
![Tested On](https://img.shields.io/badge/Tested%20On-43T5300%20%7C%20Tizen%205.5-0078D4?style=flat-square)
![Cores](https://img.shields.io/badge/Cores-4%20WASM%20Cores-654FF0?style=flat-square&logo=webassembly)
![Systems](https://img.shields.io/badge/Systems-SNES%20%7C%20NES%20%7C%20SMS%20%7C%20GG%20%7C%202600-2EA043?style=flat-square)

<img width="1672" height="941" alt="Sem título" src="https://github.com/user-attachments/assets/2ce3ec8e-5d77-466c-afb1-184299490c32" />

**Tizemulator** is a multi-system retro emulator for Samsung Tizen TVs (tested on the **43T5300** running **Tizen 5.5**), supporting **Super Nintendo**, **NES**, **Master System**, **Game Gear**, and **Atari 2600**.

It uses custom cores compiled to WebAssembly for compatibility with the TV's built-in **Chromium 69** browser:
- **`snes9x2005`** — Super Nintendo
- **`fceumm`** — NES
- **`smsplus-gx`** — Master System and Game Gear
- **`stella2014`** — Atari 2600

---

## Quick Start

1. **Install Tizemulator.wgt with apps2samsung(https://apps2samsung.com/)
2. **Prepare your ROMs** in a supported format (see [Supported Game Files](#supported-game-files)).
3. **Load games** either via a **USB drive** (no reinstall required) or inside the app's `roms/` folder before installing.
4. **Launch Tizemulator** on your TV. Titles appear alphabetically—press **YELLOW / Y** to refresh the list.
5. **Open the in-game menu** anytime with **RETURN** on the remote (or **Start + Select** on a gamepad).

---

## Supported Game Files

| System | Extensions |
| :--- | :--- |
| **Super Nintendo** | `.sfc`, `.smc`, `.swc`, `.fig` |
| **NES** | `.nes`, `.unf` |
| **Master System** | `.sms` |
| **Game Gear** | `.gg` |
| **Atari 2600** | `.a26`, `.bin` |
| **Compressed archives** | `.zip` |

- `.zip` archives are opened automatically and load the first supported ROM found.
- Standalone Atari 2600 `.bin` files are recognized only when their size is between **1 KB and 512 KB**.

---

## Adding Games

- **Bundled with install:** Copy ROMs into `roms/` (subfolders are supported) and reinstall the app.
- **USB drive (no reinstall):** Place ROMs in any folder on the drive. Tizemulator scans up to **4 folder levels** and refreshes the list when connected.
- **Sorting & names:** The home screen lists games alphabetically, showing filenames up to **128 characters** with the full name in the bottom panel.
- **Optional display names (`roms/roms.json`):** Assign a custom display name to a ROM that has already been discovered.

---

## Controls

### Home Screen

| Action | Control |
| :--- | :--- |
| Navigate the list | Arrow keys / D-pad |
| Change pages | `◀` / `▶` |
| Start a game | OK / A button |
| Refresh the list | YELLOW / Y button |
| Exit | RETURN |

> If a button is still held when returning from a game, the app waits for it to be released before accepting input again.

### In-Game Controls

| Remote Control | SNES / NES | Master System | Atari 2600 |
| :--- | :--- | :--- | :--- |
| **Arrow keys** | Directional pad | Directional pad | Joystick |
| **OK** | A | Button 2 | — |
| **Red** | B | Button 1 | Fire |
| **Green / Yellow** | Y / X *(SNES)* | — | — |
| **Blue** or **Stop** | Select | — | Select |
| **Play/Pause** or **`1`** | Start | Start/Pause | Reset |
| **Rewind / Fast-forward** or **`3` / `4`** | L / R | — | Difficulty A (left/right) |
| **RETURN** | Open in-game menu | Open in-game menu | Open in-game menu |

- **USB & Bluetooth gamepads:** Supported. Press **Start + Select** to open or close the menu (**Home** or **L3 + R3** also work).
- **Remote shortcut:** Press **Play + Stop** together to open or close the menu.
- **Diagnostics:** The menu footer displays the last detected key and controller.

---

## In-Game Menu

- **Continue**
- **State slot:** Use `◀` / `▶` to cycle slots **1–4** (displays save date).
- **Save state** / **Load state**
- **Load another game**
- **Return to the home screen**

Save states are stored in the TV's `IndexedDB` separately per game. Cartridge battery saves are written automatically.

---

## Display & Performance

### Side Backgrounds & Custom Images
- **Built-in presets:** Choose from eight game-inspired backgrounds—*Platform World*, *Mystic Forest*, *Neon City*, *Space Battle*, *Synthwave Arcade*, *Dark Castle*, *Underwater World*, and *Sunset Desert*—or a solid black background.
- **USB / local images:** Load images from a USB drive or `fundos/` (`.jpg`, `.png`, `.gif`, `.bmp`, `.webp`, up to **8 MB**). Images are scaled to fill the screen and cached on the TV so they remain available after unplugging the USB drive, appearing in the menu as `USB: name`.

### Settings & Reload Behavior
Configure **screen resolution**, **scaling**, **filter**, **frameskip**, **audio quality (SNES)**, and **diagnostic display**. Changes to **resolution** or **audio** save a state, restart the game, and resume where you left off; other options apply immediately.

### Performance Tuning
`viewportWidth` controls the game page resolution before TV scaling and has the biggest impact on performance (default: **`480`**).


