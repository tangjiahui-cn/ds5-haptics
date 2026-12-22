# Design

## Context

See [proposal.md](proposal.md) for the motivation and [specs/ucm-control/spec.md](specs/ucm-control/spec.md) for the behavior contract.

- The two UCM files are `/usr/share/alsa/ucm2/USB-Audio/Sony/DualSense-PS5.conf` and `DualSense-PS5-HiFi.conf`. They are ALSA UCM configuration, read by PipeWire / WirePlumber during device enumeration. Renaming them does not re-enumerate an already-present DualSense.
- The current plugin declares `"flags": []` in `plugin.json`; Decky Loader therefore runs `main.py` as the host user (`deck`). It only reads whether the UCM files exist and shows a warning.
- `main.py` already runs the audio engine as `deck` through `_run_engine()` with `HOME`, `XDG_RUNTIME_DIR`, and the DBus address set explicitly. The engine talks to PipeWire through `pactl`.
- The frontend currently refreshes `get_ui_state` every 2 seconds. That refresh drives the phase/slider/status UI and must keep working; UCM page selection must not be driven by it.

## Goals / Non-Goals

**Goals:**

- Enforce the entry-page / configuration-page gate described in the spec.
- Make every close and restore decision from verified filesystem state; use the DualSense sink's channel count only for the close-operation success condition.
- Let a close attempt proceed without a restart when the DualSense is already 4-channel, and roll back when a required restart does not produce 4 channels within the 3-second deadline.
- Keep UCM page selection out of the existing 2-second `get_ui_state` refresh; do not add a new UCM / 4-channel timer.

**Non-Goals:**

- No automatic UCM switching on game start/exit. Existing game-start auto-enable and exit restore logic is unchanged.
- No content hashing or strict `.bak` integrity checks; `.bak` existence is used only for restore precondition checks.
- No dynamic discovery of UCM file names or paths.
- No changes to other system audio configuration, no i18n, and no rewriting of UCM profile content.

## Decisions

### Use Decky Loader's `root` flag

Add `"root"` to `plugin.json` `flags`. The Decky Loader launches plugin backends as the host user unless this flag is present; there is no per-action elevation API. Using `sudo` / `pkexec` would need a password or a polkit prompt that is unsuitable in Game Mode.

The privileged surface stays limited: new backend methods take no path/command arguments and only operate on the fixed two UCM files plus the fixed systemd user units.

### File-state model

The two original files are the only input for `is_ucm_disabled`: both original `.conf` paths absent means the file side is closed. `.bak` state is not a gate. This intentionally follows the spec's simplified handling: anomalous `.bak` presence/absence must not block a close attempt.

Use two separate terms: 「文件已关闭」 is the page-level state (both original files absent); 「关闭操作成功」 is the close-action result (file closed plus DS5 4-channel). Do not use "关闭成功" to mean the page gate.

Close success is a separate predicate:

```text
close_success = (both original .conf files absent) && (DualSense sink channels == 4)
```

The page shows the configuration page whenever both original files are absent, independent of `.bak` or current channel count. 4-channel state is read from the existing engine's sink discovery (`sample_specification` channel count). A missing controller is treated as "not 4-channel" for close success.

### Close operation

`close_ucm()` in `main.py` is the single orchestrator; the frontend never renames files itself.

1. Record a monotonically increasing operation id and a 3-second monotonic deadline starting at the click.
2. Confirm backup handling: rename any existing original files to their fixed `.bak` paths; skip originals that are already absent. No error for missing `.bak`, both files present, or partial files. Verify that no original file remains.
3. Read the current DualSense sink channel count. If it is 4, return success without restarting audio. This covers the "already 4-channel" path and the retry after a timeout when an earlier restart has meanwhile succeeded.
4. Otherwise restart the user services as `deck` (see below), then check for a 4-channel DualSense sink repeatedly until the deadline. Only this in-operation wait is allowed; it is not a background page poll.
5. If 4 channels appear in time, return success. Otherwise, if both `.bak` files exist, restore originals from `.bak`, verify the original paths exist, return failure with a reason, and keep the page in the entry state. If a required `.bak` is missing, return `回滚失败：.bak不存在` without claiming restoration and derive the page from the current original-file presence instead. Do **not** issue another audio restart during rollback: the spec accepts that a late successful restart can leave the runtime at 4-channel while originals are restored; the next click re-checks and can finish with the no-restart path.

Repeated clicks while a restart is in progress increment the operation id and call `systemctl --user restart` again. systemd serializes unit jobs; no process is forcibly killed. Responses from superseded operation ids must not change the current UCM page state.

### Restore operation

