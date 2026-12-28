// 動画アプリの一覧。YouTube Data API で作り、/v1/videos/ に書き出す。

import { buildCatalog, buildPool, buildSearch, parseDuration, isVideoId } from "./catalog.js";
import { publish } from "./github.js";

// ジャンル。chart は地域別の人気動画（1回1ユニット）、search はキーワード検索（1回100ユニット）。
// 並びはワールド側のジャンルボタンの既定の並びと同じにしておく。
const GENRES = [
  { key: "popular_jp", chart: { regionCode: "JP" } },
  { key: "popular_en", chart: { regionCode: "US" } },
  { key: "music", chart: { regionCode: "JP", videoCategoryId: "10" } },
  { key: "gaming", chart: { regionCode: "JP", videoCategoryId: "20" } },
  { key: "vtuber", search: { q: "VTuber", order: "viewCount", recentDays: 14 } },
  { key: "work_bgm", search: { q: "作業用BGM", order: "relevance", videoDuration: "long" } },
  { key: "ambient", search: { q: "自然音 環境音", order: "relevance", videoDuration: "long" } },
  { key: "rain", search: { q: "雨の音", order: "relevance", videoDuration: "long" } },
];

const API = "https://www.googleapis.com/youtube/v3";
const KEEP_DAYS = 60;       // 一覧から外れた動画も、この日数までは候補に残す（検索と古いワールドのため）
const PER_GENRE = 100;      // ジャンルごとに配る件数
const REFRESH_PER_GENRE = 120; // 書き出しの前に取り直す件数（配る件数＋消えた動画の穴埋め）。8ジャンルで最大 960 本＝ API 20回
const REFRESH_BATCH = 25;   // 毎時の取り直しで API を呼ぶ回数（1回50本）。共通の feed と同じ実行で外への読み込み50件に収める
const STALE_DAYS = 25;      // これより取り直していない動画は消す（API のデータを30日より古くしない）
const POOL_MAX = 10000;     // 焼き込み用の一覧の上限（エディタ側にも上限がある）

export async function runVideos(env) {
  const now = Math.floor(Date.now() / 1000);
  const report = { genres: {}, removed: 0 };

  // 1. ジャンルごとに今の一覧を取って順位を記録する（失敗したジャンルは前回までの記録を使う）
  for (const genre of GENRES) {
    try {
      const ids = genre.chart ? await fetchChart(env, genre.chart) : await fetchSearch(env, genre.search, now);
      const stmt = env.DB.prepare(
        "INSERT INTO ranks (genre, id, rank, seen) VALUES (?1, ?2, ?3, ?4) " +
        "ON CONFLICT (genre, id) DO UPDATE SET rank = excluded.rank, seen = excluded.seen");
      if (ids.length) await env.DB.batch(ids.map((id, i) => stmt.bind(genre.key, id, i, now)));
      report.genres[genre.key] = ids.length;
    } catch (e) {
      report.genres[genre.key] = `error: ${e.message}`;
    }
  }
  await env.DB.prepare("DELETE FROM ranks WHERE seen < ?1").bind(now - KEEP_DAYS * 86400).run();

  // 2. 配る候補（ジャンルごとの上位）を取り直す。ほかの候補は毎時の runVideosRefresh が順番に取り直す
  // 候補の全部（数千本）をここで取り直すと、外への読み込み（1回50件まで）を超えて書き出しまで届かない（2026-10-22〜12-17 に止まっていた）
  const ids = [];
  for (const genre of GENRES) {
    const { results } = await env.DB.prepare(
      "SELECT id FROM ranks WHERE genre = ?1 ORDER BY seen DESC, rank ASC LIMIT ?2").bind(genre.key, REFRESH_PER_GENRE).all();
    for (const r of results) if (!ids.includes(r.id)) ids.push(r.id);
  }
  report.removed = await refresh(env, ids, now);
  await env.DB.prepare("DELETE FROM videos WHERE id NOT IN (SELECT id FROM ranks) OR refreshed < ?1").bind(now - STALE_DAYS * 86400).run();

  // 3. JSON を作って GitHub に書き出す
  const genres = [];
  for (const genre of GENRES) {
    const { results } = await env.DB.prepare(
      "SELECT r.id, v.title, v.channel, v.live, v.dur, v.embed FROM ranks r JOIN videos v ON v.id = r.id " +
      "WHERE r.genre = ?1 ORDER BY r.seen DESC, r.rank ASC LIMIT ?2").bind(genre.key, PER_GENRE).all();
    genres.push({ key: genre.key, rows: results });
  }
  // 検索用：取り直してある候補の全部。最近まで一覧に出ていた順、同じなら順位の高い順
  const { results: all } = await env.DB.prepare(
    "SELECT v.id, v.title, v.channel, v.live, v.dur, v.embed FROM videos v JOIN " +
    "(SELECT id, MAX(seen) seen, MIN(rank) best FROM ranks GROUP BY id) r ON r.id = v.id " +
    "ORDER BY r.seen DESC, r.best ASC").all();
  const catalog = buildCatalog(genres, now);
  await publish(env, {
    "v1/videos/catalog.json": JSON.stringify(catalog),
    "v1/videos/pool.json": JSON.stringify(buildPool(catalog, POOL_MAX, all.map((r) => r.id))),
    "v1/videos/search.txt": buildSearch(all, now),
  }, "update videos");
  report.updated = now;
  report.search = all.length;
  return report;
}

