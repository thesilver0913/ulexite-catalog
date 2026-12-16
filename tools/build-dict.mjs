// かな漢字変換の辞書（docs/v1/dict/）を Mozc の辞書（dictionary_oss）から作る。
// node tools/build-dict.mjs   … 元の辞書は tools/.dict-cache/ に取っておき、2回目からは読み直さない
// 辞書の版を上げるときは MOZC_COMMIT を新しいコミットにして作り直す。毎日の Cron では作らない。
//
// 決まり（docs/CHANGES.md 2026-12-16）
// - 読みの最初の1文字（ひらがな）ごとに1ファイル。名前は文字のコード（3042.txt＝「あ」）。ひらがなの全部の文字の分を、空でも置く
// - 1ファイル：1行目が見出し「#ulexite-dict 1」、2行目から1行1読み「読み<TAB>候補<TAB>候補…」、最後も改行。読みの順。候補はよく使う順（Mozc のコストの低い順）に最大8個
//   （2026-12-17 に JSON から変えた。テレビは読み解かずに文字列のまま IndexOf("\n" + 読み + "\t") で探す。予測は IndexOf("\n" + 頭) から頭が合う行を読む）
// - 全体で10万語前後、1ファイル 200KB 以内
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MOZC_COMMIT = "63b631a422b8fffb37cfd409720c6056e053f784"; // 2026-12-15
const DICT_VERSION = "2026.12.16";
const MAX_WORDS = 100000;
const MAX_CANDIDATES = 8;
const MAX_FILE_BYTES = 200 * 1024;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cache = join(root, "tools", ".dict-cache");
const out = join(root, "docs", "v1", "dict");

// ひらがな（ぁ U+3041 〜 ゖ U+3096）。読みの最初の文字はこのどれか
export const FIRST_CHARS = Array.from({ length: 0x3096 - 0x3041 + 1 }, (_, i) => String.fromCharCode(0x3041 + i));
const code = (ch) => ch.codePointAt(0).toString(16);