`restore_ucm()` first checks both expected `.bak` files. If any is missing, return an error with the literal message `.bak不存在` and do not touch either file. If both exist, rename them back, verify both original paths exist, and return success. It does not inspect 4-channel state, impose a timeout, or restart audio services. A successful restore puts the UI back on the entry page because the originals now exist.

### Restart user audio services safely

Because the backend is root, plain `systemctl --user` would target root's session. Reuse the existing `_demote()` / environment approach to run:

```text
systemctl --user restart wireplumber
systemctl --user restart pipewire
```

with `XDG_RUNTIME_DIR=/run/user/1000` and `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus`, as `deck`. `systemctl` is the only new executable used; no shell interpolation is needed. If the restart command fails or times out, the close operation follows its normal failure/rollback path and reports the reason.

### Frontend state and status-refresh behavior

- Add a local UCM view state (`loading | entry | config`) that is set from a one-shot `get_ui_state` response when the panel becomes visible, and from the results of close/restore operations. Use the `useQuickAccessVisible` visibility hook (or remount) to re-read when the panel is reopened.
- Keep the existing 2-second `get_ui_state` refresh for phase/strength/status fields, but do not let it change the UCM view state. This satisfies the "re-evaluate on open/actions, not periodic polling" requirement without breaking existing progress UI.
- Render the entry page as an early-return `PanelSection` containing the exact required sentence and one `PanelSectionRow` with the 「关闭 UCM」 button. Only after a successful close (backend reports both originals absent and 4-channel confirmed) render the existing configuration content, appending a bottom 「恢复 UCM」 button.
- Use the existing `ui.current` from `get_ui_state` as the in-game signal. While a game is running, disable both 「关闭 UCM」 and 「恢复 UCM」 buttons; the other configuration controls remain editable. When `current` becomes null after the game exits, the buttons become enabled again. This changes only button availability, not the UCM page state.
- Keep action buttons enabled while a restart is pending when the backend can accept a re-trigger; show an inline busy/error message. UI responses must compare operation ids so an old response cannot override a newer page state.

### Backend API and status additions

- Extend the engine's `status --json` payload with the DualSense sink channel count and `.bak` presence, without changing existing fields.
- `get_ui_state` continues returning the same shape plus UCM data. New callable methods: `close_ucm()` and `restore_ucm()`, returned as plain dicts with `ok`, `error`, and the recomputed UCM state.
- Both `close_ucm()` and `restore_ucm()` MUST check `self._current` and reject the request with 「退出游戏后切换」 while a game is running, even if a disabled button is bypassed.
- Reuse `mhwild_haptics.UCM_DIR` / `UCM_FILES` as the single source for paths instead of duplicating the constants in `main.py`.
- Do not store UCM state in a profile or settings file; it is derived from the filesystem so manual edits and SteamOS updates are reflected on the next evaluation.

## Risks / Trade-offs

- **Root flag expands the privileged backend.** Mitigation: no user-controlled paths, no shell commands built from input; only fixed UCM paths and fixed units are touched. The plugin manifest will visibly request full access.
- **Game-state detection is approximate.** `ui.current` comes from the 2-second watcher, so a just-launched game may not be recognized immediately, a just-exited game may keep the buttons disabled briefly, and non-Steam games are not detected. The backend re-checks `_current` before executing. Forbidding switching during detected games avoids restarting audio services mid-game.
- **3-second deadline can false-timeout** on a slow system. The operation rolls back and reports an error; a later click reuses an already-4-channel device without restarting again.
- **Rollback does not reload audio.** A late restart can leave runtime at 4-channel while files are original. By design the page remains the entry page; the next click detects 4-channel and finishes without a restart.
- **Concurrent clicks / late results.** Use operation ids and ignore superseded results; let systemd serialize restart jobs instead of killing services.
- **Missing `.bak` or partial files.** Close proceeds by the spec. Restore reports `.bak不存在`; a timeout rollback with a missing `.bak` reports `回滚失败：.bak不存在` without claiming success. Users may be able to close again if originals still exist. Manual recovery guidance belongs in the error message.
- **Hard-coded UCM names** can change in a future `alsa-ucm-conf`. This change does not add discovery; absence of original files is still treated as UCM not active.
- **SteamOS updates** may restore original files; the next panel open shows the entry page again and the user can close UCM again.

## Migration Plan

- Add the root flag with the code change; Decky Loader reads it when the plugin backend restarts after reinstall/restart. No profile/settings schema changes or migration are needed.
- On first open after upgrade, existing users see the entry page if original UCM files are present, or the configuration page if they have already applied the manual script (`.bak` files from the script are compatible).
- If the new feature is withdrawn, the manual `scripts/fix-dualsense-ucm.sh` / `restore-dualsense-ucm.sh` remain the recovery path; users who restored UCM are already in the original state.
