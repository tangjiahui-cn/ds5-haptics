# UCM 修复与 nudge 的分工取舍

## 结论

关闭 UCM 只解决**设备枚举**问题：让 DualSense 被 PipeWire 枚举成固定的 4 声道设备（Analog Surround 4.0）。它**不会**让正在运行的游戏自动向这个设备创建 4 声道触觉流。

所以仍然需要 **nudge**：临时把系统默认输出切到 DualSense，等游戏响应默认输出变化、重新建立音频流，再把默认输出切回原来的设备。

如果游戏已经存在 4 声道触觉流，`do_fix()` 会直接返回“已就绪”，不会执行 nudge。

## 两层职责

| 层次 | 机制 | 解决的问题 |
| --- | --- | --- |
| 设备层 | 关闭 UCM（把 `DualSense-PS5*.conf` 改名为 `.bak`） | 让 DualSense 在 PipeWire 中枚举为 4 声道设备 |
| 游戏流层 | nudge（`apply → restore → apply`） | 让游戏实际创建一条 4 声道触觉流 |

关闭 UCM 后，游戏启动时仍可能把默认输出放在 HDMI，或者只创建 2 声道流；游戏是否创建 4 声道流也取决于游戏本身是否支持音频触觉。

## 为什么不能一直把 DualSense 设为默认输出

这样游戏声音会跑到手柄上。插件想要的是：

- 普通游戏声音继续走 HDMI；
- 4 声道触觉流留在 DualSense，后两个声道（RL / RR）驱动马达。

因此流程是临时切到 DualSense 触发游戏重建流，然后切回 HDMI，并通过 `move_game_streams_to(..., keep_channels=(4,))` 把非 4 声道流移回 HDMI，只留 4 声道流在 DualSense 上。

## 这是取舍，不是多余步骤

- nudge 依赖游戏对“默认输出变化”的响应；不支持音频触觉或响应不正确的游戏仍会失败（面板会显示“切换失败”）。
- 已有 4 声道流时不 nudge；所以“UCM 关闭”并不等于每次都要重新 nudge。
- UCM 文件改名后 PipeWire 不会自动重新枚举，必须重启 `wireplumber` / `pipewire` 或重新插拔手柄，新的 4 声道设备才会出现。
- 关闭 UCM + nudge 会增加等待、重试和状态判断，但这是让“手柄触觉”和“HDMI 游戏声音”同时成立的代价。
- 代码中的 `waiting` 阶段会等待 2 声道游戏音频流，再延迟约 20 秒后执行 switch；适用场景是游戏启动后默认输出不在 DualSense 的情况。
