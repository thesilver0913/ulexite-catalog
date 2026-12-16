// node tools/build-dict.test.mjs で確認する（Mozc には繋がない）
import assert from "node:assert/strict";
import { collect, pick, fileText, FIRST_CHARS, HEADER } from "./build-dict.mjs";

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

// テキスト：見出し＋1行1読み。読みで IndexOf して引ける
const text = fileText(pick(best).get("さ"));
assert.equal(text, `${HEADER}\nさぎょう\t作業\nさぎょうよう\t作業用\nさくら\t桜\n`);
const at = text.indexOf("\nさくら\t");
assert.equal(text.slice(at + 1, text.indexOf("\n", at + 1)).split("\t")[1], "桜");
assert.equal(text.indexOf("\nさぎょ\t"), -1, "頭だけでは完全一致にならない");
assert.equal(fileText([]), `${HEADER}\n`, "空でも見出しだけ置く");

// 大きすぎたらコストの高い候補から落とす
const small = fileText(pick(many).get("か"), 40);
assert.ok(Buffer.byteLength(small) <= 40);
assert.equal(small.split("\n")[1].split("\t")[1], "漢0");
console.log("ok");
