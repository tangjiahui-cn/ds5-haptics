# Spec Delta

## Purpose

为 Decky 插件面板提供 DualSense UCM 修复的显式入口：按 UCM 原文件是否存在决定显示入口页或配置页，并支持安全地关闭与恢复 UCM。

## ADDED Requirements

### Requirement: 原文件存在时显示 UCM 入口页

当任一原始 DualSense UCM 配置文件存在时，面板 SHALL 只显示入口页：提示「关闭UCM以启用手柄四声道，只影响PS5手柄（ucm文件随时可恢复）」并提供「关闭 UCM」按钮；入口页 MUST NOT 显示配置控件。

#### Scenario: 原文件存在时只显示入口页

- **GIVEN** 至少一个原始 DualSense UCM 配置文件存在
- **WHEN** 用户打开插件面板
- **THEN** 面板只显示 UCM 提示文字和「关闭 UCM」按钮，不显示配置控件

### Requirement: 原文件不存在时显示配置页与恢复入口

当两个原始 DualSense UCM 文件都不存在时，系统 SHALL 视为文件已关闭并显示配置页，配置页底部 SHALL 显示「恢复 UCM」按钮。该页面判定 MUST NOT 依赖 `.bak` 是否存在，也 MUST NOT 要求 DualSense 当前为 4 声道。

#### Scenario: 原文件不存在时显示配置页

- **GIVEN** 两个原始 UCM 文件都不存在且 DS5 当前为 4 声道
- **WHEN** 用户打开插件面板
- **THEN** 面板显示配置页，底部有「恢复 UCM」按钮

#### Scenario: 缺少 .bak 仍显示配置页

- **GIVEN** 两个原始 UCM 文件都不存在且任意 `.bak` 缺失
- **WHEN** 用户打开插件面板
- **THEN** 面板仍显示配置页和「恢复 UCM」按钮

#### Scenario: DS5 非 4 声道仍显示配置页

- **GIVEN** 两个原始 UCM 文件都不存在但 DS5 当前不是 4 声道
- **WHEN** 用户打开插件面板
- **THEN** 面板仍显示配置页和「恢复 UCM」按钮

### Requirement: 关闭 UCM 成功判定

在未运行 Steam 游戏时，点击「关闭 UCM」时，只有两个原始 UCM 文件都不存在且 DS5 当前为 4 声道，关闭操作 SHALL 成功并显示配置页。这里的「关闭操作成功」不等同于用于页面选择的「文件已关闭」。若点击时 DS5 已是 4 声道，完成 UCM 文件改名并确认原文件不存在后 SHALL 直接成功，且 MUST NOT 重启音频服务。

#### Scenario: DS5 已是 4 声道时直接成功

- **GIVEN** 没有 Steam 游戏正在运行、原始 UCM 文件存在且 DS5 当前已是 4 声道
- **WHEN** 用户点击「关闭 UCM」
- **THEN** 原文件改名为 `.bak` 并确认原文件不存在，直接进入配置页，不重启音频服务

### Requirement: 关闭 UCM 时重启音频服务并限时确认

在未运行 Steam 游戏时，点击「关闭 UCM」时若 DS5 不是 4 声道，系统 SHALL 重启用户级 `wireplumber` / `pipewire`，并从点击起最多等待 3 秒确认 DS5 是否变为 4 声道。若已有音频服务重启正在进行，再次点击 SHALL 能重新发起一次重启。3 秒内未确认到 4 声道时操作 MUST 失败。

#### Scenario: 重启后 3 秒内变为 4 声道

- **GIVEN** 没有 Steam 游戏正在运行、原始 UCM 文件存在且 DS5 当前不是 4 声道
- **WHEN** 用户点击「关闭 UCM」且重启音频服务后 3 秒内 DS5 变为 4 声道
- **THEN** 关闭 UCM 成功并显示配置页

#### Scenario: 3 秒内未变为 4 声道

- **GIVEN** 没有 Steam 游戏正在运行且 DS5 当前不是 4 声道
- **WHEN** 用户点击「关闭 UCM」且重启音频服务后 3 秒内仍未检测到 4 声道
- **THEN** 关闭 UCM 失败，并显示错误提示

#### Scenario: 重启进行中再次触发关闭

