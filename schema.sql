-- 動画の情報（毎回取り直す。25日より古いものは消す）
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  channel TEXT NOT NULL,
  live INTEGER NOT NULL DEFAULT 0,
  dur INTEGER NOT NULL DEFAULT 0,   -- 長さ（秒）。ライブと不明は 0（2026-12-18 に追加：ALTER TABLE videos ADD COLUMN dur INTEGER NOT NULL DEFAULT 0）
  embed INTEGER NOT NULL DEFAULT 1, -- 外のサイトに埋め込めるなら 1（2026-12-28 に追加：ALTER TABLE videos ADD COLUMN embed INTEGER NOT NULL DEFAULT 1）
  refreshed INTEGER NOT NULL
);

-- ジャンルごとの順位と、最後に一覧に出てきた時刻
CREATE TABLE IF NOT EXISTS ranks (
  genre TEXT NOT NULL,
  id TEXT NOT NULL,
  rank INTEGER NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (genre, id)
);

-- 小さな状態（共通の feed の前回の中身の印など）。仕事が自分でも作る
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 不具合の報告フォーム（POST /v1/contact）で送られたもの。1年で消す（Cron で古い行を削除）
-- 連絡先は受け取らない。IP は保存しない（レート用のハッシュは KV に24時間だけ）
CREATE TABLE IF NOT EXISTS contact_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,              -- bug・request・other
  version TEXT NOT NULL,           -- Ulexite TV のバージョン
  env TEXT NOT NULL,               -- pc,quest,vr,desktop のカンマ区切り
  world TEXT NOT NULL DEFAULT '',  -- ワールド名（任意）
  body TEXT NOT NULL,              -- 起きたこと
  error TEXT NOT NULL DEFAULT '',  -- エラーの内容（任意）
  status TEXT NOT NULL DEFAULT 'new'
);

-- アプリの掲載の申請フォーム（POST /v1/submit-app）で送られたもの。連絡先を含む。1年で消す（Cron で古い行を削除）
CREATE TABLE IF NOT EXISTS app_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,              -- new・update
  app_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  version TEXT NOT NULL,
  zip_url TEXT NOT NULL,           -- 保存するだけ。Worker からは取りに行かない
  feeds TEXT NOT NULL DEFAULT '',  -- 改行区切り
  quest TEXT NOT NULL,             -- yes・unverified・no
  contact TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new'
);

-- ラジオの局（POST /v1/register/radio で登録。30日来なければ消す）
-- key は id があれば id:<stationuuid>、無ければ url:<URL>。曲名は ICY メタデータから読む
CREATE TABLE IF NOT EXISTS radio_stations (
  key TEXT PRIMARY KEY,
  station_id TEXT NOT NULL DEFAULT '',  -- Radio Browser の stationuuid（URL を直接足した局は空）
  url TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',      -- 曲名のアーティスト（読めなければ空）
  title TEXT NOT NULL DEFAULT '',       -- 曲名（読めなければ空＝feed に出さない）
  fetched_at TEXT NOT NULL DEFAULT '',  -- 最後に曲名を読みに行った時刻
  last_seen TEXT NOT NULL               -- 最後に登録された時刻（30日で外す）
);
