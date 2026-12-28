// 外部とやり取りしない部分（テストできるように分けておく）

export const FORMAT_VERSION = 1;

/** YouTube の動画IDか（11文字の英数字と - _）。 */
export const isVideoId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id);

/** タイトルなどを配る前に整える（制御文字を除き、長さを抑える）。 */
export const clean = (s, max) => String(s ?? "")
  .replace(/[\u0000-\u001f\u007f]/g, " ")
  .replace(/[\ufe0e\ufe0f\u200d]/g, "") // 絵文字の見た目の指定・つなぎ（フォントにないので □ になる。外しても見た目は変わらない）
  .trim().slice(0, max);

/**
 * ワールドが読む catalog.json。
 * genres: [{ key, rows: [{ id, title, channel, live, dur, embed }] }]。dur は長さ（秒）、ライブと不明は 0。embed は外のサイトに埋め込めるか
 */
export function buildCatalog(genres, updated) {
  return {
    version: FORMAT_VERSION,
    updated,
    genres: genres.map((g) => ({
      key: g.key,
      videos: g.rows
        .filter((r) => isVideoId(r.id))
        .map((r) => ({ id: r.id, title: clean(r.title, 200), channel: clean(r.channel, 100), live: !!r.live, dur: r.dur | 0, embed: r.embed !== 0 })),
    })),
  };
}

/**
 * エディタ拡張がアップロード時に読む pool.json（IDだけ。タイトルなどの API のデータは入れない）。
 * catalog の動画を先に、そのあと検索用の候補（extra）を並べる（エディタが上限で切っても、おすすめは残る）。
 */
export function buildPool(catalog, max, extra = []) {
  const ids = [];
  const seen = new Set();
  const add = (id) => { if (isVideoId(id) && !seen.has(id)) { seen.add(id); ids.push(id); } };
  for (const g of catalog.genres) for (const v of g.videos) add(v.id);
  for (const id of extra) add(id);
  return { version: FORMAT_VERSION, updated: catalog.updated, ids: ids.slice(0, max) };
}

export const SEARCH_HEADER = "#ulexite-videos 1";

/**
 * 検索用の search.txt。1行目は「#ulexite-videos 1 <updated（UNIX 秒）>」、2行目から1行1本
 * 「ID<TAB>タイトル<TAB>チャンネル<TAB>長さ（秒）<TAB>ライブなら1<TAB>埋め込めるなら1」。最後も改行。clean がタブと改行を空白にする。
 */
export function buildSearch(rows, updated) {
  const lines = rows.filter((r) => isVideoId(r.id))
    .map((r) => [r.id, clean(r.title, 200), clean(r.channel, 100), r.dur | 0, r.live ? 1 : 0, r.embed === 0 ? 0 : 1].join("\t"));
  return [`${SEARCH_HEADER} ${updated}`, ...lines].join("\n") + "\n";
}

/** YouTube の長さ（ISO 8601、例：PT1H2M3S・P1DT2H）を秒に。読めなければ 0。 */
export function parseDuration(s) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(s ?? ""));
  if (!m) return 0;
  return ((+(m[1] ?? 0) * 24 + +(m[2] ?? 0)) * 60 + +(m[3] ?? 0)) * 60 + +(m[4] ?? 0);
}

/** UTF-8 の文字列を base64 に（GitHub の API に渡す）。大きな文字列でも落ちないように少しずつ変換する。 */
export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