- **GIVEN** 没有 Steam 游戏正在运行且音频服务重启尚未完成
- **WHEN** 用户再次点击「关闭 UCM」
- **THEN** 系统重新发起一次音频服务重启，并重新按 3 秒期限判断

### Requirement: 关闭 UCM 文件处理与备份

在未运行 Steam 游戏时，每次点击「关闭 UCM」，系统 SHALL 先确认可备份 UCM 文件。文件处理 SHALL 只以原文件是否存在为条件：原文件存在时改名为 `.bak`，原文件不存在时视为 UCM 不存在；MUST NOT 因 `.bak` 缺失、原文件与 `.bak` 并存或只存在部分文件而报错或阻塞关闭。

#### Scenario: 原文件存在且无 .bak 时正常备份

- **GIVEN** 没有 Steam 游戏正在运行、原始 UCM 文件存在且对应 `.bak` 不存在
- **WHEN** 用户点击「关闭 UCM」
- **THEN** 原文件改名为 `.bak`，原文件不再存在，操作不因备份状态报错

#### Scenario: 原文件与 .bak 并存不报错

- **GIVEN** 没有 Steam 游戏正在运行、某个原始 UCM 文件与其对应 `.bak` 同时存在
- **WHEN** 用户点击「关闭 UCM」
- **THEN** 不因 `.bak` 已存在而报错，最终仍以保证原 UCM 文件不存在为准

#### Scenario: 原文件和 .bak 都不存在时不报错

- **GIVEN** 没有 Steam 游戏正在运行、某个原始 UCM 文件及其 `.bak` 都不存在
- **WHEN** 用户点击「关闭 UCM」
- **THEN** 不因文件缺失报错，并按 UCM 不存在继续判断 DS5 声道状态

### Requirement: 关闭 UCM 超时回滚

在未运行 Steam 游戏时，关闭 UCM 在 3 秒内未确认到 4 声道时，系统 MUST 使用 `.bak` 将原始 UCM 文件恢复、确认原文件存在，并回到入口页提示失败原因；若所需 `.bak` 不存在，MUST 返回「回滚失败：.bak不存在」错误，不得声称原文件已恢复，页面按当前原文件是否存在判断。即使旧的音频服务重启随后让 DS5 变为 4 声道，页面 MUST NOT 自动切换到配置页；用户再次打开面板或再次点击「关闭 UCM」时再重新判断。

#### Scenario: 超时后恢复原文件并提示错误

- **GIVEN** 没有 Steam 游戏正在运行，用户点击「关闭 UCM」后 3 秒内未检测到 4 声道
- **WHEN** 3 秒期限到达
- **THEN** 原 UCM 文件从 `.bak` 恢复并确认存在，面板回到入口页并显示错误原因

#### Scenario: 超时回滚时 .bak 缺失

- **GIVEN** 没有 Steam 游戏正在运行，用户点击「关闭 UCM」后 3 秒内未检测到 4 声道且所需 `.bak` 不存在
- **WHEN** 3 秒期限到达并尝试回滚
- **THEN** 返回「回滚失败：.bak不存在」错误，不得声称原文件已恢复，页面按当前原文件是否存在判断

#### Scenario: 超时回滚后迟到的重启成功不自动进配置页

- **GIVEN** 没有 Steam 游戏正在运行，3 秒超时回滚已完成，原 UCM 文件已恢复
- **WHEN** 旧的音频服务重启随后使 DS5 变为 4 声道
- **THEN** 面板仍停留在入口页，不自动切换页面

#### Scenario: 超时后再次点击关闭可复用已生效的 4 声道

- **GIVEN** 没有 Steam 游戏正在运行，超时回滚后原文件存在，且 DS5 因之前的重启已变为 4 声道
- **WHEN** 用户再次点击「关闭 UCM」
- **THEN** 只需改名 UCM 文件即可成功，不重启音频服务

### Requirement: 恢复 UCM 的校验与结果

在未运行 Steam 游戏时，点击「恢复 UCM」时，系统 SHALL 检查每个原始 UCM 文件的 `.bak`。任一 `.bak` 不存在时 MUST 报错并提示「.bak不存在」，不得执行恢复；都存在时 SHALL 把 `.bak` 恢复为原文件并确认原文件存在，成功后回到入口页。恢复 UCM 的成功判定 SHALL 只看原文件是否恢复，MUST NOT 要求 DS5 为 4 声道，也不设置 3 秒超时。

