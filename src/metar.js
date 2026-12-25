// 航空気象（v1/feed/metar.json）。METAR アプリが10分おきに読む。
// データは米国 NOAA の Aviation Weather Center の Data API（キー不要。エンドポイントごとに1分1回まで、
// 独自の User-Agent を名乗ること）。読み解き（風・視程・雲・天気・飛行区分）はここで済ませ、
// 端末は表示するだけにする（データで書くアプリの決まり）。米国政府の公開データ。
//
// 空港は日本の METAR のある空港から主要なものを固定で持つ。制作者が追加できるのはこの中のコードだけ
// （共通サーバーは、ワールドごとの設定を知らないため）。増やすときは AIRPORTS に足す。
import { publish } from "./github.js";
import { clean } from "./catalog.js";

const AWC = "https://aviationweather.gov/api/data";
const UA = { "User-Agent": "ulexite-catalog (+https://github.com/thesilver0913/ulexite-catalog)" };

/** 空港（ICAO コード・日本語の名前・英語の名前）。name は一覧用の短い名前、long は正式名。 */
export const AIRPORTS = [
  { icao: "RJTT", name: "東京（羽田）", long: "東京国際空港（羽田）", nameEn: "Tokyo (Haneda)", longEn: "Tokyo International (Haneda)" },
  { icao: "RJAA", name: "東京（成田）", long: "成田国際空港", nameEn: "Tokyo (Narita)", longEn: "Narita International" },
  { icao: "RJBB", name: "大阪（関西）", long: "関西国際空港", nameEn: "Osaka (Kansai)", longEn: "Kansai International" },
  { icao: "RJOO", name: "大阪（伊丹）", long: "大阪国際空港（伊丹）", nameEn: "Osaka (Itami)", longEn: "Osaka International (Itami)" },
  { icao: "RJGG", name: "名古屋（中部）", long: "中部国際空港", nameEn: "Nagoya (Chubu)", longEn: "Chubu Centrair International" },
  { icao: "RJCC", name: "札幌（新千歳）", long: "新千歳空港", nameEn: "Sapporo (New Chitose)", longEn: "New Chitose" },
  { icao: "RJFF", name: "福岡", long: "福岡空港", nameEn: "Fukuoka", longEn: "Fukuoka" },
  { icao: "ROAH", name: "沖縄（那覇）", long: "那覇空港", nameEn: "Okinawa (Naha)", longEn: "Naha" },
  { icao: "RJSS", name: "仙台", long: "仙台空港", nameEn: "Sendai", longEn: "Sendai" },
  { icao: "RJSN", name: "新潟", long: "新潟空港", nameEn: "Niigata", longEn: "Niigata" },
  { icao: "RJCH", name: "函館", long: "函館空港", nameEn: "Hakodate", longEn: "Hakodate" },
  { icao: "RJEC", name: "旭川", long: "旭川空港", nameEn: "Asahikawa", longEn: "Asahikawa" },
  { icao: "RJCM", name: "女満別", long: "女満別空港", nameEn: "Memanbetsu", longEn: "Memanbetsu" },
  { icao: "RJCB", name: "帯広", long: "とかち帯広空港", nameEn: "Obihiro", longEn: "Tokachi-Obihiro" },
  { icao: "RJCK", name: "釧路", long: "釧路空港", nameEn: "Kushiro", longEn: "Kushiro" },
  { icao: "RJCO", name: "札幌（丘珠）", long: "札幌飛行場（丘珠）", nameEn: "Sapporo (Okadama)", longEn: "Okadama" },
  { icao: "RJCW", name: "稚内", long: "稚内空港", nameEn: "Wakkanai", longEn: "Wakkanai" },
  { icao: "RJAH", name: "茨城", long: "茨城空港", nameEn: "Ibaraki", longEn: "Ibaraki" },
  { icao: "RJAF", name: "松本", long: "信州まつもと空港", nameEn: "Matsumoto", longEn: "Shinshu-Matsumoto" },
  { icao: "RJNK", name: "小松", long: "小松飛行場", nameEn: "Komatsu", longEn: "Komatsu" },
  { icao: "RJBE", name: "神戸", long: "神戸空港", nameEn: "Kobe", longEn: "Kobe" },
  { icao: "RJOS", name: "徳島", long: "徳島阿波おどり空港", nameEn: "Tokushima", longEn: "Tokushima" },
  { icao: "RJOM", name: "松山", long: "松山空港", nameEn: "Matsuyama", longEn: "Matsuyama" },
  { icao: "RJOK", name: "高知", long: "高知龍馬空港", nameEn: "Kochi", longEn: "Kochi" },
  { icao: "RJOT", name: "高松", long: "高松空港", nameEn: "Takamatsu", longEn: "Takamatsu" },
  { icao: "RJOA", name: "広島", long: "広島空港", nameEn: "Hiroshima", longEn: "Hiroshima" },
  { icao: "RJDC", name: "山口（宇部）", long: "山口宇部空港", nameEn: "Yamaguchi (Ube)", longEn: "Yamaguchi Ube" },
  { icao: "RJFT", name: "熊本", long: "阿蘇くまもと空港", nameEn: "Kumamoto", longEn: "Kumamoto" },
  { icao: "RJFK", name: "鹿児島", long: "鹿児島空港", nameEn: "Kagoshima", longEn: "Kagoshima" },
  { icao: "RJFM", name: "宮崎", long: "宮崎ブーゲンビリア空港", nameEn: "Miyazaki", longEn: "Miyazaki" },
  { icao: "RJFO", name: "大分", long: "大分空港", nameEn: "Oita", longEn: "Oita" },
  { icao: "RJFS", name: "佐賀", long: "佐賀空港", nameEn: "Saga", longEn: "Saga" },
  { icao: "RJFU", name: "長崎", long: "長崎空港", nameEn: "Nagasaki", longEn: "Nagasaki" },
  { icao: "RJFR", name: "北九州", long: "北九州空港", nameEn: "Kitakyushu", longEn: "Kitakyushu" },
  { icao: "ROIG", name: "石垣", long: "新石垣空港", nameEn: "Ishigaki", longEn: "Ishigaki" },
  { icao: "RJKA", name: "奄美", long: "奄美空港", nameEn: "Amami", longEn: "Amami" },
  { icao: "RJDT", name: "対馬", long: "対馬空港", nameEn: "Tsushima", longEn: "Tsushima" },
  { icao: "RJBD", name: "南紀白浜", long: "南紀白浜空港", nameEn: "Nanki-Shirahama", longEn: "Nanki-Shirahama" },
];

