#!/usr/bin/env node
/**
 * Hollow Knight: Silksong 存档解析与冷门死锁 Bug 修复工具（零依赖 Node.js）
 *
 * 支持功能：
 *   1. inspect <save.dat>           查漏面具碎片 (20)、灵丝轴碎片 (18)、丝之心 (3) 及第三幕 Cog10 状态诊断
 *   2. fix-cog10 <save.dat>         无损修复第三幕机枢核心 Cog_10_Destroyed 黑丝封门不刷怪死锁 Bug
 *   3. decrypt <save.dat> [out.json] 只读解密导出明文 JSON
 *
 * 安全保证：
 *   - 修改前自动在同目录生成带时间戳的 .bak 备份文件
 *   - 写入前执行加密往返自检，写入后重读全字段深度对比校验，异常自动回滚
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// Hollow Knight / Silksong 公开存档加密密钥与 BinaryFormatter 字符串标记
const SAVE_KEY = Buffer.from("UKu52ePUBwetZ9wNX88o54dnfKRu0T1l", "utf8");
const STRING_TOKEN = 0x06;

// 20 块面具碎片权威校验规则（已修正“暗蚀之心”任务键为 Destroy Thread Cores）
const MASK_SHARD_RULES = [
  { name: "骸底镇商店", area: "骸底镇", desc: "花费 300 念珠购买（第三幕移至蚀阶格林德尔处）", check: (pd) => !!pd.PurchasedBonebottomHeartPiece },
  { name: "圣歌盟地商店", area: "圣歌盟地", desc: "完成祈愿「商贾无踪」后花费 750 念珠购买", check: (pd) => !!pd.MerchantEnclaveShellFragment },
  { name: "暴怒兽蝇祈愿", area: "钟心镇", desc: "完成钟心镇祈愿「暴怒兽蝇」", check: (pd) => isQuestCompleted(pd, "Beastfly Hunt") },
  { name: "隐秘猎手祈愿", area: "钟心镇", desc: "第三幕完成钟心镇祈愿「隐秘猎手」", check: (pd) => isQuestCompleted(pd, "Ant Trapper") },
  { name: "竞速冠军祈愿", area: "飞毛腿洞窟", desc: "第三幕完成「纺络竞速冠军」第三轮赛跑", check: (pd) => isQuestCompleted(pd, "Sprintmaster Race") },
  { name: "暗蚀之心祈愿", area: "钟心镇", desc: "第三幕完成「暗蚀之心」（摧毁 12 处虚空团块）", check: (pd) => isQuestCompleted(pd, "Destroy Thread Cores") },
  { name: "沙噬虫道隐藏墙", area: "沙噬虫道", desc: "简单钥匙门下方易碎墙壁后方", scene: "Crawl_02", id: "Heart Piece" },
  { name: "深坞上通道", area: "深坞", desc: "髓骨洞窟与深坞之间的上方通道", scene: "Dock_08", id: "Heart Piece" },
  { name: "远野炸地板", area: "远野", desc: "远野织姬左上角区域，需飘泊者披风", scene: "Bone_East_20", id: "Heart Piece" },
  { name: "甲木林（壳木林）", area: "甲木林", desc: "钟道站右侧下劈花朵连跳挑战", scene: "Shellwood_14", id: "Heart Piece" },
  { name: "圣堡机枢核心", area: "机枢核心", desc: "机枢核心下半部分左侧通道尽头", scene: "Song_09", id: "Heart Piece" },
  { name: "低语书库", area: "低语书库", desc: "解开移动方块谜题（书库玻璃罐）", scene: "Library_05", id: "Heart Piece" },
  { name: "雪灵山左下角", area: "雪灵山", desc: "雪灵山左下角柱子内，需雪灵披风", scene: "Peak_04c", id: "Heart Piece" },
  { name: "远野东部岩浆挑战", area: "远野东部", desc: "骨头建筑内完成战斗与岩浆逃生", scene: "Bone_East_LavaChallenge", id: "Heart Piece (1)" },
  { name: "阿特拉织巢", area: "阿特拉织巢", desc: "中部隐藏区域右侧通道，需织忆弦针", scene: "Weave_05b", id: "Heart Piece" },
  { name: "蚀阶左下角", area: "蚀阶", desc: "蚀阶左下角向上通道，需蛛攀术 + 飞针冲刺 + 雪灵披风", scene: "Coral_19b", id: "Heart Piece" },
  { name: "火灵竹丛", area: "火灵竹丛", desc: "火灵竹丛最右侧通道尽头，需雪灵披风", scene: "Wisp_07", id: "Heart Piece" },
  { name: "罪石牢狱", area: "罪石牢狱", desc: "罪石牢狱右上角，需叛教之钥与雪灵披风", scene: "Slab_17", id: "Heart Piece" },
  { name: "腐汁泽右侧通道", area: "腐汁泽", desc: "腐汁泽右侧沼蛆跑酷通道尽头，需飞针冲刺", scene: "Shadow_13", id: "Heart Piece" },
  { name: "雪灵山冰晶脉窟", area: "雪灵山", desc: "第三幕冰晶脉窟顶端，需灵丝升腾", scene: "Peak_06", id: "Heart Piece" }
];

// 18 块灵丝轴碎片校验规则
const SPOOL_FRAGMENT_RULES = [
  { name: "钟心镇商店", area: "钟心镇", check: (pd) => !!pd.PurchasedBelltownSpoolSegment },
  { name: "圣歌盟地商店", area: "圣歌盟地", check: (pd) => !!pd.MerchantEnclaveSpoolPiece },
  { name: "蚀阶小偷商店", area: "蚀阶", check: (pd) => !!pd.purchasedGrindleSpoolPiece },
  { name: "跳蚤旅团赠予", area: "蚀阶", check: (pd) => !!pd.MetCaravanTroupeLeaderJudge },
  { name: "谢尔玛祈愿（愈伤良方）", area: "白愈厅", check: (pd) => isQuestCompleted(pd, "Save Sherma") },
  { name: "骸底镇上方隐藏墙", area: "骸底镇", scene: "Bone_11b", id: "Silk Spool" },
  { name: "深坞右下角", area: "深坞", scene: "Dock_03c", id: "Silk Spool" },
  { name: "深坞熔岩房左下", area: "深坞", scene: "Bone_East_13", id: "Silk Spool" },
  { name: "灰沼顶部气球机关", area: "灰沼", scene: "Greymoor_02", id: "Silk Spool" },
  { name: "罪石牢狱左侧", area: "罪石牢狱", scene: "Peak_01", id: "Silk Spool" },
  { name: "圣堡巨扉圣门顶端", area: "巨扉圣门", scene: "Song_19_entrance", id: "Silk Spool" },
  { name: "白愈厅电梯井正下方", area: "白愈厅", scene: "Ward_01", id: "Silk Spool" },
  { name: "圣堡机枢核心右下方", area: "机枢核心", scene: "Cog_07", id: "Silk Spool" },
  { name: "圣堡工厂右侧矿洞底", area: "圣堡工厂", scene: "Library_11b", id: "Silk Spool" },
  { name: "圣堡工厂中心", area: "圣堡工厂", scene: "Under_10", id: "Silk Spool" },
  { name: "高庭塔楼顶端", area: "高庭", scene: "Hang_03_top", id: "Silk Spool" },
  { name: "忆廊左侧翠庭区", area: "忆廊", scene: "Arborium_09", id: "Silk Spool" },
  { name: "阿特拉织巢垂直通道左", area: "阿特拉织巢", scene: "Weave_11", id: "Silk Spool" }
];

// 3 颗丝之心校验规则
const SILK_HEART_RULES = [
  { name: "髓骨洞窟 · 钟道兽", scene: "Memory_Silk_Heart_BellBeast", id: "glow_rim_Remasker" },
  { name: "白愈厅 · 失缚怨魂", scene: "Memory_Silk_Heart_WardBoss", id: "glow_rim_Remasker" },
  { name: "摇篮圣所 · 蕾丝", scene: "Memory_Silk_Heart_LaceTower", id: "glow_rim_Remasker" }
];

function isQuestCompleted(pd, questName) {
  return !!pd?.QuestCompletionData?.savedData?.find((q) => q.Name === questName)?.Data?.IsCompleted;
}

function read7bitEncodedInt(buf, offset) {
  let length = 0;
  let shift = 0;
  while (true) {
    const b = buf[offset++];
    length |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return { length, offset };
}

function write7bitEncodedInt(value) {
  const bytes = [];
  let v = value;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v & 0x7f);
  return Buffer.from(bytes);
}

/**
 * 解密 .dat 二进制存档，同时保留 BinaryFormatter 的 header 与 footer 用于无损回写
 */
