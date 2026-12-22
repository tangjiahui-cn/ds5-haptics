# AGENTS.md

本文件为在这个仓库工作的编码代理提供项目上下文与约定。面向人类的说明见 [README.md](README.md)（中文，默认）和 [README.en.md](README.en.md)（英文）。

## 必须遵循

- 当用户需要发布新版本时，必须读取 [publish-version.md](.agents/notes/publish-version.md)。
- 涉及 UCM、4 声道枚举、nudge、进游戏自动启用触觉流时，必须先阅读 [ucm-and-nudge.md](.agents/notes/ucm-and-nudge.md)。

## 项目概览

DS5-Haptics 是 SteamOS 上的 Decky Loader 插件，为 **USB 连接的 DualSense / DualSense Edge** 恢复并增强**音频触觉（Haptics）**，主要面向《怪物猎人荒野》。它监听 Steam 游戏启动，把默认输出临时切到 DualSense 触发游戏的 4 声道触觉流，通过手柄 RL / RR 声道音量控制强度，并在游戏退出时恢复快照。

- **前端**：React + TypeScript（`@decky/ui`、`@decky/api`），由 `@decky/rollup` 打包。
- **后端**：Python。`main.py` 是 Decky 插件后端，以 root 运行，负责游戏检测、阶段控制和 profile 调度；`mhwild_haptics.py` 是音频引擎，以 `deck` 用户通过 `pactl` 操作 PipeWire 音频。
- **运行环境**：硬编码为 SteamOS 的 `/home/deck`、`/run/user/1000` 和 `deck` 用户。在 macOS / 非 SteamOS 上不能验证真实音频行为。

```
main.py                      # Decky 后端：游戏检测、阶段状态机、profile 调度
mhwild_haptics.py            # 音频 / 触觉引擎（CLI），仅通过 pactl 操作音频
src/index.tsx                # QAM 面板（React / @decky/ui）
src/version.ts               # 构建时生成（被 gitignore），不要手改
scripts/                     # 安装、卸载、UCM 修复、gen-version
tests/test_ucm_control.py    # UCM 文件 / 操作逻辑单元测试
plugin.json                  # Decky 清单（name: DS5-Haptics）
package.json                 # pnpm 脚本与依赖（name: ds5-haptics）
docs/screenshot.png          # README 截图
.agents/notes/               # 代理补充说明
.github/workflows/build.yml  # CI：类型检查、构建、打包、tag 发布
```

## 开发环境与命令

- 包管理器为 **pnpm 11.26.0**（`packageManager` 字段），Node.js 24（Volta 固定 `24.21.0`，CI 使用 `24`）。pnpm 11 要求 Node.js ≥ 22.13。
- 仓库唯一锁文件是 `pnpm-lock.yaml`。不要新增 `package-lock.json` 或 `yarn.lock`。
- 当前没有 ESLint 或 Prettier 配置；UCM 文件 / 操作逻辑的 Python 单元测试在 `tests/`。

```bash
pnpm install --frozen-lockfile
pnpm build                              # 生成 src/version.ts → tsc --noEmit → rollup 到 dist/index.js
python3 -m py_compile main.py mhwild_haptics.py
python3 -m unittest discover -s tests -v
bash -n scripts/*.sh
```

- `package.json` 只保留一个 `build` 入口：依次执行 `node scripts/gen-version.mjs`、`tsc --noEmit`、`rollup -c`。改动 `src/index.tsx` 后必须确保 `pnpm build` 通过。
- `src/index.tsx` 会 import 生成的 `src/version.ts`，所以必须先运行 `gen-version.mjs` 再执行 `tsc --noEmit`；不要调换这个顺序，也不要把版本生成挪到类型检查之后。
- `src/version.ts` 由 `scripts/gen-version.mjs` 从 `package.json` 的 `version` 生成，`dist/` 是构建产物；两者都被 `.gitignore` 忽略，不要提交。
- 在非 SteamOS 机器上只做静态验证。不要在非目标机器上运行 UCM 修复 / 恢复脚本，也不要假设 `pactl` 可用。
- 文档为中英双语：默认中文 [README.md](README.md)，英文 [README.en.md](README.en.md)。改动命令、依赖或用户可见行为时，两份 README 同步更新。

## 后端 `main.py`

