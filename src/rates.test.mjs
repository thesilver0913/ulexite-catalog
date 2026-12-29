// node src/rates.test.mjs で確認する（Frankfurter には繋がない）
import assert from "node:assert/strict";
import { buildRates, runRates } from "./rates.js";

// 正常な配列応答 → 通貨コード昇順・JPY: 1 付与・最新日付採用・不正行の除外
const sample = [
  { date: "2026-12-28", base: "JPY", quote: "USD", rate: 0.0063 },
  { date: "2026-12-29", base: "JPY", quote: "USD", rate: 0.0065 },
  { date: "2026-12-29", base: "JPY", quote: "EUR", rate: 0.0060 },
  { date: "2026-12-29", base: "JPY", quote: "KRW", rate: 9.12 },
  // 不正な行（除外される）
  { date: "2026-12-29", base: "USD", quote: "GBP", rate: 0.79 },
  { date: "2026-12-29", base: "JPY", quote: "bad", rate: 1.2 },
  { date: "2026-12-29", base: "JPY", quote: "GBP", rate: 0 },
  { date: "2026-12-29", base: "JPY", quote: "CAD", rate: -1 },
  { date: "2026-12-29", base: "JPY", quote: "CHF", rate: NaN },
  { date: "bad-date", base: "JPY", quote: "AUD", rate: 0.01 },
];

const out = buildRates(sample, 1766999999000);
assert.equal(out.version, 1);
assert.equal(out.updated, 1766999999);
assert.equal(out.date, "2026-12-29");
assert.equal(out.base, "JPY");
assert.equal(out.source, "Frankfurter");
assert.deepEqual(Object.keys(out.rates), ["EUR", "JPY", "KRW", "USD"]);
assert.equal(out.rates.JPY, 1);
assert.equal(out.rates.USD, 0.0065);
assert.equal(out.rates.EUR, 0.0060);
assert.equal(out.rates.KRW, 9.12);

// 異常系：非配列・有効行 0 件
assert.throws(() => buildRates(null));
assert.throws(() => buildRates({}));
assert.throws(() => buildRates([]));
assert.throws(() => buildRates([{ date: "2026-12-29", base: "USD", quote: "EUR", rate: 0.9 }]));

// runRates のハッシュ判定（変化なしは skip、force と変化ありは publish）
const kv = new Map();
const published = [];
const mockDb = {
  prepare(sql) {
    return {
      _args: [],
      bind(...args) { this._args = args; return this; },
      async run() {
        if (sql.includes("INSERT INTO kv")) kv.set(this._args[0], this._args[1]);
        return { success: true };
      },
      async first() {
        if (sql.includes("SELECT value FROM kv")) {
          const v = kv.get(this._args[0]);
          return v === undefined ? null : { value: v };
        }
        return null;
      },
    };
  },
};

const origFetch = globalThis.fetch;
let currentRows = [
  { date: "2026-12-29", base: "JPY", quote: "USD", rate: 0.0065 },
  { date: "2026-12-29", base: "JPY", quote: "EUR", rate: 0.0060 },
];
globalThis.fetch = async (url) => {
  if (String(url).startsWith("https://api.frankfurter.dev/")) {
    return new Response(JSON.stringify(currentRows), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (String(url).startsWith("https://api.github.com/")) {
    const u = String(url);
    if (u.includes("/git/ref/")) return new Response("not found", { status: 404 });
    if (u.includes("/git/blobs")) return Response.json({ sha: "blobsha" });
    if (u.includes("/git/trees")) return Response.json({ sha: "treesha" });
    if (u.includes("/git/commits")) return Response.json({ sha: "commitsha" });
    if (u.includes("/git/refs")) { published.push(u); return Response.json({ ok: true }); }
  }
  throw new Error("unexpected fetch: " + url);
};

try {
  const env = { DB: mockDb, GITHUB_TOKEN: "ghp_test", GITHUB_REPO: "o/r", PAGES_BRANCH: "pages" };
  const r1 = await runRates(env);
  assert.equal(r1.ok, true);
  assert.equal(r1.changed, true);
  assert.equal(r1.currencies, 3);
  assert.equal(published.length, 1);

  const r2 = await runRates(env);
  assert.equal(r2.changed, false);
  assert.equal(published.length, 1, "変化なしなら書き出さない");

  const r3 = await runRates(env, { force: true });
  assert.equal(r3.changed, true);
  assert.equal(published.length, 2, "force なら書き出す");

  currentRows = [
    { date: "2026-12-30", base: "JPY", quote: "USD", rate: 0.0066 },
    { date: "2026-12-30", base: "JPY", quote: "EUR", rate: 0.0060 },
  ];
  const r4 = await runRates(env);
  assert.equal(r4.changed, true);
  assert.equal(r4.date, "2026-12-30");
  assert.equal(published.length, 3, "レートが変わったら書き出す");
} finally {
  globalThis.fetch = origFetch;
}

console.log("ok");
