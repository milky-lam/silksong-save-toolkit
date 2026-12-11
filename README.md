# Hollow Knight: Silksong 存档工具与冷门 Bug 排坑实录 (`silksong-save-toolkit`)

面向《空洞骑士：丝之歌》（*Hollow Knight: Silksong*）PC 玩家的**零依赖本地存档解析 / 查漏 / 无损排坑工具包**，附第三幕机枢核心「**黑丝封门不刷怪**」罕见软锁 Bug 的完整逆向排查与单变量修复实录。

> **免责声明**：本仓库工具仅用于纯单机离线存档的只读查漏、备份与 Bug 自救。修改存档前请先完全关闭游戏；脚本在任何写入前都会自动备份原 `.dat` 文件，并在写后执行全字段重读校验（异常自动回滚）。

---

## 目录

1. [冷门恶性 Bug 排坑实录：第三幕机枢核心黑丝封门死锁](#1-冷门恶性-bug-排坑实录第三幕机枢核心黑丝封门死锁)
2. [零依赖本地 CLI 工具使用指南](#2-零依赖本地-cli-工具使用指南)
3. [开源中文存档解析器纠偏记录（面具碎片对账）](#3-开源中文存档解析器纠偏记录面具碎片对账)
4. [丝之歌 `.dat` 存档格式与无损回写原理](#4-丝之歌-dat-存档格式与无损回写原理)
5. [常用在线查漏站与各平台存档路径](#5-常用在线查漏站与各平台存档路径)

---

## 1. 冷门恶性 Bug 排坑实录：第三幕机枢核心黑丝封门死锁

### 1.1 问题现象

在游戏进入**第三幕（Act 3）**并从深渊习得**灵丝升腾（Silk Soar）**后，玩家通常需要从机枢舞者 Boss 房右侧走廊的天花板破口向上起飞，穿过损毁的机枢核心通道（内部场景名 `Cog_10_Destroyed`）重返摇篮圣所顶层，获取最后一个灵丝技能**苍白之爪（Pale Nails）**。

绝大多数玩家走到这里通道是直接敞开的，但极少数存档会遇到**恶性软锁**：

- 顺着右侧废墟通道爬到中段拱门下方时，**头顶被一层密集的黑色深渊丝线（Black Abyss Thread）与雕花封门彻底封死**，空气中飘浮着虚空黑点；
- **房间内完全不刷怪**，无论平砍、上劈还是直接对着头顶释放灵丝升腾，都无法触发战斗或撞开屏障；
- 与此同时，第三幕中机枢核心主塔（`Cog_09_Destroyed`）与终界站（Terminus）的旧路均因坍塌封断，导致玩家被彻底锁死在摇篮圣所之外。

| 实机卡点画面（头顶红框被黑丝与封门锁死） | 对应地图位置（机枢核心右侧通道） |
| :---: | :---: |
| <img src="./assets/cog10-black-thread-bug.jpg" width="420" alt="Cog_10_Destroyed 黑丝封门卡点" /> | <img src="./assets/cog10-map-location.png" width="320" alt="机枢核心右侧通道地图位置" /> |

### 1.2 社区同款案例交叉印证

该问题触发概率低，因此在中文社区长期缺乏明确修复方案，但在海内外均有玩家遇到完全相同的现象：

- **Steam 社区（2025-10）**：玩家发帖求助称从机枢舞者旁飞入后被“满是黑色深渊丝线的波次杂兵战封死”，而所有攻略视频此处均已畅通，最终因无法修复只能忍痛回滚旧存档重打（[原帖链接](https://steamcommunity.com/app/1030300/discussions/0/596287971492286227/)）。
- **B 站评论区（2026-07）**：在苍白之爪教程视频（[BV1aoN462E47](https://www.bilibili.com/video/BV1aoN462E47/)）评论区一楼，有国内玩家晒出像素级一致的卡死截图，评论区仅猜测“应该是出 bug 了”而无解。

### 1.3 存档底层排查与单变量实验验证

解密卡死存档 `user1.dat` 后，筛选出 `Cog_10_Destroyed` 与 `Tube_Hub` 相关的全部状态标志：

```text
# sceneData.persistentBools
Cog_10_Destroyed / plank_wall_cluster_metal      = true
Cog_10_Destroyed / plank_wall_cluster_metal (1)  = true
Cog_10_Destroyed / plank_wall_cluster_metal (2)  = true
Cog_10_Destroyed / Pipe_Vent_Hatch Broken        = false
Tube_Hub         / Breakable Wall                = false

# sceneData.persistentInts
Cog_10_Destroyed / jail_gate_breakable           = 0   # 注：0 表示剩余耐久归零（已打碎），满血为 4

# playerData
completedCog10_abyssBattle                       = false
```

随后进行了严格的单变量对照测试：

| 实验步骤 | 修改字段 | 进游戏实测结果 | 结论 |
| :--- | :--- | :--- | :--- |
| **实验 1（对照）** | `Cog_10_Destroyed / Pipe_Vent_Hatch Broken` → `true`<br>`Tube_Hub / Breakable Wall` → `true` | 头顶黑丝与封门**纹丝不动** | 真正挡路的不是普通可破坏地板/井盖 |
| **实验 2（精准修复）** | `playerData.completedCog10_abyssBattle` → `true` | 进入房间后**黑丝封印立即解除，通道畅通无阻** | 100% 实锤为该深渊波次战状态死锁 |

### 1.4 根因复盘

```mermaid
flowchart LR
    A["进入 Cog_10_Destroyed"] --> B["加载战斗封门<br/>completedCog10_abyssBattle == false"]
    B --> C{"波次刷怪触发器<br/>是否正常启动？"}
    C -- "正常存档" --> D["清完黑化杂兵 → 置为 true → 黑丝散开"]
    C -- "触发状态错位 Bug" --> E["不刷怪 → 永远停在 false → 永久黑丝死锁"]
    E -- "fix-cog10 精准置为 true" --> F["黑丝解除，零损进度直通摇篮圣所"]
```

简言之，头顶那道黑丝本质上是一道绑定在 `playerData.completedCog10_abyssBattle` 上的**“杂兵波次战封门锁”**。当第三幕状态切换异常导致**“加载了黑丝锁门、却未启动刷怪触发器”**时，玩家无怪可打，开关永远停在 `false`，便形成了死锁。将这单个布尔开关改为 `true` 即可无损解锁，无需回滚旧档。

---

## 2. 零依赖本地 CLI 工具使用指南

仓库内置的 [scripts/silksong-save.js](./scripts/silksong-save.js) 仅使用 Node.js 标准库（`fs`、`path`、`crypto`），**无需 `npm install`**（Node.js v16+ 均可直接运行）。

### 2.1 查漏全收集进度 + 自动诊断 Cog10 Bug（只读）

```bash
node scripts/silksong-save.js inspect "C:\Users\<你的用户名>\AppData\LocalLow\Team Cherry\Hollow Knight Silksong\<SteamID>\user1.dat"
```

功能包含：
- **面具碎片（20 块）**：逐条列出未收集项，并标识 `[曾进过该房但未拾取]`，同时与存档账面值 `(maxHealthBase - 5) * 4 + heartPieces` 做一致性对账；
- **灵丝轴碎片（18 块）**：逐条查漏并与 `(silkMax - 9) * 2 + silkSpoolParts` 对账；
- **丝之心（3 颗）**：核对钟道兽、失缚怨魂、蕾丝 3 颗丝之心状态；
- **第三幕 Cog10 状态诊断**：自动检测是否处于黑丝封门死锁风险态。

### 2.2 一键无损修复第三幕机枢核心黑丝封门 Bug

> 操作前请先**完全关闭游戏**；重启游戏若弹出 Steam 云存档冲突提示，选择**「本地文件（上传到 Steam 云）」**。

```bash
node scripts/silksong-save.js fix-cog10 "C:\Users\<你的用户名>\AppData\LocalLow\Team Cherry\Hollow Knight Silksong\<SteamID>\user1.dat"
```

脚本执行流程：
1. 写入前先对原档执行一次**加密往返自检（Round-trip Test）**；
2. 在原文件同目录自动生成带时间戳的 `.bak` 完整备份；
3. 仅将 `playerData.completedCog10_abyssBattle` 改为 `true`；
4. 写入后重新读取磁盘文件解密，并与原 JSON 做**全字段深度比对**，有任何偏差立刻自动回滚。

### 2.3 只读解密导出明文 JSON

```bash
node scripts/silksong-save.js decrypt path/to/user1.dat output.json
```

---

## 3. 开源中文存档解析器纠偏记录（面具碎片对账）

实测比对社区热门中文解析器时，通过“存档实际碎片总数 vs 规则检出数量”交叉核验，发现了一处常见误差：

- 部分开源解析器（如 `nov1ce-lee/hollowKnightSaveParser` 的早期规则）将第三幕的**「暗蚀之心祈愿」**面具碎片误绑定到了主线任务键 `Black Thread Pt5 Heart`，导致已经做完暗蚀之心但尚未交齐三颗古心的玩家被**多报 1 个假缺失**；
- 经与 `rainincat.github.io` 规则及真实存档交叉验证，暗蚀之心祈愿的正确任务键为 **`Destroy Thread Cores`**。本仓库脚本已修正该规则，并对 20 块面具碎片与 18 块灵丝轴碎片均加入自动对账校验。

---

## 4. 丝之歌 `.dat` 存档格式与无损回写原理

《空洞骑士：丝之歌》沿用了前作的 Unity `BinaryFormatter` 封装结构：

```text
[BinaryFormatter Header] + [0x06 + 4B ObjectID] + [7-bit 变长长度] + [Base64(AES-256-ECB(UTF-8 JSON))] + [Footer]
```

- **加密算法**：`AES-256-ECB`（PKCS7 填充），固定社区已知密钥 `UKu52ePUBwetZ9wNX88o54dnfKRu0T1l`；
- **无损回写关键**：修改 JSON 后重新加密并转 Base64，**重新计算 7-bit 变长长度前缀**，再原封不动拼回原始 `Header` 与 `Footer` 字节段即可被游戏原生无痛加载。

---

## 5. 常用在线查漏站与各平台存档路径

### 中文纯前端在线解析站（浏览器本地解析，不上传服务器）

- **丝之歌收集品（`rainincat`）**：<https://rainincat.github.io/> — 纯中文查漏，面具/灵丝轴判定准确
- **空洞骑士 & 丝之歌存档分析器（`nov1ce-lee`）**：<https://nov1ce-lee.github.io/hollowKnightSaveParser/> — 纯中文，带灰机 Wiki 点位红圈图（顶部切换至 `Silksong`）

### 各平台默认存档路径

| 平台 | 默认路径 |
| :--- | :--- |
| **Steam (Windows)** | `%USERPROFILE%\AppData\LocalLow\Team Cherry\Hollow Knight Silksong\<数字ID>\user1.dat` |
| **XGP / 微软商店** | `%LOCALAPPDATA%\Packages\TeamCherry.HollowKnightSilksong_y4jvztpgccj42\SystemAppData\wgs\` |
| **macOS** | `~/Library/Application Support/unity.Team-Cherry.Silksong/` |
| **Linux / Steam Deck** | `~/.config/unity3d/Team Cherry/Hollow Knight Silksong/` |

---

## License

[MIT](./LICENSE)