function parseDat(buf) {
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === STRING_TOKEN) {
      const strlenOffset = i + 5;
      const { length, offset } = read7bitEncodedInt(buf, strlenOffset);
      const b64 = buf.slice(offset, offset + length).toString("utf8");
      const decipher = crypto.createDecipheriv("aes-256-ecb", SAVE_KEY, null);
      let dec = decipher.update(Buffer.from(b64, "base64"), undefined, "utf8");
      dec += decipher.final("utf8");
      return {
        json: JSON.parse(dec),
        meta: {
          header: buf.slice(0, strlenOffset),
          footer: buf.slice(offset + length)
        }
      };
    }
  }
  throw new Error("未找到有效的 BinaryFormatter 字符串标记 (0x06)，请确认文件是否为 Silksong 的 user*.dat 存档");
}

/**
 * 将 JSON 对象重新加密并封装回 Unity BinaryFormatter .dat 格式
 */
function packDat(jsonObj, meta) {
  const cipher = crypto.createCipheriv("aes-256-ecb", SAVE_KEY, null);
  const encBuf = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(jsonObj), "utf8")), cipher.final()]);
  const b64 = encBuf.toString("base64");
  return Buffer.concat([meta.header, write7bitEncodedInt(b64.length), Buffer.from(b64, "utf8"), meta.footer]);
}