/** 毎時：候補のうち取り直しがいちばん古いもの（まだ取っていないものが先）を REFRESH_BATCH 回分取り直す。書き出しはしない。 */
export async function runVideosRefresh(env) {
  const now = Math.floor(Date.now() / 1000);
  const { results } = await env.DB.prepare(
    "SELECT r.id FROM (SELECT DISTINCT id FROM ranks) r LEFT JOIN videos v ON v.id = r.id " +
    "ORDER BY COALESCE(v.refreshed, 0) ASC LIMIT ?1").bind(REFRESH_BATCH * 50).all();
  const removed = await refresh(env, results.map((r) => r.id), now);
  return { refreshed: results.length, removed };
}

/** ids のタイトル・チャンネル・ライブか・長さを取り直す。消えた・非公開・配信予定の動画は候補から外す。外した数を返す。 */
async function refresh(env, ids, now) {
  const removed = [];
  const upsert = env.DB.prepare(
    "INSERT INTO videos (id, title, channel, live, dur, embed, refreshed) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) " +
    "ON CONFLICT (id) DO UPDATE SET title = excluded.title, channel = excluded.channel, live = excluded.live, dur = excluded.dur, embed = excluded.embed, refreshed = excluded.refreshed");
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const data = await api(env, "videos", { part: "snippet,status,contentDetails", id: chunk.join(","), maxResults: "50" });
    const found = new Map(data.items.map((v) => [v.id, v]));
    const writes = [];
    for (const id of chunk) {
      const v = found.get(id);
      const live = v?.snippet.liveBroadcastContent;
      if (!v || v.status.privacyStatus !== "public" || live === "upcoming") { removed.push(id); continue; }
      const isLive = live === "live";
      writes.push(upsert.bind(id, v.snippet.title, v.snippet.channelTitle, isLive ? 1 : 0, isLive ? 0 : parseDuration(v.contentDetails?.duration), v.status.embeddable === false ? 0 : 1, now));
    }
    if (writes.length) await env.DB.batch(writes);
  }
  if (removed.length) {
    const del = env.DB.prepare("DELETE FROM ranks WHERE id = ?1");
    await env.DB.batch(removed.map((id) => del.bind(id)));
  }
  return removed.length;
}

async function fetchChart(env, chart) {
  const data = await api(env, "videos", { part: "id", chart: "mostPopular", maxResults: "50", ...chart });
  return data.items.map((v) => v.id).filter(isVideoId);
}

async function fetchSearch(env, search, now) {
  const params = {
    part: "id", type: "video", maxResults: "50", q: search.q, order: search.order,
    regionCode: "JP", relevanceLanguage: "ja",
  };
  if (search.videoDuration) params.videoDuration = search.videoDuration;
  if (search.recentDays) params.publishedAfter = new Date((now - search.recentDays * 86400) * 1000).toISOString();
  const data = await api(env, "search", params);
  return data.items.map((v) => v.id?.videoId).filter(isVideoId);
}

async function api(env, method, params) {
  const url = `${API}/${method}?${new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${method} ${res.status}`); // キーを含む URL はログに出さない
  return res.json();
}