// ---- 読み解き ----

const COVER = {
  FEW: ["少し", "Few"], SCT: ["ところどころ", "Scattered"], BKN: ["大部分", "Broken"], OVC: ["全天", "Overcast"],
  SKC: ["雲なし", "Clear"], CLR: ["雲なし", "Clear"], NSC: ["低い雲なし", "No significant cloud"], NCD: ["雲なし", "No cloud"],
  CAVOK: ["5,000ft 未満に雲なし", "No cloud below 5,000 ft"], // 高い雲はあるかもしれない
};
const DIR16_JA = ["北", "北北東", "北東", "東北東", "東", "東南東", "南東", "南南東", "南", "南南西", "南西", "西南西", "西", "西北西", "北西", "北北西"];
const DIR16_EN = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

/** 風向（度）→ 北北西 などの16方位。 */
export function dirName(deg) {
  if (deg == null) return null;
  const i = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return { ja: DIR16_JA[i], en: DIR16_EN[i] };
}

/** 風の電文（"34008KT" "VRB03KT" "34008G18KT"）→ { dir, kt, gust, variable }。 */
export function parseWind(token) {
  const m = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT$/.exec(token ?? "");
  if (!m) return null;
  const variable = m[1] === "VRB";
  return { dir: variable ? null : Number(m[1]), kt: Number(m[2]), gust: m[3] ? Number(m[3]) : null, variable };
}

/**
 * 画面にそのまま出せる風の文。突風・風向不定（VRB）・静穏をここで1つにまとめる
 * （部品ごとの条件分岐ができないので、サーバーで文にして渡す）。
 * 例："340° 8kt" / "VRB 3kt" / "340° 8kt（突風 15kt）" / "静穏"
 */
