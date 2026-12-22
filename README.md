# DS5-Haptics

[![Build](https://github.com/tangjiahui-cn/ds5-haptics/actions/workflows/build.yml/badge.svg)](https://github.com/tangjiahui-cn/ds5-haptics/actions/workflows/build.yml)
[![Release](https://img.shields.io/github/v/release/tangjiahui-cn/ds5-haptics?label=release)](https://github.com/tangjiahui-cn/ds5-haptics/releases)

[中文](README.md) | [English](README.en.md)

SteamOS / Decky Loader 插件：为 **DualSense（PS5）手柄**恢复并增强**音频触觉（Haptics）**震动，重点支持《怪物猎人荒野》（Monster Hunter Wilds）。

> [!NOTE]
> 非官方项目，与 Valve、Sony、Capcom 无关。

![DS5-Haptics Decky 面板：UCM 未关闭时的入口页，以及 UCM 已关闭后的配置页](docs/screenshot.png)

## 功能

- **一键启用震动**：游戏内切换立即生效或立即恢复；未进入游戏时仅保存设置，下次进入游戏自动启用。
- **默认配置 + 按游戏配置**：所有游戏共享一份默认配置，也可为每款 Steam 游戏单独保存配置。
- **自动启用**：进入游戏并出现音频流后，再等待约 20 秒自动建立 4 声道触觉流。
- **实时调节强度**：0–200% 滑块（步进 5）与 100 / 130 / 150 三档预设；切换期间修改强度会采用最后的值。
- **手动刷新**：「高级 → 刷新震动」可强制重试建立触觉流。
- **退出自动恢复**：游戏退出或关闭震动后，恢复进入游戏前的声道音量与默认输出设备。
- **状态可见**：面板显示震动强度、触觉流（成功编号 / 未建立）、输出流、四声道支持和当前配置。
- **UCM 面板开关**：原始 UCM 文件存在时只显示入口页和「关闭 UCM」按钮；成功关闭后显示配置页，并在底部提供「恢复 UCM」。游戏运行中禁止切换 UCM。

## 工作原理

DualSense 的触觉由音频驱动：USB 连接时控制器暴露一个 4 声道音频设备，后两个声道（RL / RR）驱动马达。部分游戏（包括《怪物猎人荒野》）只有在默认输出被切换时才会创建这条 4 声道触觉流。

插件的处理流程：

1. 监听 Steam 游戏的启动与退出；
2. 若生效配置的「启用震动」已开启，等待游戏音频流出现，再等待约 20 秒自动启用；
3. 执行 nudge：把默认输出临时切到 DualSense，触发游戏创建 4 声道触觉流，随后切回原输出，并把游戏的普通音频流移回 HDMI；
4. 重复「应用 → 恢复 → 应用」序列，以保证触觉输出强度正常；
5. 通过设置手柄 RL / RR 声道音量调节震动强度，退出游戏时按快照恢复原始音量与默认输出。

> [!NOTE]
> 能否建立触觉流取决于游戏本身。插件无法为不支持音频触觉的游戏「创造」震动，此时面板会提示「切换失败」。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| 系统 | SteamOS（Steam Deck 或 SteamOS 桌面机），已安装 [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) |
| 手柄 | DualSense / DualSense Edge，**USB 有线连接** |
| 游戏 | 支持 DualSense 音频触觉的 Steam 游戏；《怪物猎人荒野》已实测 |
| 系统配置 | 首次使用在插件面板关闭 UCM（插件需要 root 权限）；也可用 [UCM 修复](#ucm-修复) 脚本作为后备 |

## 安装

### 通过 Decky 安装（推荐）

1. 打开游戏模式 → QAM → Decky → 设置（齿轮），在 **General** 中启用 **Developer Mode**。
2. 进入 **Developer** 标签页，把下面的地址填入 **Install Plugin from URL**：

   ```
   https://github.com/tangjiahui-cn/ds5-haptics/releases/latest/download/DS5-Haptics.zip
   ```

   也可以从 [Releases](https://github.com/tangjiahui-cn/ds5-haptics/releases) 下载 `DS5-Haptics.zip`，使用 **Install Plugin from ZIP** 安装。
3. 安装完成后，QAM 侧栏会出现 **DS5-Haptics**。

### 从源码安装

需要 Node.js 22.13+、pnpm 11.26.0 与 sudo：

```bash
git clone https://github.com/tangjiahui-cn/ds5-haptics.git
cd ds5-haptics
pnpm install --frozen-lockfile
pnpm build
sudo bash scripts/install-decky-plugin.sh
```

### 卸载

在 Decky 设置中卸载插件，或执行：

```bash
sudo bash scripts/uninstall-decky-plugin.sh
```

卸载脚本只删除插件本体，不会删除 `~/.local/share/mhwild-haptics/` 中的配置。

## UCM 修复

DualSense 的音频触觉依赖 4 声道音频接口。新版 `alsa-ucm-conf` 中的 DualSense 拆分 profile 会破坏这条通路，需要禁用 `DualSense-PS5.conf` 与 `DualSense-PS5-HiFi.conf`，让 PipeWire 回退到通用的 4 声道枚举（Analog Surround 4.0）。

插件面板内置了关闭 / 恢复 UCM 的入口。首次打开面板时，若原始 UCM 文件存在，只会显示入口页和「关闭 UCM」按钮：

1. 点击「关闭 UCM」，插件会把这两个原文件改名为 `.bak`。
2. 如果 DS5 当前已是 4 声道，直接成功；否则重启用户级 `wireplumber` / `pipewire`，最多等待 3 秒确认 DS5 变为 4 声道。
3. 3 秒内未确认到 4 声道会恢复原 UCM 文件，并显示错误原因。
4. 关闭成功后显示完整配置页；配置页底部的「恢复 UCM」可恢复原始配置（需要对应的 `.bak` 存在，否则会提示 `.bak不存在`）。

游戏运行中禁止切换 UCM（入口页的「关闭 UCM」和配置页的「恢复 UCM」按钮均禁用，其他配置仍可修改）；退出游戏后切换。SteamOS 或 `alsa-ucm-conf` 更新可能还原这两个文件，下次打开面板会重新显示入口页，再点一次「关闭 UCM」即可。

页面选择只在打开面板或执行 UCM 操作后重新判断；现有每 2 秒的状态刷新仍会更新其他界面信息，但不会自动切换入口页 / 配置页。

> [!NOTE]
> 为修改系统 UCM 文件，插件后端以 root 权限运行（`plugin.json` 的 `root` flag）。

手动脚本仍可作为后备使用：

```bash
sudo bash scripts/fix-dualsense-ucm.sh
sudo bash scripts/restore-dualsense-ucm.sh
```

## 使用

打开 QAM → Decky → **DS5-Haptics**。

| 控件 | 说明 |
| --- | --- |
| **关闭 UCM** | UCM 原文件存在时显示在入口页；游戏运行中禁用。关闭成功后显示配置页。 |
| **恢复 UCM** | 配置页底部的按钮；需要对应 `.bak` 存在，否则提示 `.bak不存在`。游戏运行中禁用。 |
| **启用震动** | 游戏内：立即生效 / 立即恢复；未进入游戏：仅保存，下次进入游戏自动启用。需要 DualSense 已连接。 |
| **按游戏配置文件** | 仅在游戏运行时显示。开启后该游戏使用独立配置（首次开启时从默认配置复制）；关闭后改用默认配置。 |
| **震动强度** | 0–200%，步进 5；仅在启用后可调，实时生效。预设：默认 100、推荐 130、真实 150。 |
| **高级 → 刷新震动** | 需要「启用震动」已开启、游戏运行中且手柄已连接；强制重建触觉流。 |
| **状态** | 最近一次启用 / 关闭操作的结果：切换成功 / 切换失败。 |
| **四声道** | 触觉流存在时显示「支持」；本次运行内探测失败显示「不支持」；否则「待检测」。结果不写入缓存。 |

> [!NOTE]
> 自动启用等待期间与刷新期间，除状态显示外的控件均被锁定；切换期间仍可调整强度，并采用最后的值。
> 游戏运行中「关闭 UCM」和「恢复 UCM」按钮禁用，其他配置控件保持可修改。

### 自动启用流程

```
检测到游戏启动
  → 生效配置的「启用震动」= 开启
  → 等待游戏 2 声道音频流出现（每 2 秒检查一次，最多 30 次）
  → 再等待约 20 秒（进入实际游玩，面板暂时锁定）
  → 执行「应用 → 恢复 → 应用」
  → 成功后应用当前强度
```

### 配置文件

数据保存在 `~/.local/share/mhwild-haptics/`：

```
~/.local/share/mhwild-haptics/
├── profiles/
│   ├── global.json          # 默认配置
│   └── <AppID>.json         # 每个游戏的独立配置
└── state.json               # 进入游戏前的音量 / 默认输出快照
```

Profile 字段：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 「按游戏配置文件」开关；关闭后回退到 `global` |
| `vibration_enabled` | `false` | 「启用震动」开关；开启后进游戏自动启用 |
| `volume` | `100` | 震动强度（%），面板范围 0–200 |
| `fix` | `true` | 是否尝试建立 4 声道触觉流 |
| `audio_out` | `"hdmi"` | 游戏音频输出目标，`hdmi` 表示优先 HDMI |

## 排障

| 现象 | 处理 |
| --- | --- |
| 侧栏找不到插件 | 确认 Decky Loader 正在运行，插件目录 `/home/deck/homebrew/plugins/DS5-Haptics/` 完整，然后执行 `sudo systemctl restart plugin_loader`。 |
| 触觉流一直「未建立」 | 确认游戏支持音频触觉、手柄为 USB 连接、UCM 修复未被系统更新还原；进入游戏并等游戏音频流出声后再试。 |
| 提示「切换失败」 | 再次点击「启用震动」重试，每次都会重新实际探测；仍失败可试「高级 → 刷新震动」。自动启用失败会把该配置的「启用震动」回退为关闭。 |
| 震动偏弱 | 不同游戏或场次的触觉幅度不同，可提高强度（最高 200）；也可能是本局初始化不完整，尝试「刷新震动」。 |
| 面板又回到 UCM 入口页 | 原始 UCM 文件存在，通常是 SteamOS 更新还原了配置。未运行游戏时点击「关闭 UCM」即可。 |
| 关闭 UCM 提示 3 秒超时 | 插件会恢复原 UCM 文件并提示原因。确认 DualSense 已 USB 连接后重新点击「关闭 UCM」。 |

日志：

- 插件后端：`~/homebrew/logs/DS5-Haptics/`
- Decky Loader：`journalctl -u plugin_loader`

### 独立引擎 CLI

`mhwild_haptics.py` 是插件调用的触觉引擎，也可在终端手动执行（SteamOS 默认以 `deck` 用户运行）：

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

## 构建与发布

```bash
pnpm install --frozen-lockfile
pnpm build   # 生成 src/version.ts、类型检查并产出 dist/index.js
python3 -m unittest discover -s tests -v
```

手动打包（zip 顶层目录必须为 `DS5-Haptics/`）：

```bash
STAGE=out/DS5-Haptics
rm -rf out && mkdir -p "$STAGE/dist"
cp plugin.json package.json main.py mhwild_haptics.py "$STAGE/"
cp dist/index.js "$STAGE/dist/"
(cd out && zip -r ../DS5-Haptics.zip DS5-Haptics)
```

`.github/workflows/build.yml` 会在推送到 `main`、提交 Pull Request 以及推送 `v*` 标签时运行：安装依赖、类型检查、构建前端、打包 `DS5-Haptics.zip` 并上传构建产物；推送 `v*` 标签时还会自动创建 GitHub Release 并附带该 zip。

发布新版本：

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

> [!NOTE]
> 仓库当前默认分支为 `master`，而工作流的 push 分支过滤为 `main`；普通 push 不会触发 CI，但推送 `v*` 标签仍会触发构建与发布。

## 目录结构

```
.
├── .github/workflows/build.yml   # CI：构建、打包、发布
├── main.py                       # Decky 插件后端（root）：游戏检测与阶段控制
├── mhwild_haptics.py             # 音频 / 触觉引擎 CLI（以 deck 用户执行）
├── src/index.tsx                 # QAM 面板（React / @decky/ui）
├── plugin.json                   # Decky 插件清单
├── package.json                  # 前端依赖与构建脚本
├── tests/test_ucm_control.py     # UCM 文件 / 操作逻辑单元测试
├── scripts/
│   ├── fix-dualsense-ucm.sh      # 禁用 DualSense 拆分 UCM，暴露 4 声道
│   ├── restore-dualsense-ucm.sh  # 恢复原始 UCM
│   ├── install-decky-plugin.sh   # 本地安装
│   ├── uninstall-decky-plugin.sh # 卸载
│   └── gen-version.mjs           # 生成 src/version.ts
└── docs/screenshot.png           # 面板截图
```

## 已知限制

- 仅检测 **Steam 库**中已安装的游戏（解析 `appmanifest_*.acf` 并匹配进程路径）；Heroic、Lutris 或桌面直接启动的游戏暂不支持。
- 是否支持音频触觉取决于游戏本身，插件无法为不支持的游戏创建触觉。
- 仅支持 USB 连接，蓝牙连接不在支持范围内。
- 运行环境按 SteamOS 默认的 `deck` 用户（`/home/deck`、UID 1000）编写。
- SteamOS 更新可能重置 UCM 配置，入口页会重新出现，可在未运行游戏时再次点击「关闭 UCM」。
