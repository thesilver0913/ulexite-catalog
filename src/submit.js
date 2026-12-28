// アプリの掲載の申請フォーム（POST /v1/submit-app）。公式サイト（ulexite-site/apps/submit/）から送る。
// zip は URL だけを受け取り、ここからは取りに行かない。連絡先を受け取るので、不具合の報告とは表を分ける。
// 決まりは docs/CHANGES.md の 2026-12-22「アプリの掲載の申請ページ」。
import { corsHeaders, tooMany } from "./contact.js";

const KINDS = new Set(["new", "update"]);
const QUEST = new Set(["yes", "unverified", "no"]);
const MAX = { version: 20, zipUrl: 500, feeds: 2000, contact: 200, note: 2000 };
const KEEP_DAYS = 365; // 保存期間（1年）

const json = (body, status, headers) => new Response(JSON.stringify(body), { status, headers });
const text = (v) => (typeof v === "string" ? v.trim() : "");
const count = (s) => [...s].length;

function isHttps(s) {
  if (!/^https:\/\/\S+$/.test(s)) return false;
  try { return new URL(s).protocol === "https:"; } catch { return false; }
}

/** 送られてきた JSON を確かめる。外れたら { ok: false, error }。長すぎるものは切らずに断る（URL が途中で切れると審査できない）。 */
export function validateSubmission(data) {
  const no = (error) => ({ ok: false, error });
  if (!data || typeof data !== "object") return no("本文がありません");
  const v = {
    kind: text(data.kind), appId: text(data.appId), packageName: text(data.packageName), version: text(data.version),
    zipUrl: text(data.zipUrl), quest: text(data.quest), contact: text(data.contact), note: text(data.note),
  };
  if (!KINDS.has(v.kind)) return no("申請の種類を選んでください");
  if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(v.appId)) return no("アプリ ID は、英小文字・数字・「-」で32文字までにしてください");
  if (!/^[a-z0-9][a-z0-9.-]{2,63}$/.test(v.packageName)) return no("パッケージ名は、英小文字・数字・「.」「-」で3〜64文字にしてください");
  if (v.packageName.startsWith("vrc.ulexite.")) return no("vrc.ulexite. で始まるパッケージ名は使えません");
  if (v.version.length > MAX.version || !/^\d+\.\d+\.\d+$/.test(v.version)) return no("バージョンは「1.2.3」の形式にしてください");
  if (v.zipUrl.length > MAX.zipUrl || !isHttps(v.zipUrl)) return no(`zip の URL は、https:// で始まる${MAX.zipUrl}文字までの URL にしてください`);
  if (data.feeds !== undefined && !Array.isArray(data.feeds)) return no("feed の URL の形式が違います");
  const feeds = (data.feeds ?? []).map(text);
  if (!feeds.every(isHttps)) return no("feed の URL は、https:// で始まる URL にしてください");
  v.feeds = feeds.join("\n");
  if (v.feeds.length > MAX.feeds) return no(`feed の URL は、合計${MAX.feeds}文字までにしてください`);
  if (!QUEST.has(v.quest)) return no("Quest での確認を選んでください");
  if (!v.contact || count(v.contact) > MAX.contact) return no(`連絡先を${MAX.contact}文字までで入力してください`);
  if (count(v.note) > MAX.note) return no(`補足は${MAX.note}文字までにしてください`);
  if (data.rights !== true) return no("配布する権利があることを確認してください");
  if (data.consent !== true) return no("送信に同意してください");
  return { ok: true, value: v };
}

/** 保存の表（初回に作る。schema.sql と同じ形）。 */
async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS app_submissions (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, kind TEXT NOT NULL, app_id TEXT NOT NULL, " +
    "package_name TEXT NOT NULL, version TEXT NOT NULL, zip_url TEXT NOT NULL, feeds TEXT NOT NULL DEFAULT '', " +
    "quest TEXT NOT NULL, contact TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new')",
  ).run();
}

export async function saveSubmission(env, v, now = Date.now()) {
  await ensureTable(env);
  await env.DB.prepare(
    "INSERT INTO app_submissions (created_at, kind, app_id, package_name, version, zip_url, feeds, quest, contact, note) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(new Date(now).toISOString(), v.kind, v.appId, v.packageName, v.version, v.zipUrl, v.feeds, v.quest, v.contact, v.note).run();
}

/** 1年より古い申請を消す（Cron で1日1回）。 */
export async function cleanupSubmissions(env, now = Date.now()) {
  await ensureTable(env);
  const cutoff = new Date(now - KEEP_DAYS * 86400e3).toISOString();
  const res = await env.DB.prepare("DELETE FROM app_submissions WHERE created_at < ?").bind(cutoff).run();
  return { ok: true, deleted: res?.meta?.changes ?? null };
}

/** POST /v1/submit-app（OPTIONS も）。流れは contact.js の handleContact と同じ。 */
export async function handleSubmit(request, env) {
  const headers = {
    ...corsHeaders(request.headers.get("Origin") ?? ""),
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ ok: false, error: "POST で送ってください" }, 405, headers);

  let data;
  try { data = await request.json(); } catch { return json({ ok: false, error: "JSON が読めません" }, 400, headers); }
  if (text(data?.website)) return json({ ok: true }, 200, headers); // honeypot。送れたことにして捨てる

  if (await tooMany(env, request.headers.get("CF-Connecting-IP"), "submit:"))
    return json({ ok: false, error: "送信が続いています。時間をおいて、もう一度お試しください" }, 429, headers);

  const v = validateSubmission(data);
  if (!v.ok) return json(v, 400, headers);
  try {
    await saveSubmission(env, v.value);
  } catch (e) {
    console.log("submission save failed: " + e.message);
    return json({ ok: false, error: "保存できませんでした" }, 500, headers);
  }
  return json({ ok: true }, 200, headers);
}