export function windText(w) {
  if (!w) return { textJa: "", textEn: "" };
  const gustJa = w.gust ? `（突風 ${w.gust}kt）` : "";
  const gustEn = w.gust ? ` (gusts ${w.gust}kt)` : "";
  if (w.kt === 0) return { textJa: "静穏", textEn: "Calm" };
  if (w.variable) return { textJa: `VRB ${w.kt}kt${gustJa}`, textEn: `VRB ${w.kt}kt${gustEn}` };
  return { textJa: `${w.dir}° ${w.kt}kt${gustJa}`, textEn: `${w.dir}° ${w.kt}kt${gustEn}` };
}

/** 風の電文を画面へ渡す形にする（静穏の 000 は北ではない）。 */
function windOut(w) {
  if (!w) return null;
  const dir = w.kt > 0 ? dirName(w.dir) : null;
  return { dir: w.dir, kt: w.kt, gust: w.gust, variable: w.variable, nameJa: w.variable ? "風向不定" : dir?.ja ?? "", nameEn: w.variable ? "Variable" : dir?.en ?? "", calm: w.kt === 0 };
}

/** 風向の変動（"150V220"）→ { from, to }。from から時計回りに to まで（"340V020" は北をまたぐ）。 */
export function parseVarying(token) {
  const m = /^(\d{3})V(\d{3})$/.exec(token ?? "");
  return m && m[1] <= "360" && m[2] <= "360" ? { from: Number(m[1]), to: Number(m[2]) } : null;
}

const RVR_TREND = { U: ["よくなっている", "improving"], D: ["わるくなっている", "getting worse"], N: ["変化なし", "no change"] };

/** 滑走路の見え方（"R08/0500V1400N"。P は以上、M は未満）→ { runway, m, limit, toM, toLimit, trend, textJa, textEn }。 */
export function parseRvr(token) {
  const m = /^R(\d{2}[LRC]?)\/([PM]?)(\d{4})(?:V([PM]?)(\d{4}))?([UDN])?$/.exec(token ?? "");
  if (!m) return null;
  const at = (k, v, en) => `${Number(v).toLocaleString("en-US")}${en ? " m" : "m"}${{ P: en ? " or more" : "以上", M: en ? " or less" : "未満" }[k] ?? ""}`;
  const trend = RVR_TREND[m[6]];
  return {
    runway: m[1], m: Number(m[3]), limit: m[2] || null, toM: m[5] ? Number(m[5]) : null, toLimit: m[4] || null, trend: m[6] ?? null,
    textJa: at(m[2], m[3]) + (m[5] ? `～${at(m[4], m[5])}` : "") + (trend ? `（${trend[0]}）` : ""),
    textEn: at(m[2], m[3], true) + (m[5] ? ` to ${at(m[4], m[5], true)}` : "") + (trend ? ` (${trend[1]})` : ""),
  };
}

/** 視程の電文 → メートル（"9999" と "CAVOK" は 10000 以上）。 */
export function parseVisibility(token) {
  if (!token) return null;
  if (token === "CAVOK") return { m: 10000, over: true };
  if (/^\d{4}$/.test(token)) { // 日本ではメートルの4桁（9999 は10km以上）
    const m = Number(token);
    return { m: m >= 9999 ? 10000 : m, over: m >= 9999 };
  }
  const sm = /^(\d+)?\s?(\d)\/(\d)SM$/.exec(token); // 米国のマイル表記（"1 1/2SM"。念のため）
  if (sm) {
    const v = (Number(sm[1] ?? 0) + Number(sm[2]) / Number(sm[3])) * 1609;
    return { m: Math.round(v), over: token.includes("+") };
  }
  return null;
}

/** 視程の表示（"10km以上"・"8km"・"800m"）。 */
export function visibilityText(vis) {
  if (!vis) return { ja: "—", en: "—" };
  if (vis.over || vis.m >= 10000) return { ja: "10km以上", en: "10 km or more" };
  if (vis.m >= 1000) {
    const km = Math.round(vis.m / 100) / 10;
    return { ja: `${km}km`, en: `${km} km` };
  }
  return { ja: `${vis.m}m`, en: `${vis.m} m` };
}

