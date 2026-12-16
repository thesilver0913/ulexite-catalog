// node tools/build-dict.test.mjs で確認する（Mozc には繋がない）
import assert from "node:assert/strict";
import { collect, pick, fileJson, FIRST_CHARS } from "./build-dict.mjs";

const best = collect([
  "さぎょう\t1\t1\t3000\t作業",
  "さぎょう\t2\t2\t2500\t作業", // 同じ表記はいちばん低いコスト
  "さぎょうよう\t1\t1\t4000\t作業用",
  "さくら\t1\t1\t5000\t桜",
  "さくら\t1\t1\t5100\tさくら", // ひらがなのまま → 入れない
  "さくら\t1\t1\t5200\tサクラ", // カタカナのまま → 入れない
  "さくら\t1\t1\t5300\t<桜>",   // 記号 → 入れない
  "サクラ\t1\t1\t100\t桜",      // 読みがひらがなでない → 入れない
  "ーあ\t1\t1\t100\t亜",        // ー で始まる → 入れない
]);
assert.equal(best.get("さぎょう\t作業"), 2500);
assert.equal(best.size, 3);

const files = pick(best);
assert.equal(files.size, FIRST_CHARS.length, "全部の文字の分を作る");
assert.equal(FIRST_CHARS[0], "ぁ");
assert.equal(FIRST_CHARS.at(-1), "ゖ");
assert.deepEqual(files.get("さ").map(([r, l]) => [r, l.map((w) => w.s)]),
  [["さぎょう", ["作業"]], ["さぎょうよう", ["作業用"]], ["さくら", ["桜"]]], "読みの順");
assert.deepEqual(files.get("あ"), []);
assert.equal(pick(best, 1).get("さ").length, 1, "コストの低い順に上限まで");

// 候補はコストの低い順に最大8個
const many = collect(Array.from({ length: 10 }, (_, i) => `かんじ\t1\t1\t${1000 + i}\t漢${i}`));
assert.deepEqual(pick(many).get("か")[0][1].map((w) => w.s), ["漢0", "漢1", "漢2", "漢3", "漢4", "漢5", "漢6", "漢7"]);

// 大きすぎたらコストの高い候補から落とす
const entries = pick(many).get("か");
const json = fileJson(entries, 60);
assert.ok(Buffer.byteLength(json) <= 60);
assert.deepEqual(JSON.parse(json).entries[0][1][0], "漢0");
assert.equal(JSON.parse(json).version, 1);
console.log("ok");