function evaluateRules(rules, pd, bools) {
  const got = [];
  const missing = [];
  for (const r of rules) {
    let ok = false;
    let visited = false;
    if (r.check) {
      ok = r.check(pd);
    } else {
      const entry = bools.find((e) => e.SceneName === r.scene && e.ID === r.id);
      visited = !!entry;
      ok = !!(entry && entry.Value);
    }
    if (ok) got.push(r);
    else missing.push({ ...r, visited });
  }
  return { got, missing };
}

function cmdInspect(filePath) {
  const { json } = parseDat(fs.readFileSync(filePath));
  const pd = json.playerData || {};
  const bools = json.sceneData?.persistentBools?.serializedList || [];

  const expectedMasks = (pd.maxHealthBase - 5) * 4 + (pd.heartPieces || 0);
  const expectedSpools = (pd.silkMax - 9) * 2 + (pd.silkSpoolParts || 0);
  const maskRes = evaluateRules(MASK_SHARD_RULES, pd, bools);
  const spoolRes = evaluateRules(SPOOL_FRAGMENT_RULES, pd, bools);
  const heartRes = evaluateRules(SILK_HEART_RULES, pd, bools);

  console.log("=== 存档基础信息 ===");
  console.log(`文件: ${path.basename(filePath)} | 版本: ${pd.version || "未知"} | 游玩时长: ${((pd.playTime || 0) / 3600).toFixed(2)}h | 完成度: ${pd.completionPercentage ?? "?"}%`);
  console.log(`念珠: ${pd.geo ?? 0} | 甲壳碎片: ${pd.ShellShards ?? 0} | 重生点: ${pd.respawnScene || "未知"}`);

  console.log(`\n=== 面具碎片 (${maskRes.got.length}/20, 存档账面: ${expectedMasks}/20, 对账一致: ${maskRes.got.length === expectedMasks}) ===`);
  if (maskRes.missing.length === 0) {
    console.log("  全部 20 块面具碎片已收集完毕！");
  } else {
    maskRes.missing.forEach((m) => {
      const tag = m.visited ? "[曾进过该房但未拾取]" : "[未获取]";
      console.log(`  - [${m.area}] ${m.name} ${tag} :: ${m.desc}`);
    });
  }

  console.log(`\n=== 灵丝轴碎片 (${spoolRes.got.length}/18, 存档账面: ${expectedSpools}/18, 对账一致: ${spoolRes.got.length === expectedSpools}) ===`);
  if (spoolRes.missing.length === 0) {
    console.log("  全部 18 块灵丝轴碎片已收集完毕！");
  } else {
    spoolRes.missing.forEach((s) => {
      const tag = s.visited ? "[曾进过该房但未拾取]" : "[未获取]";
      console.log(`  - [${s.area}] ${s.name} ${tag}`);
    });
  }

  console.log(`\n=== 丝之心 (${heartRes.got.length}/3, silkRegenMax=${pd.silkRegenMax ?? 0}) ===`);
  if (heartRes.missing.length === 0) {
    console.log("  全部 3 颗丝之心已收集完毕！");
  } else {
    heartRes.missing.forEach((h) => console.log(`  - 缺失: ${h.name}`));
  }

  // 第三幕 Cog_10_Destroyed 黑丝封门 Bug 专项诊断
  const cog10Hatch = bools.find((b) => b.SceneName === "Cog_10_Destroyed" && b.ID === "Pipe_Vent_Hatch Broken");
  console.log("\n=== 第三幕机枢核心 Cog_10_Destroyed 状态诊断 ===");
  console.log(`  blackThreadWorld (第三幕): ${!!pd.blackThreadWorld}`);
  console.log(`  hasSuperJump (灵丝升腾):   ${!!pd.hasSuperJump}`);
  console.log(`  completedCog10_abyssBattle: ${pd.completedCog10_abyssBattle}`);
  console.log(`  Pipe_Vent_Hatch Broken:     ${cog10Hatch ? cog10Hatch.Value : "未加载该房间"}`);
  if (pd.blackThreadWorld && pd.hasSuperJump && pd.completedCog10_abyssBattle === false && cog10Hatch) {
    console.log("  [提示] 检测到你已进入过 Cog_10_Destroyed 且 completedCog10_abyssBattle 为 false；若遇到头顶黑丝封门且不刷怪，可运行 fix-cog10 修复。");
  }
}