const isReading = (s) => /^[\u3041-\u3096ー]+$/u.test(s) && s[0] !== "ー";
// 候補に使える文字：文字（漢字・かな・英字など）・数字と、々 〆 ー ヶ・。記号・空白・< & などは入れない
const isCandidate = (s) => /^[\p{L}\p{N}々〆ーヶ]+$/u.test(s) && !/[<>&"'\\]/.test(s);
const toKatakana = (s) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/** Mozc の辞書の行（読み・左ID・右ID・コスト・表記）の並びから、読み → [{ s, cost }] を作る。 */
export function collect(lines) {
  const best = new Map(); // "読み\t表記" → いちばん低いコスト
  for (const line of lines) {
    const [reading, , , cost, surface] = line.split("\t");
    if (!surface || !isReading(reading) || !isCandidate(surface)) continue;
    if (surface === reading || surface === toKatakana(reading)) continue; // ひらがな・カタカナのままはテレビ側で出せるので入れない
    const key = `${reading}\t${surface}`;
    const c = Number(cost);
    if (!(best.get(key) <= c)) best.set(key, c);
  }
  return best;
}

/** コストの低い順に maxWords 語まで選び、読みごとに最大 MAX_CANDIDATES 個に。最初の文字 → [[読み, [候補…]]…]（読みの順）。 */
export function pick(best, maxWords = MAX_WORDS) {
  const all = [...best].map(([k, cost]) => { const [r, s] = k.split("\t"); return { r, s, cost }; })
    .sort((a, b) => a.cost - b.cost || (a.r < b.r ? -1 : a.r > b.r ? 1 : 0));
  const byReading = new Map();
  let words = 0;
  for (const w of all) {
    if (words >= maxWords) break;
    const list = byReading.get(w.r) ?? [];
    if (list.length >= MAX_CANDIDATES) continue;
    list.push(w);
    byReading.set(w.r, list);
    words++;
  }
  const files = new Map(FIRST_CHARS.map((c) => [c, []]));
  for (const [r, list] of byReading) files.get(r[0])?.push([r, list]);
  for (const entries of files.values()) entries.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return files;
}

export const HEADER = "#ulexite-dict 1";

/** 1ファイルのテキスト。200KB を超えたら、コストのいちばん高い候補から落とす。 */
export function fileText(entries, maxBytes = MAX_FILE_BYTES) {
  const text = () => [HEADER, ...entries.map(([r, list]) => [r, ...list.map((w) => w.s)].join("\t"))].join("\n") + "\n";
  let json = text();
  while (Buffer.byteLength(json) > maxBytes) {
    // ponytail: 1語ずつ落として作り直す（遅いが一度きりの道具）。大きく超えるなら先にまとめて落とす
    let worst = null;
    for (const e of entries) for (const w of e[1]) if (!worst || w.cost > worst.w.cost) worst = { e, w };
    worst.e[1].splice(worst.e[1].indexOf(worst.w), 1);
    if (!worst.e[1].length) entries.splice(entries.indexOf(worst.e), 1);
    json = text();
  }
  return json;
}

async function source(i) {
  const name = `dictionary0${i}.txt`;
  const file = join(cache, `${MOZC_COMMIT.slice(0, 12)}-${name}`);
  if (!existsSync(file)) {
    const res = await fetch(`https://raw.githubusercontent.com/google/mozc/${MOZC_COMMIT}/src/data/dictionary_oss/${name}`);
    if (!res.ok) throw new Error(`${name} ${res.status}`);
    await mkdir(cache, { recursive: true });
    await writeFile(file, await res.text());
  }
  return readFile(file, "utf8");
}

async function license() {
  const get = async (path) => {
    const res = await fetch(`https://raw.githubusercontent.com/google/mozc/${MOZC_COMMIT}/${path}`);
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return res.text();
  };
  const [mozc, readme] = await Promise.all([get("LICENSE"), get("src/data/dictionary_oss/README.txt")]);
  return [
    "Ulexite TV かな漢字変換の辞書 / Kana-kanji conversion dictionary for Ulexite TV",
    "",
    `Mozc の辞書（dictionary_oss、コミット ${MOZC_COMMIT}）から、Ulexite が語を選び並べ替えて作ったもの。`,
    `Selected and reordered by Ulexite from the Mozc dictionary (dictionary_oss, commit ${MOZC_COMMIT}).`,
    "https://github.com/google/mozc",
    "",
    "===============================================================================",
    "Mozc (LICENSE)",
    "===============================================================================",
    mozc.trim(),
    "",
    "===============================================================================",
    "Mozc dictionary_oss (src/data/dictionary_oss/README.txt)",
    "===============================================================================",
    readme.trim(),
    "",
  ].join("\n");
}

async function main() {
  const lines = [];
  for (let i = 0; i < 10; i++) for (const l of (await source(i)).split("\n")) lines.push(l);
  const files = pick(collect(lines));
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  let words = 0, readings = 0, biggest = 0;
  for (const [ch, entries] of files) {
    const json = fileText(entries);
    await writeFile(join(out, `${code(ch)}.txt`), json);
    biggest = Math.max(biggest, Buffer.byteLength(json));
    readings += entries.length;
    for (const [, list] of entries) words += list.length;
  }
  const index = {
    version: 1,
    dictVersion: DICT_VERSION,
    words, readings,
    format: "tsv", // 1行目は見出し、2行目から「読み<TAB>候補…」
    ext: "txt",
    files: FIRST_CHARS.map(code), // ファイルのコード（<コード>.txt）。あとから増やさない
    maxCandidates: MAX_CANDIDATES,
    source: { name: "Mozc dictionary_oss", url: "https://github.com/google/mozc", commit: MOZC_COMMIT },
    license: "LICENSE",
  };
  await writeFile(join(out, "index.json"), JSON.stringify(index, null, 2) + "\n");
  await writeFile(join(out, "LICENSE"), await license());
  console.log(`語 ${words}・読み ${readings}・ファイル ${files.size}・いちばん大きいファイル ${Math.round(biggest / 1024)}KB`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
