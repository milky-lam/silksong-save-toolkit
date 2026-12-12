#!/usr/bin/env node
/**
 * Hollow Knight: Silksong 第三幕 Cog_10_Destroyed 闸门锁死不刷怪 Bug 修复脚本（零依赖 Node.js）
 *
 * 用法：
 *   node scripts/silksong-save.js check <user1.dat>   只读检查 completedCog10_abyssBattle 状态
 *   node scripts/silksong-save.js fix <user1.dat>     自动备份并将 completedCog10_abyssBattle 设为 true
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const SAVE_KEY = Buffer.from("UKu52ePUBwetZ9wNX88o54dnfKRu0T1l", "utf8");
const STRING_TOKEN = 0x06;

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

function packDat(jsonObj, meta) {
  const cipher = crypto.createCipheriv("aes-256-ecb", SAVE_KEY, null);
  const encBuf = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(jsonObj), "utf8")), cipher.final()]);
  const b64 = encBuf.toString("base64");
  return Buffer.concat([meta.header, write7bitEncodedInt(b64.length), Buffer.from(b64, "utf8"), meta.footer]);
}

function cmdCheck(filePath) {
  const { json } = parseDat(fs.readFileSync(filePath));
  const pd = json.playerData || {};
  const bools = json.sceneData?.persistentBools?.serializedList || [];
  const hatch = bools.find((b) => b.SceneName === "Cog_10_Destroyed" && b.ID === "Pipe_Vent_Hatch Broken");

  console.log(`文件: ${path.basename(filePath)} (版本 ${pd.version || "未知"})`);
  console.log(`  blackThreadWorld (第三幕):  ${!!pd.blackThreadWorld}`);
  console.log(`  hasSuperJump (灵丝升腾):    ${!!pd.hasSuperJump}`);
  console.log(`  completedCog10_abyssBattle: ${pd.completedCog10_abyssBattle}`);
  console.log(`  Pipe_Vent_Hatch Broken:     ${hatch ? hatch.Value : "未加载该房间"}`);

  if (pd.blackThreadWorld && pd.completedCog10_abyssBattle === false) {
    console.log("\n状态: completedCog10_abyssBattle 为 false；若在 Cog_10_Destroyed 遇到头顶金属闸门锁死且不刷怪，可运行 fix 修复。");
  } else if (pd.completedCog10_abyssBattle === true) {
    console.log("\n状态: completedCog10_abyssBattle 已为 true，闸门锁已解除。");
  }
}

function cmdFix(filePath) {
  const origBuf = fs.readFileSync(filePath);
  const parsed = parseDat(origBuf);
  const oldVal = parsed.json.playerData?.completedCog10_abyssBattle;

  if (oldVal === true) {
    console.log("completedCog10_abyssBattle 已经是 true，无需修改。");
    return;
  }

  // 写入前往返自检
  const roundTrip = parseDat(packDat(parsed.json, parsed.meta));
  if (JSON.stringify(roundTrip.json) !== JSON.stringify(parsed.json)) {
    throw new Error("加密往返自检失败，已中止操作，未修改原文件。");
  }

  // 自动备份
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = `${filePath}.${stamp}.bak`;
  fs.writeFileSync(backupPath, origBuf);
  console.log(`已备份原存档: ${backupPath}`);

  // 仅修改 completedCog10_abyssBattle -> true
  parsed.json.playerData.completedCog10_abyssBattle = true;
  fs.writeFileSync(filePath, packDat(parsed.json, parsed.meta));

  // 写后重读全字段深度校验，失败自动回滚
  const verified = parseDat(fs.readFileSync(filePath));
  const expected = parseDat(origBuf).json;
  expected.playerData.completedCog10_abyssBattle = true;
  if (JSON.stringify(verified.json) !== JSON.stringify(expected)) {
    fs.writeFileSync(filePath, origBuf);
    throw new Error("写后校验不一致，已自动回滚原存档！");
  }

  console.log(`修复成功！completedCog10_abyssBattle: ${oldVal} -> true（其余全字段零改动）`);
}

function main() {
  const [cmd, filePath] = process.argv.slice(2);
  if (!cmd || !filePath) {
    console.log("用法:\n  node scripts/silksong-save.js check <user1.dat>\n  node scripts/silksong-save.js fix <user1.dat>");
    process.exit(cmd ? 1 : 0);
  }
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`错误: 找不到文件 ${absPath}`);
    process.exit(1);
  }
  if (cmd === "check") cmdCheck(absPath);
  else if (cmd === "fix") cmdFix(absPath);
  else {
    console.error(`未知命令: ${cmd}`);
    process.exit(1);
  }
}

main();