// 天気（現況）の種類。intensity・descriptor・現象の組み合わせで読む。
const INTENSITY = { "-": ["弱い", "Light"], "+": ["強い", "Heavy"], VC: ["付近の", "In the vicinity"] };
const DESCRIPTOR = { MI: "浅い", PR: "部分的に", BC: "帯状の", DR: "低く舞う", BL: "高く舞う", SH: "にわか", TS: "雷", FZ: "着氷性" };
const DESCRIPTOR_EN = { MI: "Shallow", PR: "Partial", BC: "Patches of", DR: "Low drifting", BL: "Blowing", SH: "Showers", TS: "Thunderstorm", FZ: "Freezing" };
const PHENOMENA = {
  DZ: ["霧雨", "Drizzle"], RA: ["雨", "Rain"], SN: ["雪", "Snow"], SG: ["霧雪", "Snow grains"], IC: ["氷晶", "Ice crystals"],
  PL: ["氷あられ", "Ice pellets"], GR: ["ひょう", "Hail"], GS: ["あられ", "Small hail"], UP: ["不明の降水", "Unknown precipitation"],
  BR: ["もや", "Mist"], FG: ["霧", "Fog"], FU: ["煙", "Smoke"], VA: ["火山灰", "Volcanic ash"], DU: ["砂じん", "Dust"],
  SA: ["砂", "Sand"], HZ: ["煙霧", "Haze"], PO: ["じん旋風", "Dust whirls"], SQ: ["スコール", "Squalls"], FC: ["漏斗雲", "Funnel cloud"],
  SS: ["砂あらし", "Sandstorm"], DS: ["砂じんあらし", "Duststorm"], NSW: ["現象なし", "No significant weather"],
};

const WEATHER = new RegExp(`^([-+]|VC)?(${Object.keys(DESCRIPTOR).join("|")})?(NSW|(?:${Object.keys(PHENOMENA).filter((k) => k !== "NSW").join("|")})*)$`);

/** 天気の電文（"-RA" "SHRASN" "TS" "VCSH"）→ 日本語・英語。現象は 2 つ以上並ぶことも、無いこともある。 */
export function parseWeather(token) {
  const m = WEATHER.exec(token ?? "");
  if (!m || !(m[2] || m[3])) return null;
  const [strengthJa, strengthEn] = INTENSITY[m[1]] ?? ["", ""];
  const desc = m[2];
  const phen = (m[3] === "NSW" ? ["NSW"] : m[3].match(/../g) ?? []).map((k) => PHENOMENA[k]);
  const listJa = phen.map((p) => p[0]).join("と"), listEn = phen.map((p) => p[1].toLowerCase()).join(" and ");
  let ja = (DESCRIPTOR[desc] ?? "") + listJa;
  let en = `${DESCRIPTOR_EN[desc] ?? ""} ${listEn}`;
  if (m[3] === "SN" && (desc === "DR" || desc === "BL")) ja = desc === "DR" ? "低い地ふぶき" : "高い地ふぶき"; // 気象庁の呼び名
  if (desc === "SH") { // 現象が無いとき（VCSH）は、雨か雪かは分からない
    if (!phen.length) ja = "にわか雨か雪";
    en = `${listEn} showers`;
  } else if (desc === "TS") en = phen.length ? `thunderstorm with ${listEn}` : "thunderstorm"; // 現象が無ければ降水のない雷
  en = (m[1] === "VC" ? en : `${strengthEn} ${en}`).toLowerCase().replace(/\s+/g, " ").trim();
  en = m[1] === "VC" ? `In the vicinity: ${en}` : en.charAt(0).toUpperCase() + en.slice(1);
  return { code: token, ja: strengthJa + ja, en };
}

const CLOUD_TYPE = { CB: ["積乱雲", "cumulonimbus"], TCU: ["塔状積雲", "towering cumulus"] };

