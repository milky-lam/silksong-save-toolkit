# silksong-save-toolkit

《空洞骑士：丝之歌》（*Hollow Knight: Silksong*）零依赖 Node.js 存档查漏与第三幕机枢核心锁门死锁 Bug 修复工具。

## 1. 第三幕机枢核心「锁门不刷怪」死锁 Bug

- **现象**：第三幕习得灵丝升腾后，从机枢舞者右侧走廊飞入 `Cog_10_Destroyed` 准备上摇篮圣所拿**苍白之爪**，但头顶实体金属闸门（表面缠绕虚空丝线）锁死打不开，且房间内不刷怪（[Steam 同款案例](https://steamcommunity.com/app/1030300/discussions/0/596287971492286227/) · [B站 BV1aoN462E47 评论区](https://www.bilibili.com/video/BV1aoN462E47/)）。
- **原因**：
  1. `Cog_10_Destroyed` 原本设计为一场“封门清怪”的深渊波次战（Arena Battle），头顶金属闸门的解锁直接绑定在全局开关 `playerData.completedCog10_abyssBattle` 上，与常规可破坏地板/井盖逻辑相互独立。
  2. 正常流程下，进房触发战斗并清完所有波次的黑化杂兵后，系统将 `completedCog10_abyssBattle` 置为 `true`，金属闸门解锁并撤去虚空丝线。
  3. 触发该 Bug 时（常见于第三幕状态切换异常或重加载错位），房间只加载了 `completedCog10_abyssBattle == false` 对应的**闸门封锁与虚空丝线**，却没有启动**波次刷怪触发器**——房间内无怪可打、闸门又无法物理破坏，导致开关永久停在 `false` 形成死锁。
- **验证**：单变量实测仅修改地形标志 `Pipe_Vent_Hatch Broken` 与 `Tube_Hub / Breakable Wall` 为 `true` 时，闸门完全无变化；仅将 `playerData.completedCog10_abyssBattle` 改为 `true` 后重进房间，系统即判定战斗已清空并立即开启闸门。

| 卡点画面 | 地图位置 |
| :---: | :---: |
| <img src="./assets/cog10-black-thread-bug.jpg" width="380" alt="机枢核心闸门锁死卡点" /> | <img src="./assets/cog10-map-location.png" width="260" alt="地图位置" /> |

## 2. 使用方法（需 Node.js 16+，零依赖）

> 修改前请先**完全关闭游戏**；脚本会自动备份原 `.dat` 并在写后校验。重进游戏若弹 Steam 云冲突，选**本地文件**。

```bash
# 修复第三幕 Cog_10_Destroyed 闸门锁死不刷怪 Bug（将 completedCog10_abyssBattle 设为 true）
node scripts/silksong-save.js fix-cog10 "path/to/user1.dat"

# 只读查漏：面具碎片(20) / 灵丝轴碎片(18) / 丝之心(3) / Cog10 状态诊断
node scripts/silksong-save.js inspect "path/to/user1.dat"

# 只读解密导出 JSON
node scripts/silksong-save.js decrypt "path/to/user1.dat" out.json
```

**Windows Steam 默认存档路径**：

```text
%USERPROFILE%\AppData\LocalLow\Team Cherry\Hollow Knight Silksong\<SteamID>\user1.dat
```

## License

[MIT](./LICENSE)