- 挂载在 Decky Loader 下以 root 运行。`_run_engine()` 用 `/usr/bin/python3` 调用 `mhwild_haptics.py`，通过 `preexec_fn=_demote` 降权到 `deck`，并设置 `HOME=/home/deck`、`XDG_RUNTIME_DIR=/run/user/1000` 和 DBus 地址。
- 游戏检测：解析 Steam 库的 `libraryfolders.vdf` 与 `appmanifest_*.acf`，每 2 秒扫描 `/proc/*/cmdline`，匹配 `steamapps/common/<installdir>`；`_tail_steam_log()` 是兜底。仅支持 Steam 库游戏，不支持 Heroic / Lutris / 桌面直接启动的 exe。
- 配置解析 `_effective()`：当前 AppID 的 profile 存在且 `enabled` 为 true 时使用它，否则回退到 `global`。
- 阶段状态机：`idle` / `waiting` / `switching` / `refreshing`。`waiting`、`refreshing` 锁全部控件；`switching` 仅允许调强度，并采用最后的值。
- 自动启用 `_on_game_start()`：生效配置 `vibration_enabled` 为 true 时，先等待 2 声道游戏音频流（每 2 秒检查，最多 30 次），检测到后再等待约 20 秒；随后执行 `_apply_sequence`（`apply` → `restore` → `apply`）。成功后应用强度；失败则 `restore` 并把该 profile 的 `vibration_enabled` 写回 false。
- 手动开关 `set_vibration_enabled()`：未进游戏时只保存；游戏内走同样的序列，成功后才把 `vibration_enabled` 置为 true。
- 退出游戏 `_on_game_exit()`：存在 `state.json` 快照时执行 `restore --profile <key>`。
- 暴露给前端、可被 `@decky/api` 的 `call()` 路由调用的方法：`get_ui_state`、`set_vibration_enabled`、`set_volume`、`set_per_game_enabled`、`refresh_vibration`、`close_ucm`、`restore_ucm`。改名会破坏前端。
- 前端 `call()` 的返回类型需要显式泛型，例如 `call<[boolean], { ok?: boolean }>("set_vibration_enabled", enabled)`；不传时 `Return` 默认为 `void`。
- UCM 面板：`close_ucm()` 把原 UCM 文件改名 `.bak`；若 DS5 已是 4 声道直接成功，否则以 `deck` 用户重启 `wireplumber` / `pipewire` 并在 3 秒内确认 4 声道；超时用 `.bak` 回滚并返回错误。`restore_ucm()` 要求对应 `.bak` 存在（缺失返回 `.bak不存在`），只按原文件是否恢复判定。游戏运行中（`_current` 非空）两个方法拒绝请求并返回「退出游戏后切换」。
- `get_ui_state()` 额外返回 `ucm: {originals, backups, sink_channels}`；`plugin.json` 用 `root` flag 运行 UCM 文件操作。`mhwild_haptics.py` 的 `ucm_originals` / `ucm_backups` / `ucm_close_files` / `ucm_rollback_files` / `ucm_restore_files` 是纯文件 helper，也是 `UCM_DIR` / `UCM_FILES` 的唯一来源。

## 引擎 `mhwild_haptics.py`

- CLI 子命令：`status`、`fix`、`apply`、`restore`、`refresh`、`volume`、`profiles`、`settings`、`profile-copy`、`profile-set`。`main.py` 通过 `--data-dir`、`--game-name` 和对应子命令调用它。
- 不执行 root 操作。通过 `pactl list` 查找名称或描述含 `dualsense` 的 sink，优先 4 声道（Analog Surround 4.0）。
- **nudge**：把默认输出临时切到 DualSense 以触发游戏的 4 声道触觉流，然后切回原输出，并把游戏的非 4 声道音频流移回 HDMI。建立触觉流是 `apply → restore → apply` 序列的核心。
- `apply`：读取 profile → 若 `fix` 为 true 则执行上述修复；同时把 RL/RR（某些 channel map 下是 aux2/aux3）音量设为 `volume`。首次改动前把进入游戏前的默认输出和各声道原始音量写入 `state.json`，退出时按快照恢复。
- `PROFILE_DEFAULTS` 字段：`enabled`（true，是否使用该游戏配置）、`vibration_enabled`（false，进入游戏后自动启用）、`fix`（true，是否尝试建立触觉流）、`volume`（100，面板范围 0–200）、`audio_out`（`"hdmi"`）。
- 数据目录：`/home/deck/.local/share/mhwild-haptics/`（由 `--data-dir` 指定），包含 `profiles/global.json`、`profiles/<AppID>.json` 和 `state.json`；`state.json` 保存 `in_game`、`appid` 和 `snapshot`（`default_sink`、`sink_name`、`channel_map`、`volume_raw`）。
- `pactl --format=json` 对含非 ASCII 字符的应用名可能返回 `(null)`；`_sink_input_app_names()` 的文本解析兜底要保留。
- UCM：`status_payload()` 返回 `ucm_files`、`ucm_backups`、`sink_channels`。SteamOS 更新可能还原这两个文件，此时下次打开面板会回到入口页。`scripts/fix-dualsense-ucm.sh` / `scripts/restore-dualsense-ucm.sh` 仍可作为手动后备。