/** 雲の電文（"FEW030" "BKN016CB" "BKN///" "CAVOK" "VV002"）→ { cover, base, code, type, ja, en }。高さが分からなければ base は null。 */
export function parseCloud(token) {
  const m = /^(?:(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?|(SKC|CLR|NSC|NCD|CAVOK))$/.exec(token ?? "");
  if (!m) return null;
  if (m[4]) return { cover: m[4], base: null, code: token, type: null, ja: COVER[m[4]][0], en: COVER[m[4]][1] };
  const cover = m[1], base = m[2] === "///" ? null : Number(m[2]) * 100, type = CLOUD_TYPE[m[3]] ? m[3] : null;
  const [nameJa, nameEn] = cover === "VV" ? ["垂直視程", "Vertical visibility"] : COVER[cover]; // VV＝雲が不明で、鉛直に見える距離
  const feet = base?.toLocaleString("en-US");
  const unknown = cover === "VV" ? ["不明", "unknown"] : ["高さ不明", "height unknown"];
  return {
    cover, base, code: cover + m[2] + (type ?? ""), type,
    ja: `${nameJa} ${base == null ? unknown[0] : `${feet}ft`}${type ? `（${CLOUD_TYPE[type][0]}）` : ""}`,
    en: `${nameEn} ${base == null ? unknown[1] : `${feet} ft`}${type ? ` (${CLOUD_TYPE[type][1]})` : ""}`,
  };
}

/** 雲の高さから天井（ceiling。BKN・OVC の一番低い層。垂直視程も天井とみなす）。 */
export function ceilingOf(clouds) {
  const layers = clouds.filter((c) => c.base != null && (c.cover === "BKN" || c.cover === "OVC" || c.cover === "VV"));
  return layers.length ? Math.min(...layers.map((c) => c.base)) : null;
}

/** 飛行区分（AWC が flight category をくれなかったときの計算）。 */
export function flightCategory(visM, ceilingFt) {
  const visMi = visM == null ? null : visM / 1609;
  if ((visMi != null && visMi < 1) || (ceilingFt != null && ceilingFt < 500)) return "LIFR";
  if ((visMi != null && visMi < 3) || (ceilingFt != null && ceilingFt < 1000)) return "IFR";
  if ((visMi != null && visMi <= 5) || (ceilingFt != null && ceilingFt <= 3000)) return "MVFR";
  return "VFR";
}

// 変わり目の言葉（この語そのものは [ ] で囲まない）
const TREND = /^(NOSIG|BECMG|TEMPO|INTER|RMK|CNL|AMD|COR|PROB\d{2})$/;

/**
 * 電文を、画面の見本のように [ ] で区切る。
 * 最初の2語（METAR／TAF と空港コード）と、変わり目の言葉（BECMG など）はそのまま。
 */
export function markGroups(tokens) {
  return (tokens ?? []).map((t, i) => (i < 2 || TREND.test(t) ? t : `[${t}]`)).join(" ");
}

// ここから先は、この先の変化と備考。いまの値として読まない
const AFTER = /^(NOSIG|BECMG|TEMPO|INTER|RMK|PROB\d{2})$/;

const isoJst = (sec) => new Date((sec + 9 * 3600) * 1000).toISOString().replace("Z", "+09:00").replace(/\.\d+/, "");
const isoZ = (sec) => new Date(sec * 1000).toISOString().replace(/\.\d+/, "");

/**
 * 1つの空港の表示。raw は METAR の電文（"METAR RJTT 201500Z ..."）。
 * body は電文の読み解き（風・視程・雲・気温・気圧・天気・飛行区分）。
 */
export function readMetar(raw, meta = {}) {
  const tokens = String(raw ?? "").trim().split(/\s+/).filter(Boolean);
  const start = tokens[0] === "METAR" || tokens[0] === "SPECI" ? 1 : 0;
  const rest = tokens.slice(start + 1).map((t) => t.replace(/=$/, "")); // 空港コードの後ろ
  const cut = rest.findIndex((t) => AFTER.test(t));
  const body = cut < 0 ? rest : rest.slice(0, cut);
  const wind = body.map(parseWind).find(Boolean) ?? null;
  const vis = parseVisibility(body.find((t) => t === "CAVOK") ?? body.find((t) => /^\d{4}$/.test(t) || /SM$/.test(t)) ?? "");
  const clouds = body.map(parseCloud).filter(Boolean);
  const wxAll = body.map(parseWeather).filter(Boolean).map((w) => ({ code: w.code, textJa: w.ja, textEn: w.en }));
  const temp = /^(M?\d{2})\/(M?\d{2})?$/.exec(body.find((t) => /^(M?\d{2})\/M?\d{2}$/.test(t)) ?? "");
  const qnh = /\bQ(\d{3,4})\b/.exec(body.join(" "));
  const inHg = qnh ? Number(qnh[1]) * 0.02953 : null;
  const num = (s) => (s == null ? null : s.startsWith("M") ? -Number(s.slice(1)) : Number(s));
  const obs = /^(\d{2})(\d{2})(\d{2})Z$/.exec(body.find((t) => /^\d{6}Z$/.test(t)) ?? "");

  const cloudsOut = clouds.map(({ cover, base, code, type, ja, en }) => ({ cover, base, code, type, textJa: ja, textEn: en }));
  return {
    raw: clean(raw, 300),
    marked: markGroups(tokens.map((t) => clean(t, 40))), // 画面の見本のように [ ] で区切ったもの
    wind: wind ? {
      ...windOut(wind),
      ...windText(wind), // 画面にそのまま出せる文（突風・風向不定を含む）
    } : null,
    windVar: body.map(parseVarying).find(Boolean) ?? null, // 風向の変動
    rvr: body.map(parseRvr).filter(Boolean), // 滑走路の見え方
    vis: vis ? { m: vis.m, over: !!vis.over, textJa: visibilityText(vis).ja, textEn: visibilityText(vis).en } : null,
    clouds: cloudsOut,
    // wx は 1 つの文にまとめたもの（テレビ版はこれだけを読む）。1 つずつ使うときは wxAll
    wx: wxAll.length ? { code: wxAll.map((w) => w.code).join(" "), textJa: wxAll.map((w) => w.textJa).join("・"), textEn: wxAll.map((w) => w.textEn).join(", ") } : null,
    wxAll,
    tempC: temp ? num(temp[1]) : null,
    dewpC: temp?.[2] ? num(temp[2]) : null,
    qnh: qnh ? Number(qnh[1]) : null,
    qnhInHg: qnh ? Math.round(inHg * 100) / 100 : null, // 小さく併記するため（1021 → 30.15）
    qnhInHgText: qnh ? inHg.toFixed(2) : null, // 数だと 30.00 が 30 になるので、表示用の文字
    fltCat: meta.fltCat ?? flightCategory(vis?.m ?? null, ceilingOf(cloudsOut)),
    obsDay: obs ? Number(obs[1]) : null,
    obsTime: obs ? `${obs[2]}${obs[3]}Z` : null,
  };
}

const slim = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== false && v !== "" && !(Array.isArray(v) && !v.length)));
const TAF_CHANGE = /^(BECMG|TEMPO|INTER|PROB\d{2}|FM\d{6})$/;
const HOUR = 3600;

