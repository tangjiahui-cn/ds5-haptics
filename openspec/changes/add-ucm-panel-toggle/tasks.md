# Tasks

## 1. 权限与 UCM 状态基础

- [x] 1.1 在 `plugin.json` 的 `flags` 中加入 `"root"`；用 `python3 -c 'import json; assert "root" in json.load(open("plugin.json"))["flags"]'` 验证。
- [x] 1.2 扩展 `mhwild_haptics.py` 的 `status_payload()`：保留 `ucm_files`，新增 UCM `.bak` 文件列表与 DualSense sink 声道数（无手柄时为 `null`）；用 `python3 -m py_compile mhwild_haptics.py` 和 `pnpm build` 验证修改不破坏编译。
- [ ] 1.3 在 `main.py` 复用 `mhwild_haptics.UCM_DIR` / `UCM_FILES` 作为唯一路径来源，新增读取文件状态和 DS5 声道数的 helper；用 `python3 -m py_compile main.py` 验证，并在 Steam Deck 上运行 `mhwild_haptics.py status --json` 确认新字段存在。
- [x] 1.4 为文件状态判定和关闭/恢复纯逻辑添加不依赖真实系统的 Python 单元测试（mock 文件路径、`pactl`/`systemctl`）；用 `python3 -m unittest` 验证。

## 2. 后端关闭与恢复 UCM

- [ ] 2.1 实现以 `deck` 用户环境重启 `wireplumber` / `pipewire` 的 helper（设置 `XDG_RUNTIME_DIR`、`DBUS_SESSION_BUS_ADDRESS`）；在 Steam Deck 上调用后验证 `systemctl --user is-active` 两者为 `active`。
- [x] 2.2 实现关闭 UCM 的文件备份步骤：原文件存在则改名 `.bak`，原文件已不存在则跳过；不因 `.bak` 缺失、并存或只有部分文件报错，最终确认原文件不存在；用单元测试覆盖这些文件状态。
- [x] 2.3 实现 `close_ucm()` 的成功路径：若 DS5 当前已是 4 声道，完成文件改名并确认原文件不存在后直接返回成功，不调用音频服务重启；用 mock 断言零次 systemctl 调用。
- [x] 2.4 实现 `close_ucm()` 的等待路径：DS5 不是 4 声道时改名文件并重启音频服务，从点击起 3 秒内检查 4 声道；3 秒内确认则成功，超时则回滚 `.bak`、确认原文件存在、返回错误原因并保持入口页；若 `.bak` 缺失则返回「回滚失败：.bak不存在」且不得声称已恢复原文件。用 mock 时钟覆盖成功、超时和缺 `.bak` 三种情况。
- [x] 2.5 处理重复点击和正在进行的重启：每次点击刷新操作序号并重新请求 `systemctl --user restart`，旧序号的结果不能改变当前页面；用并发/mock 测试验证过期结果被忽略。
- [x] 2.6 实现 `restore_ucm()`：检查两个 `.bak`，缺失时返回 `.bak不存在` 错误且不改文件；都存在时恢复原文件并确认存在，不检查 4 声道、不设 3 秒超时；用单元测试验证成功和缺 `.bak` 两个分支。
- [x] 2.7 将 UCM 状态数据加入 `get_ui_state()` 并暴露 `close_ucm()` / `restore_ucm()` 供 `call()` 调用；两个方法在 `self._current` 非空（游戏运行中）时必须拒绝操作并返回「退出游戏后切换」错误；用 `pnpm build` 和一次 `@decky/api` 调用验证返回结构。

## 3. 前端入口页与配置页

- [x] 3.1 在 `src/index.tsx` 增加 UCM 页面状态（`loading | entry | config`），面板打开/重新可见时一次性读取状态决定页面；用手动打开/关闭面板验证重新判断且不会闪出配置控件。
- [x] 3.2 实现入口页：只显示指定的提示文案和「关闭 UCM」按钮，不渲染配置控件；按 spec 的「原文件存在」「游戏运行中」场景验证。
- [x] 3.3 实现配置页底部「恢复 UCM」按钮：原文件不存在时即显示（包括 `.bak` 缺失、DS5 非 4 声道的情况）；用这三个场景验证。
- [x] 3.4 接入关闭/恢复 API：操作前后刷新页面状态，成功关闭进入配置页、超时回滚回入口页并显示错误、恢复成功后回入口页；用手动点击和 mock API 结果验证。
- [x] 3.5 保留现有 2 秒 `get_ui_state` 状态刷新，但确保它不改变 UCM 页面状态；不新增入口页 UCM / 4 声道周期检查，代码搜索无 1 秒 UCM 检查定时器。
- [x] 3.6 使用现有 `ui.current` 在游戏运行中禁用入口页「关闭 UCM」和配置页「恢复 UCM」按钮，其他配置控件保持可修改；退出游戏后按钮恢复可点击（未禁用）。用游戏内/外的手动场景验证禁用与恢复。

## 4. 文档与集成验证

- [x] 4.1 更新 `README.md`、`README.en.md`、`AGENTS.md` 与 `docs/screenshot.png`：截图包含入口页和加「恢复 UCM」后的配置页；文档记录入口页/配置页门禁、关闭与恢复流程、3 秒超时回滚、游戏运行中禁止切换、root flag 和不再需要手动执行 UCM 脚本（脚本仍作为后备）；检查中英文一致。
- [x] 4.2 运行 `pnpm install --frozen-lockfile`、`pnpm build`、`python3 -m py_compile main.py mhwild_haptics.py`、`bash -n scripts/*.sh`，全部通过。
- [ ] 4.3 在 Steam Deck + DualSense 上按 spec 场景做集成验收：原文件存在/不存在、4 声道/非 4 声道、3 秒内成功/超时回滚、`.bak` 缺失、游戏运行中按钮禁用、退出后可切换、恢复 UCM、重复点击和迟到成功。
- [x] 4.4 用 `openspec validate add-ucm-panel-toggle --strict` 验证 spec 与任务完整，并确认没有改变现有自动启用/退出恢复逻辑。

## Workflow follow-up

- 实现与设备验证完成后，再执行 archive。
- 发版时按 `.agents/notes/publish-version.md` 更新 `CHANGELOG.md` 并发布新版本。