## 前端 `src/index.tsx`

- 用 `@decky/api` 的 `call()` 调用后端方法；现有每 2 秒的 `get_ui_state` 刷新用于阶段、音量和状态显示。UCM 页面状态（`loading | entry | config`）只在 `useQuickAccessVisible` 变为可见时一次性检查，以及 `close_ucm` / `restore_ucm` 后更新；2 秒刷新 MUST NOT 自动切换 UCM 页面。界面文案目前只有中文，没有 i18n，新增文案保持中文风格即可。
- UCM 入口页只显示提示和「关闭 UCM」按钮；配置页底部是「恢复 UCM」。用 `ui.current` 判断游戏运行中：此时两个按钮禁用，其他配置仍可修改，退出游戏后按钮恢复可点击。
- 手写 `call` 返回类型时传泛型；读取 `r.ok` 等字段前必须保证 `Return` 不是默认的 `void`。参考 `set_vibration_enabled` 调用处的写法。
- 开关失败要立即回弹；强度滑块有 350ms 防抖。状态由后端的 `phase` 驱动：`waiting` / `refreshing` 时锁定全部控件，`switching` 时仅强度可调。
- 版本号来自生成的 `src/version.ts` 的 `PLUGIN_VERSION`，随 `package.json` 的 `version` 更新。
- `plugin.json` 的 `name` 是 `DS5-Haptics`（安装目录 / 日志目录名），`package.json` 的 `name` 是 `ds5-haptics`；两者不同是有意为之，不要随意统一。

## 构建、CI 与发布

- `pnpm build` 产物是 `dist/index.js`；`src/version.ts` 自动生成。
- `.github/workflows/build.yml`：`pnpm/action-setup@v4`（读取 `packageManager`）→ `setup-node@v4`（Node 24、pnpm 缓存）→ `pnpm install --frozen-lockfile` → `pnpm build` → 打包 zip 并上传 Artifact。推送 `v*` 标签时额外创建 GitHub Release 并附带 `DS5-Haptics.zip`（workflow 需要 `contents: write`）。
- 手工打包结构（zip 顶层目录必须为 `DS5-Haptics/`）：`plugin.json`、`package.json`、`main.py`、`mhwild_haptics.py` 和 `dist/index.js`。
- **注意**：workflow 的 `on.push.branches` 是 `[main]`，但仓库默认分支是 `master`。推送到 `master` 的普通 push 不会触发 CI；PR、`workflow_dispatch` 和 `v*` 标签会触发。README 中已注明这一点，修 workflow 时要同步改 README。
- 发布新版本前必须阅读 [.agents/notes/publish-version.md](.agents/notes/publish-version.md)。不要修改已发布的 tag、Release 或其 zip 资产，发布用新的版本号。
- DeckyHub 的身份校验要求根 `package.json` 的 `repository` 为 `https://github.com/tangjiahui-cn/ds5-haptics`，且 `version` 与 Release 版本一致（见 issue #1）。发布时确认该字段存在。
- 提交信息沿用仓库风格：Conventional Commits 前缀 + 中文摘要，版本提交常带 `(vX.Y.Z)` 后缀，例如 `fix: 补上状态行，仅显示切换成功/切换失败 (v0.4.17)`。发布时同步更新 `CHANGELOG.md`。
