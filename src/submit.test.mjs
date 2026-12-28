// node src/submit.test.mjs で確認する（Cloudflare には繋がない。D1 は node:sqlite、KV は偽物）
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { validateSubmission, handleSubmit, saveSubmission, cleanupSubmissions } from "./submit.js";

const SITE = "https://thesilver0913.github.io";
const good = {
  kind: "new", appId: "hitokoto", packageName: "com.example.hitokoto", version: "1.0.0",
  zipUrl: "https://example.com/a.zip", feeds: ["https://example.com/a.json", "https://example.com/b.json"],
  quest: "unverified", contact: "@example", note: "", website: "", rights: true, consent: true,
};
const ok = (patch) => validateSubmission({ ...good, ...patch }).ok;

assert.ok(ok({}));
assert.ok(ok({ feeds: [] }), "feed は空でもよい");
for (const [why, patch] of Object.entries({
  種類: { kind: "x" }, 大文字のID: { appId: "Hito" }, 長いID: { appId: "a".repeat(33) },
  公式の名前: { packageName: "vrc.ulexite.app.x" }, 短い名前: { packageName: "ab" },
  版: { version: "1.0" }, 長い版: { version: "1.0." + "1".repeat(20) },
  http: { zipUrl: "http://example.com/a.zip" }, 長いURL: { zipUrl: "https://example.com/" + "a".repeat(500) },
  feedの形: { feeds: "https://example.com" }, feedのhttp: { feeds: ["http://example.com"] },
  feedの合計: { feeds: Array(5).fill("https://example.com/" + "a".repeat(450)) },
  Quest: { quest: "check" }, 連絡先なし: { contact: " " }, 長い連絡先: { contact: "a".repeat(201) },
  長い補足: { note: "あ".repeat(2001) }, 権利: { rights: "true" }, 同意: { consent: false },
})) assert.equal(ok(patch), false, why);
assert.equal(validateSubmission(null).ok, false);

function fakeEnv() {
  const db = new DatabaseSync(":memory:"), kv = new Map();
  return {
    db, kv,
    DB: { prepare: (sql) => {
      let args = [];
      const st = { bind: (...a) => { args = a; return st; }, run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) };
      return st;
    } },
    CONTACT_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } },
    CONTACT_SALT: "test-salt",
  };
}
const post = (body) => new Request("https://x/v1/submit-app", {
  method: "POST", headers: { "content-type": "application/json", Origin: SITE, "CF-Connecting-IP": "203.0.113.9" },
  body: typeof body === "string" ? body : JSON.stringify(body),
});
const rows = (e) => e.db.prepare("SELECT * FROM app_submissions").all();

{
  const e = fakeEnv();
  const pre = await handleSubmit(new Request("https://x/v1/submit-app", { method: "OPTIONS", headers: { Origin: SITE } }), e);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), SITE);
  assert.equal((await handleSubmit(new Request("https://x/v1/submit-app"), e)).status, 405);
  assert.equal((await handleSubmit(post("{"), e)).status, 400);
  assert.equal((await handleSubmit(post({ ...good, website: "x" }), e)).status, 200, "honeypot は送れたことにする");

  const res = await handleSubmit(post(good), e);
  assert.deepEqual(await res.json(), { ok: true });
  const [row, ...rest] = rows(e);
  assert.equal(rest.length, 0, "honeypot は保存しない");
  assert.equal(row.app_id, "hitokoto");
  assert.equal(row.feeds, good.feeds.join("\n"));
  assert.equal(row.status, "new");
  assert.ok([...e.kv.keys()].every((k) => k.startsWith("submit:")), "レートは不具合の報告と分ける");

  for (let i = 0; i < 4; i++) assert.equal((await handleSubmit(post(good), e)).status, 200);
  assert.equal((await handleSubmit(post(good), e)).status, 429, "1時間に5件を超えたら 429");
}
{
  const e = fakeEnv(), now = Date.parse("2026-12-28T00:00:00Z"), v = validateSubmission(good).value;
  await saveSubmission(e, v, now);
  await saveSubmission(e, v, now - 400 * 86400e3);
  assert.equal((await cleanupSubmissions(e, now)).deleted, 1, "1年より前だけ消す");
  assert.equal(rows(e).length, 1);
}
console.log("ok");