/** TAF の日と時（"2524" は 25 日の 24 時）→ 秒。月は書いていないので、発表の時刻にいちばん近い月とみなす。 */
function tafTime(day, hour, min, issueSec) {
  const i = new Date(issueSec * 1000);
  return [-1, 0, 1].map((n) => {
    const first = new Date(Date.UTC(i.getUTCFullYear(), i.getUTCMonth() + n, 1)), last = new Date(Date.UTC(i.getUTCFullYear(), i.getUTCMonth() + n + 1, 0)).getUTCDate();
    return day <= last ? first.getTime() / 1000 + ((day - 1) * 24 + hour) * HOUR + min * 60 : null; // 31 日の無い月は飛ばす
  }).filter((t) => t != null).reduce((a, b) => (Math.abs(b - issueSec) < Math.abs(a - issueSec) ? b : a));
}

/**
 * 予報（TAF）を時間帯ごとに読む。→ { from, to, periods: [{ type, prob, from, to, wind, vis, wxAll, clouds, fltCat }] }。読めなければ null。
 * type は BASE（はじめ）・BECMG（この間に変わる）・TEMPO（一時的に。INTER も）・PROB（その確率で）・FM（ここから）。from・to は秒。
 * 風・視程・天気・雲は、その時間帯に書いてあるものだけを入れる。無いもの（null・false・空の一覧）は欄ごと省く。
 * fltCat は、視程か雲が書いてある時間帯だけ。片方しか無ければ、もう片方はそのときの予報（はじめ＋それまでの BECMG）で補う。
 */
