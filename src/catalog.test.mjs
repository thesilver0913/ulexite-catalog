// node src/catalog.test.mjs で確認する
import assert from "node:assert/strict";
import { buildCatalog, buildPool, buildSearch, parseDuration, isVideoId, toBase64 } from "./catalog.js";

assert.ok(isVideoId("dQw4w9WgXcQ"));
assert.ok(!isVideoId("short"));
assert.ok(!isVideoId("dQw4w9WgXc<"));

const catalog = buildCatalog([
  { key: "a", rows: [
    { id: "aaaaaaaaaaa", title: "タイトル\n改行", channel: "ch", live: 1 },
    { id: "bad id", title: "x", channel: "x", live: 0 },
  ] },
  { key: "b", rows: [
    { id: "aaaaaaaaaaa", title: "t", channel: "c", live: 0 },
    { id: "bbbbbbbbbbb", title: "t", channel: "c", live: 0 },
  ] },
], 100);
assert.equal(catalog.version, 1);
assert.equal(catalog.genres[0].videos.length, 1, "不正なIDは外す");
assert.equal(catalog.genres[0].videos[0].title, "タイトル 改行", "制御文字は空白に");
assert.equal(catalog.genres[0].videos[0].live, true);

assert.equal(buildCatalog([{ key: "c", rows: [{ id: "ccccccccccc", title: "🔴️LIVE‍", channel: "", live: 0 }] }], 1).genres[0].videos[0].title, "🔴LIVE", "見えない記号は外す");

const pool = buildPool(catalog, 10);
assert.deepEqual(pool.ids, ["aaaaaaaaaaa", "bbbbbbbbbbb"], "重複なし・出てきた順");
assert.equal(buildPool(catalog, 1).ids.length, 1);

const text = "日本語".repeat(20000);
assert.equal(Buffer.from(toBase64(text), "base64").toString("utf8"), text);
assert.deepEqual(buildPool(catalog, 10, ["ccccccccccc", "aaaaaaaaaaa", "bad"]).ids, ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"], "おすすめが先、検索の候補はあと");
assert.equal(catalog.genres[0].videos[0].dur, 0);
assert.equal(catalog.genres[0].videos[0].embed, true, "分からないときは埋め込めるとみなす");

assert.equal(parseDuration("PT1H2M3S"), 3723);
assert.equal(parseDuration("PT45S"), 45);
assert.equal(parseDuration("P1DT1M"), 86460);
assert.equal(parseDuration("P0D"), 0);
assert.equal(parseDuration(undefined), 0);

const search = buildSearch([
  { id: "aaaaaaaaaaa", title: "雨の音\t3時間", channel: "ch", dur: 10800, live: 0, embed: 0 },
  { id: "bad", title: "x", channel: "x", dur: 1, live: 0 },
  { id: "bbbbbbbbbbb", title: "配信", channel: "c", dur: 0, live: 1 },
], 123);
assert.equal(search, "#ulexite-videos 1 123\naaaaaaaaaaa\t雨の音 3時間\tch\t10800\t0\t0\nbbbbbbbbbbb\t配信\tc\t0\t1\t1\n", "タブは空白に・不正なIDは外す");
console.log("ok");
