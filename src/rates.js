// 両替用の為替レート（v1/feed/rates.json）。計算機アプリの両替機能が読む。
// データは Frankfurter API v2（https://api.frankfurter.dev/v2/rates?base=JPY。登録・APIキー不要、商用利用可）。
// 端末ごとに直接読みに行かず、共通サーバーが1日4回（6時間おき）確認し、中身が変わったときだけ書き出す。
import { publish } from "./github.js";

const FRANKFURTER_URL = "https://api.frankfurter.dev/v2/rates?base=JPY";
const UA = { "User-Agent": "ulexite-catalog (+https://github.com/thesilver0913/ulexite-catalog)" };
const CODE = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Frankfurter v2 の配列応答を v1/feed/rates.json の形に整える。有効な行がなければ例外。 */
export function buildRates(rows, now = Date.now()) {
  if (!Array.isArray(rows)) throw new Error("Frankfurter 応答が配列ではありません");
  const latest = new Map();
  let maxDate = "";
  for (const r of rows) {
    if (r?.base !== "JPY" || !CODE.test(r?.quote ?? "") || !DATE.test(r?.date ?? "")) continue;
    if (typeof r.rate !== "number" || !Number.isFinite(r.rate) || r.rate <= 0) continue;
    const prev = latest.get(r.quote);
    if (!prev || r.date >= prev.date) latest.set(r.quote, { date: r.date, rate: r.rate });
    if (r.date > maxDate) maxDate = r.date;
  }
  if (!latest.size) throw new Error("Frankfurter の有効なレートが 0 件です");
  latest.set("JPY", { date: maxDate, rate: 1 });
  const rates = {};
  for (const code of [...latest.keys()].sort()) rates[code] = latest.get(code).rate;
  return {
    version: 1,
    updated: Math.floor(now / 1000),
    date: maxDate,
    base: "JPY",
    source: "Frankfurter",
    rates,
  };
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const kvGet = async (env, key) => (await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first())?.value ?? null;
const kvSet = (env, key, value) => env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, String(value));

/** Frankfurter v2 から最新レートを取得して整える。 */
export async function fetchRates(now = Date.now()) {
  const res = await fetch(FRANKFURTER_URL, { headers: UA });
  if (!res.ok) throw new Error(`Frankfurter ${res.status}`);
  return buildRates(await res.json(), now);
}

/** 変わったときだけ v1/feed/rates.json を書き出す。 */
export async function runRates(env, { force = false } = {}) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
  const table = await fetchRates();
  const hash = await sha256(JSON.stringify({ ...table, updated: 0 }));
  if (!force && hash === await kvGet(env, "rates.hash")) return { ok: true, changed: false, date: table.date };
  await publish(env, { "v1/feed/rates.json": JSON.stringify(table) }, "為替レートを更新");
  await kvSet(env, "rates.hash", hash).run();
  return { ok: true, changed: true, updated: table.updated, date: table.date, currencies: Object.keys(table.rates).length };
}