function cmdFixCog10(filePath) {
  const origBuf = fs.readFileSync(filePath);
  const parsed = parseDat(origBuf);
  const oldVal = parsed.json.playerData?.completedCog10_abyssBattle;

  if (oldVal === true) {
    console.log("当前存档的 completedCog10_abyssBattle 已经是 true，无需修改。");
    return;
  }

  // 1. 写入前往返自检
  const roundTrip = parseDat(packDat(parsed.json, parsed.meta));
  if (JSON.stringify(roundTrip.json) !== JSON.stringify(parsed.json)) {
    throw new Error("加密往返自检失败，已中止操作，未修改原文件。");
  }

  // 2. 自动备份原文件
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = `${filePath}.${stamp}.bak`;
  fs.writeFileSync(backupPath, origBuf);
  console.log(`已创建原存档备份: ${backupPath}`);

  // 3. 精准修改 completedCog10_abyssBattle -> true
  parsed.json.playerData.completedCog10_abyssBattle = true;
  fs.writeFileSync(filePath, packDat(parsed.json, parsed.meta));

  // 4. 写后重读深度校验，失败自动回滚
  const verified = parseDat(fs.readFileSync(filePath));
  const expected = parseDat(origBuf).json;
  expected.playerData.completedCog10_abyssBattle = true;
  if (JSON.stringify(verified.json) !== JSON.stringify(expected)) {
    fs.writeFileSync(filePath, origBuf);
    throw new Error("写后深度校验不一致，已自动回滚原存档！");
  }

  console.log(`修复成功！completedCog10_abyssBattle: ${oldVal} -> true（其余全字段零改动）`);
}

function cmdDecrypt(filePath, outPath) {
  const { json } = parseDat(fs.readFileSync(filePath));
  const target = outPath || `${filePath}.json`;
  fs.writeFileSync(target, JSON.stringify(json, null, 2), "utf8");
  console.log(`已只读解密并导出至: ${target}`);
}

function printHelp() {
  console.log(`用法:
  node scripts/silksong-save.js inspect <user1.dat>            查漏面具碎片、灵丝轴、丝之心并诊断 Cog10 状态
  node scripts/silksong-save.js fix-cog10 <user1.dat>          修复第三幕机枢核心黑丝封门不刷怪死锁 Bug（自动备份）
  node scripts/silksong-save.js decrypt <user1.dat> [out.json] 只读解密导出明文 JSON`);
}

function main() {
  const [cmd, filePath, extra] = process.argv.slice(2);
  if (!cmd || !filePath) {
    printHelp();
    process.exit(cmd ? 1 : 0);
  }
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`错误: 找不到存档文件 ${absPath}`);
    process.exit(1);
  }
  if (cmd === "inspect") cmdInspect(absPath);
  else if (cmd === "fix-cog10") cmdFixCog10(absPath);
  else if (cmd === "decrypt") cmdDecrypt(absPath, extra ? path.resolve(extra) : null);
  else {
    console.error(`未知命令: ${cmd}`);
    printHelp();
    process.exit(1);
  }
}

main();
