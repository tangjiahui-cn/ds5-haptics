# DS5-Haptics

[![Build](https://github.com/tangjiahui-cn/ds5-haptics/actions/workflows/build.yml/badge.svg)](https://github.com/tangjiahui-cn/ds5-haptics/actions/workflows/build.yml)
[![Release](https://img.shields.io/github/v/release/tangjiahui-cn/ds5-haptics?label=release)](https://github.com/tangjiahui-cn/ds5-haptics/releases)

[中文](README.md) | English

A SteamOS / Decky Loader plugin that restores and enhances **audio-based haptics** on the **DualSense (PS5) controller**, with a focus on *Monster Hunter Wilds*.

> [!NOTE]
> Unofficial project. Not affiliated with Valve, Sony, or Capcom.

![DS5-Haptics Decky panel: the UCM entry page when UCM is still enabled, and the configuration page after UCM is closed](docs/screenshot.png)

## Features

- **One-tap toggle**: Switch vibration on or off immediately during a game; outside a game the setting is saved and applied automatically on the next launch.
- **Default + per-game profiles**: All games share one default profile, and each Steam game can keep its own profile.
- **Auto-enable**: After a game starts and its audio stream appears, the plugin waits about 20 seconds and then builds the 4-channel haptic stream automatically.
- **Live strength control**: A 0–200% slider (step 5) and three presets (100 / 130 / 150). Changes made during a switch use the latest value.
- **Manual refresh**: Advanced → Refresh Vibration forces a retry.
- **Automatic restore**: On game exit or when vibration is turned off, the channel volumes and default output device are restored to their pre-game values.
- **Visible state**: The panel shows vibration strength, the haptic stream (index or not established), the output stream, 4-channel support, and the active profile.
- **UCM panel toggle**: While the original UCM files exist, only the entry page and a 「关闭 UCM」 (Close UCM) button are shown; after a successful close the configuration page appears with a 「恢复 UCM」 (Restore UCM) button at the bottom. UCM switching is disabled while a game is running.

## How it works

DualSense haptics are audio-driven: over USB the controller exposes a 4-channel audio device, and its last two channels (RL / RR) drive the actuators. Some games, including *Monster Hunter Wilds*, create this 4-channel haptic stream only when the default output is switched to the DualSense.

What the plugin does:

1. Watches for Steam games starting and exiting.
2. If the effective profile has vibration enabled, waits for the game's audio stream and then waits about 20 seconds before enabling automatically.
3. Nudges the default output to the DualSense so the game creates the 4-channel haptic stream, switches back to the previous output, and moves the game's regular audio stream back to HDMI.
4. Runs the sequence apply → restore → apply to ensure normal haptic output strength.
5. Adjusts vibration strength by setting the controller's RL / RR channel volumes, and restores the original volumes and default output from a snapshot on exit.

> [!NOTE]
> Whether the haptic stream can be created depends on the game itself. The plugin cannot conjure vibration for a game without audio haptics; in that case the panel reports "切换失败" (switch failed).

## Requirements

| Item | Requirement |
| --- | --- |
| OS | SteamOS (Steam Deck or a SteamOS desktop) with [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) installed |
| Controller | DualSense / DualSense Edge, connected over **USB** |
| Game | A Steam game with DualSense audio haptics; *Monster Hunter Wilds* is tested |
| System setup | On first use, close UCM from the plugin panel (the plugin requires root); the [UCM fix](#ucm-fix) scripts remain a fallback |

## Installation

### Install through Decky (recommended)

1. In Gaming Mode, open QAM → Decky → Settings (gear), then enable **Developer Mode** under **General**.
2. Open the **Developer** tab and paste this URL into **Install Plugin from URL**:

   ```
   https://github.com/tangjiahui-cn/ds5-haptics/releases/latest/download/DS5-Haptics.zip
   ```

   Alternatively, download `DS5-Haptics.zip` from [Releases](https://github.com/tangjiahui-cn/ds5-haptics/releases) and use **Install Plugin from ZIP**.
3. Once installed, **DS5-Haptics** appears in the QAM sidebar.

### Install from source

Requires Node.js 22.13+, pnpm 11.26.0, and sudo:

```bash
git clone https://github.com/tangjiahui-cn/ds5-haptics.git
cd ds5-haptics
pnpm install --frozen-lockfile
pnpm build
sudo bash scripts/install-decky-plugin.sh
```

### Uninstall

Remove the plugin from Decky settings, or run:

```bash
sudo bash scripts/uninstall-decky-plugin.sh
```

The uninstall script removes only the plugin itself and keeps the configuration in `~/.local/share/mhwild-haptics/`.

## UCM fix

DualSense audio haptics depend on a 4-channel audio interface. The split DualSense profile in recent `alsa-ucm-conf` releases breaks that path, so the two files `DualSense-PS5.conf` and `DualSense-PS5-HiFi.conf` must be disabled to let PipeWire fall back to the generic 4-channel device (Analog Surround 4.0).

The plugin panel provides the close/restore entry points. On first open, if the original UCM files exist, only the entry page with an 「关闭 UCM」 (Close UCM) button is shown:

1. Click 「关闭 UCM」 to rename the two original files to `.bak`.
2. If the DualSense is already a 4-channel device, the close succeeds immediately; otherwise the plugin restarts the user-level `wireplumber` / `pipewire` services and waits up to 3 seconds for a 4-channel DualSense.
3. If no 4-channel device is confirmed within 3 seconds, the original UCM files are restored and an error reason is shown.
4. After a successful close, the full configuration page appears. The 「恢复 UCM」 (Restore UCM) button at the bottom restores the original configuration; it requires the matching `.bak` files and reports `.bak不存在` if any are missing.

UCM switching is disabled while a game is running: the 「关闭 UCM」 and 「恢复 UCM」 buttons are disabled while the other configuration controls remain editable. Switch after exiting the game. SteamOS or `alsa-ucm-conf` updates may restore the files; the entry page appears again the next time the panel is opened, and clicking 「关闭 UCM」 once more is enough.

Page selection is re-evaluated only when the panel opens or after a UCM operation. The existing 2-second status refresh continues to update other fields but does not switch the UCM page automatically.

> [!NOTE]
> To modify system UCM files, the plugin backend runs as root (`root` flag in `plugin.json`).

The manual scripts remain available as a fallback:

```bash
sudo bash scripts/fix-dualsense-ucm.sh
sudo bash scripts/restore-dualsense-ucm.sh
```

## Usage

Open QAM → Decky → **DS5-Haptics**.

| Control | Description |
| --- | --- |
| **关闭 UCM** (Close UCM) | Shown on the entry page when original UCM files exist; disabled while a game is running. On success, shows the configuration page. |
| **恢复 UCM** (Restore UCM) | Bottom of the configuration page; requires matching `.bak` files, otherwise reports `.bak不存在`. Disabled while a game is running. |
| **启用震动** (Enable Vibration) | In-game: applies or restores immediately. Outside a game: saves only and auto-enables on the next launch. Requires the DualSense to be connected. |
| **按游戏配置文件** (Per-game profile) | Shown only while a game is running. When on, the game uses its own profile (copied from the default profile on first use); when off, the default profile is used. |
| **震动强度** (Vibration strength) | 0–200%, step 5; adjustable only while enabled, applied live. Presets: Default 100, Recommended 130, Real 150. |
| **高级 → 刷新震动** (Advanced → Refresh vibration) | Requires vibration to be enabled, a game to be running, and the controller to be connected; forces the haptic stream to be rebuilt. |
| **状态** (Status) | Result of the most recent on/off operation: 切换成功 (switched) or 切换失败 (failed). |
| **四声道** (4-channel) | Shows "支持" (supported) when the haptic stream exists, "不支持" (not supported) when this run's probe failed, otherwise "待检测" (not tested yet). The result is not cached. |

> [!NOTE]
> While waiting for auto-enable or refreshing, all controls other than status fields are locked. During a switch, vibration strength remains adjustable and the latest value is used.
> While a game is running, the 「关闭 UCM」 and 「恢复 UCM」 buttons are disabled; other configuration controls remain editable.

### Auto-enable sequence

```
Game launch detected
  → effective profile has 启用震动 enabled
  → wait for a 2-channel game audio stream (every 2 s, up to 30 checks)
  → wait ~20 s more (into actual gameplay; panel temporarily locked)
  → run apply → restore → apply
  → apply the current strength on success
```

### Profiles

Data is stored in `~/.local/share/mhwild-haptics/`:

```
~/.local/share/mhwild-haptics/
├── profiles/
│   ├── global.json          # default profile
│   └── <AppID>.json         # per-game profile
└── state.json               # pre-game volumes / default-output snapshot
```

Profile fields:

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | The per-game profile switch; when off, the `global` profile is used |
| `vibration_enabled` | `false` | The Enable Vibration switch; when on, the game auto-enables on launch |
| `volume` | `100` | Vibration strength (%), panel range 0–200 |
| `fix` | `true` | Whether to try creating the 4-channel haptic stream |
| `audio_out` | `"hdmi"` | Game audio output target; `hdmi` prefers the HDMI sink |

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Plugin missing from the sidebar | Make sure Decky Loader is running and `/home/deck/homebrew/plugins/DS5-Haptics/` is complete, then run `sudo systemctl restart plugin_loader`. |
| Haptic stream stays "未建立" (not established) | Check that the game supports audio haptics, the controller is connected over USB, and the UCM fix was not reverted by an update. Start the game and wait until its audio stream is active, then try again. |
| It reports "切换失败" (switch failed) | Click Enable Vibration again; every click probes again from scratch. If it still fails, try Advanced → Refresh Vibration. A failed auto-enable sets Enable Vibration back to off for that profile. |
| Vibration feels weak | Haptic amplitude varies between games and sessions. Raise the strength (up to 200), or try Refresh Vibration if the session initialized incompletely. |
| Panel returns to the UCM entry page | Original UCM files exist again, usually because a SteamOS update restored them. While no game is running, click 「关闭 UCM」. |
| Close UCM reports a 3-second timeout | The plugin restores the original UCM files and shows the reason. Confirm the DualSense is connected over USB, then click 「关闭 UCM」 again. |

Logs:

- Plugin backend: `~/homebrew/logs/DS5-Haptics/`
- Decky Loader: `journalctl -u plugin_loader`

### Standalone engine CLI

`mhwild_haptics.py` is the haptics engine used by the plugin and can also be run manually from a terminal (as the default `deck` user on SteamOS):

```bash
python3 mhwild_haptics.py status
python3 mhwild_haptics.py fix
python3 mhwild_haptics.py apply --profile <key>
python3 mhwild_haptics.py restore --profile <key>
python3 mhwild_haptics.py refresh
python3 mhwild_haptics.py volume read
python3 mhwild_haptics.py volume set 130 --profile global
python3 mhwild_haptics.py profiles --json
```

## Build and release

```bash
pnpm install --frozen-lockfile
pnpm build   # generates src/version.ts, type-checks, and builds dist/index.js
python3 -m unittest discover -s tests -v
```

Manual packaging (the zip's top-level directory must be `DS5-Haptics/`):

```bash
STAGE=out/DS5-Haptics
rm -rf out && mkdir -p "$STAGE/dist"
cp plugin.json package.json main.py mhwild_haptics.py "$STAGE/"
cp dist/index.js "$STAGE/dist/"
(cd out && zip -r ../DS5-Haptics.zip DS5-Haptics)
```

`.github/workflows/build.yml` runs on pushes to `main`, on pull requests, and on `v*` tags: it installs dependencies, type-checks the frontend, builds it, packages `DS5-Haptics.zip`, and uploads it as an artifact. Pushing a `v*` tag also creates a GitHub Release with the zip attached.

To publish a release:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

> [!NOTE]
> The repository's default branch is currently `master`, while the workflow's push filter is `main`; regular pushes do not trigger CI, but pushing a `v*` tag still triggers the build and release.

## Project layout

```
.
├── .github/workflows/build.yml   # CI: build, package, release
├── main.py                       # Decky backend (root): game detection and phase control
├── mhwild_haptics.py             # Audio / haptics engine CLI (runs as deck user)
├── src/index.tsx                 # QAM panel (React / @decky/ui)
├── plugin.json                   # Decky plugin manifest
├── package.json                  # Frontend dependencies and build script
├── tests/test_ucm_control.py     # Unit tests for UCM file / operation logic
├── scripts/
│   ├── fix-dualsense-ucm.sh      # Disables the split DualSense UCM to expose 4 channels
│   ├── restore-dualsense-ucm.sh  # Restores the original UCM configuration
│   ├── install-decky-plugin.sh   # Local installation
│   ├── uninstall-decky-plugin.sh # Uninstallation
│   └── gen-version.mjs           # Generates src/version.ts
└── docs/screenshot.png           # Panel screenshot
```

## Known limitations

- Only games installed in **Steam libraries** are detected (parsed from `appmanifest_*.acf` and matched by process path); games launched via Heroic, Lutris, or directly from the desktop are not supported yet.
- Audio haptics support depends on the game; the plugin cannot create haptics for games that lack it.
- USB only; Bluetooth is not supported.
- The runtime assumes the default SteamOS `deck` user (`/home/deck`, UID 1000).
- SteamOS updates may reset the UCM configuration; the entry page appears again and 「关闭 UCM」 can be clicked once more while no game is running.