export function readTaf(raw, issueSec) {
  const tokens = String(raw ?? "").trim().replace(/=$/, "").split(/\s+/), cut = tokens.indexOf("RMK");
  const list = cut < 0 ? tokens : tokens.slice(0, cut), SPAN = /^(\d{2})(\d{2})\/(\d{2})(\d{2})$/;
  const span = (t) => { const m = SPAN.exec(t ?? ""); return m ? [tafTime(+m[1], +m[2], 0, issueSec), tafTime(+m[3], +m[4], 0, issueSec)] : null; };
  const start = list.findIndex((t) => SPAN.test(t));
  if (start < 0 || !Number.isFinite(issueSec) || list.includes("CNL") || list.includes("NIL")) return null; // 取り消し・発表なし
  const [from, to] = span(list[start]);
  const groups = [{ type: "BASE", prob: null, from, to, body: [] }];
  for (let i = start + 1; i < list.length; i++) {
    const t = list[i];
    let g = groups.at(-1);
    if (!TAF_CHANGE.test(t)) { g.body.push(t); continue; }
    if (t.startsWith("FM")) {
      const at = tafTime(+t.slice(2, 4), +t.slice(4, 6), +t.slice(6), issueSec);
      for (const x of groups) if (x.type === "FM" || x.type === "BASE") x.to = Math.min(x.to, at);
      groups.push({ type: "FM", prob: null, from: at, to, body: [] });
      continue;
    }
    g = { type: t === "INTER" ? "TEMPO" : t.slice(0, 4) === "PROB" ? "PROB" : t, prob: t.startsWith("PROB") ? +t.slice(4) : null, body: [] };
    if (g.prob && /^(TEMPO|INTER)$/.test(list[i + 1])) { g.type = "TEMPO"; i++; } // PROB30 TEMPO
    const s = span(list[i + 1]);
    if (!s) return null; // 時間の無い変化は、いつのことか分からない
    i++;
    groups.push({ ...g, from: s[0], to: s[1] });
  }
  const known = []; // はじめ・FM・BECMG の、変わり終わる時刻と中身
  const periods = groups.map(({ type, prob, from, to, body }) => {
    const wind = windOut(body.map(parseWind).find(Boolean));
    const v = parseVisibility(body.find((t) => t === "CAVOK" || /^\d{4}$/.test(t)));
    const clouds = body.map(parseCloud).filter(Boolean);
    const main = type === "BASE" || type === "FM";
    const seen = { m: v?.m ?? null, clouds: clouds.length ? clouds : null };
    if (!main) for (const k of known) if (k.at <= from) { seen.m = v?.m ?? k.m ?? seen.m; if (!clouds.length) seen.clouds = k.clouds ?? seen.clouds; }
    if (main) known.length = 0; // FM は、そこから先がすべて入れ替わる
    if (main || type === "BECMG") known.push({ at: main ? from : to, ...seen });
    return slim({
      type, prob, from, to, wind: wind && slim(wind), vis: v ? { m: v.m } : null,
      wxAll: body.map(parseWeather).filter(Boolean).map((w) => ({ code: w.code, textJa: w.ja, textEn: w.en })),
      clouds: clouds.map(({ cover, base, type: kind, ja, en }) => slim(base == null ? { cover, type: kind, textJa: ja, textEn: en } : { cover, base, type: kind })),
      fltCat: v || clouds.length ? flightCategory(seen.m, ceilingOf(seen.clouds ?? [])) : null,
    });
  });
  return { from, to, periods };
}

/** 空港ごとの表示（一覧の色・詳細）。 */
export function buildEntry(airport, row, tafRow, now = Date.now()) {
  const body = row ? readMetar(row.rawOb, { fltCat: row.fltCat }) : null;
  const obsSec = row?.obsTime ? Number(row.obsTime) : null;
  return {
    icao: airport.icao,
    name: airport.name,
    long: airport.long,
    nameEn: airport.nameEn,
    longEn: airport.longEn,
    lat: row?.lat ?? null,
    lon: row?.lon ?? null,
    at: obsSec ? isoJst(obsSec) : null,
    atZ: obsSec ? isoZ(obsSec) : null,
    fltCat: body?.fltCat ?? null,
    metar: body,
    taf: tafRow ? { raw: clean(tafRow.rawTAF, 600), marked: markGroups(clean(tafRow.rawTAF, 600).split(/\s+/)), at: tafRow.issueTime ?? null } : null,
  };
}