#### Scenario: .bak 存在时恢复成功

- **GIVEN** 没有 Steam 游戏正在运行，两个原始 UCM 文件都不存在且两个 `.bak` 都存在
- **WHEN** 用户点击「恢复 UCM」
- **THEN** 原始 UCM 文件被恢复并确认存在，操作成功并回到入口页

#### Scenario: .bak 不存在时报错

- **GIVEN** 没有 Steam 游戏正在运行，某个原始 UCM 文件不存在且对应 `.bak` 不存在
- **WHEN** 用户点击「恢复 UCM」
- **THEN** 显示「.bak不存在」错误提示，不执行恢复，也不声称恢复成功

#### Scenario: 恢复 UCM 不检查 4 声道

- **GIVEN** 没有 Steam 游戏正在运行，两个 `.bak` 存在且 DS5 当前不是 4 声道
- **WHEN** 用户点击「恢复 UCM」
- **THEN** 只按原 UCM 文件是否恢复判断成功，不要求 DS5 为 4 声道

### Requirement: 游戏运行中禁止切换 UCM

游戏运行中，系统 MUST NOT 执行关闭或恢复 UCM。入口页的「关闭 UCM」按钮和配置页的「恢复 UCM」按钮 SHALL 禁用；如果按钮无法禁用点击，用户点击时 MUST 提示「退出游戏后切换」且 MUST NOT 执行切换。配置页其余设置 SHALL 仍可正常修改。未运行游戏时，对应的 UCM 切换按钮 SHALL 处于可点击（未禁用）状态；可点击不代表操作一定成功，例如 `.bak` 不存在时点击「恢复 UCM」仍会报错。

#### Scenario: 游戏中入口页的关闭按钮禁用

- **GIVEN** 某个 Steam 游戏正在运行且 UCM 尚未关闭
- **WHEN** 用户打开面板
- **THEN** 入口页的「关闭 UCM」按钮处于禁用状态，不能触发关闭 UCM

#### Scenario: 游戏中配置页的恢复按钮禁用

- **GIVEN** 某个 Steam 游戏正在运行且 UCM 已关闭
- **WHEN** 用户打开配置页
- **THEN** 「恢复 UCM」按钮处于禁用状态，不能触发恢复 UCM；其他配置控件仍可修改

#### Scenario: 未运行游戏时按钮可点击

- **GIVEN** 没有 Steam 游戏正在运行
- **WHEN** 用户打开入口页或配置页
- **THEN** 对应的 UCM 切换按钮处于可点击（未禁用）状态

#### Scenario: 按钮无法禁用时必须提示

- **GIVEN** 某个 Steam 游戏正在运行且 UCM 相关按钮仍可被点击
- **WHEN** 用户点击「关闭 UCM」或「恢复 UCM」
- **THEN** 系统不执行 UCM 切换，并提示「退出游戏后切换」

### Requirement: 保留现有状态刷新但不自动切换 UCM 页面

除现有每 2 秒的 `get_ui_state` 状态刷新外，系统 MUST NOT 为入口页新增 UCM / 4 声道周期检查。现有刷新 SHALL 保留，用于阶段、音量、游戏状态等状态显示；但该刷新 MUST NOT 自动切换入口页或配置页。入口页与配置页的选择 SHALL 只在打开面板以及用户执行关闭或恢复操作后重新判断。

#### Scenario: 后台音频状态变化不自动跳转页面

- **GIVEN** 用户当前停留在入口页
- **WHEN** 后台音频服务随后让 DS5 变为 4 声道但没有用户操作
- **THEN** 页面不自动切换到配置页

#### Scenario: 现有状态刷新继续更新其他界面信息

- **GIVEN** 用户当前停留在入口页或配置页
- **WHEN** 现有的 2 秒 `get_ui_state` 刷新返回新的阶段、音量或状态字段
- **THEN** 这些界面信息继续更新，入口页或配置页的选择不变

#### Scenario: 打开面板时重新判断 UCM 状态

- **GIVEN** UCM 文件状态在面板关闭期间发生了变化
- **WHEN** 用户重新打开面板
- **THEN** 系统按当前原 UCM 文件是否存在重新选择入口页或配置页