/** 同じ空港の報告が複数あるときは、いちばん新しいものだけ残す（位置はどの報告にあっても拾う）。 */
function latestBy(rows, timeKeys) {
  const out = new Map();
  for (const r of rows ?? []) {
    const t = timeKeys.reduce((best, k) => (r[k] && (!best || r[k] > best)) ? r[k] : best, "");
    const prev = out.get(r.icaoId);
    if (!prev || t > prev.t || (t === prev.t && (r.mostRecent ?? 0) > (prev.row.mostRecent ?? 0)))
      out.set(r.icaoId, { t, row: { ...r, lat: r.lat ?? prev?.row.lat ?? null, lon: r.lon ?? prev?.row.lon ?? null } });
  }
  return new Map([...out].map(([k, v]) => [k, v.row]));
}

export function buildMetar(rows = [], tafRows = [], now = Date.now()) {
  const byIcao = latestBy(rows, ["obsTime", "reportTime"]);
  const tafByIcao = latestBy(tafRows, ["issueTime", "bulletinTime"]);
  return {
    version: 1,
    updated: Math.floor(now / 1000),
    source: "NOAA Aviation Weather Center",
    notice: "実際の運航には使わないでください", // アプリにも同じ文を出す（翻訳表のほうを使う）
    airports: AIRPORTS.map((a) => buildEntry(a, byIcao.get(a.icao), tafByIcao.get(a.icao), now)),
  };
}

/** 予報の時間帯（v1/feed/metar-taf.json）。テレビ版は読まないので、metar.json を大きくしないよう分ける。at は metar.json の taf.at と同じもの。 */
export function buildTaf(tafRows = [], now = Date.now()) {
  const tafByIcao = latestBy(tafRows, ["issueTime", "bulletinTime"]);
  return {
    version: 1,
    updated: Math.floor(now / 1000),
    source: "NOAA Aviation Weather Center",
    notice: "実際の運航には使わないでください",
    airports: AIRPORTS.flatMap(({ icao }) => {
      const row = tafByIcao.get(icao), taf = row && readTaf(row.rawTAF, Date.parse(row.issueTime) / 1000);
      return taf ? [{ icao, at: row.issueTime, ...taf }] : [];
    }),
  };
}

// ---- 動かす ----

// 空港コードを並べて1回で取る（`hours` は付けない。付けると報告が複数返り、多いときに取りこぼす）。
// METAR と TAF で1回ずつ＝「エンドポイントごとに1分1回まで」に収まる。
const ids = () => AIRPORTS.map((a) => a.icao).join(",");

async function getJson(path) {
  const res = await fetch(`${AWC}/${path}`, { headers: UA });
  if (!res.ok) throw new Error(`AWC ${path.split("?")[0]} ${res.status}`);
  return res.json();
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const kvGet = async (env, key) => (await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first())?.value ?? null;
const kvSet = (env, key, value) => env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, String(value));

/** 空港ぶんをまとめて取る（METAR と TAF で2回）。→ { metar, taf } */
export async function fetchMetar(now = Date.now()) {
  const [rows, tafRows] = await Promise.all([
    getJson(`metar?ids=${ids()}&format=json`),
    getJson(`taf?ids=${ids()}&format=json`).catch(() => []), // TAF は取れなくても METAR は出す
  ]);
  return { metar: buildMetar(rows, tafRows, now), taf: buildTaf(tafRows, now) };
}

export async function runMetar(env, { force = false } = {}) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
  const { metar: table, taf } = await fetchMetar();
  const updated = table.updated;
  const hash = await sha256(JSON.stringify([{ ...table, updated: 0 }, { ...taf, updated: 0 }]));
  if (!force && hash === await kvGet(env, "metar.hash")) return { ok: true, changed: false };
  await publish(env, { "v1/feed/metar.json": JSON.stringify(table), "v1/feed/metar-taf.json": JSON.stringify(taf) }, "航空気象を更新");
  await kvSet(env, "metar.hash", hash).run();
  return { ok: true, changed: true, updated, airports: table.airports.length };
}
