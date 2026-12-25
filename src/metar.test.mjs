// node src/metar.test.mjs で確認する（Aviation Weather Center には繋がない）
import assert from "node:assert/strict";
import {
  AIRPORTS, dirName, parseWind, parseVisibility, visibilityText, parseWeather, parseCloud,
  ceilingOf, flightCategory, readMetar, buildMetar, markGroups, parseVarying, parseRvr, readTaf, buildTaf,
} from "./metar.js";

// 風向の16方位
assert.deepEqual(dirName(340), { ja: "北北西", en: "NNW" });
assert.deepEqual(dirName(0), { ja: "北", en: "N" });
assert.deepEqual(dirName(359), { ja: "北", en: "N" }, "360度は北に戻る");
assert.equal(dirName(null), null);

// 風の電文
assert.deepEqual(parseWind("34008KT"), { dir: 340, kt: 8, gust: null, variable: false });
assert.deepEqual(parseWind("VRB03KT"), { dir: null, kt: 3, gust: null, variable: true });
assert.deepEqual(parseWind("34008G18KT"), { dir: 340, kt: 8, gust: 18, variable: false });
assert.equal(parseWind("NIL"), null);

// 視程（日本のメートル4桁。9999 と CAVOK は10km以上）
assert.deepEqual(parseVisibility("9999"), { m: 10000, over: true });
assert.deepEqual(parseVisibility("CAVOK"), { m: 10000, over: true });
assert.deepEqual(parseVisibility("1200"), { m: 1200, over: false });
assert.deepEqual(parseVisibility("0800"), { m: 800, over: false });
assert.equal(parseVisibility(""), null);
assert.equal(parseVisibility("1 1/2SM").m, Math.round(1.5 * 1609), "米国のマイル表記も読む");
assert.deepEqual(visibilityText({ m: 10000, over: true }), { ja: "10km以上", en: "10 km or more" });
assert.equal(visibilityText({ m: 8000 }).ja, "8km");
assert.equal(visibilityText({ m: 1200 }).ja, "1.2km");
assert.equal(visibilityText({ m: 800 }).ja, "800m");
assert.equal(visibilityText(null).ja, "—");

// 天気
assert.deepEqual(parseWeather("-RA"), { code: "-RA", ja: "弱い雨", en: "Light rain" });
assert.deepEqual(parseWeather("RA").ja, "雨");
assert.deepEqual(parseWeather("SHRA"), { code: "SHRA", ja: "にわか雨", en: "Rain showers" });
assert.deepEqual(parseWeather("TSRA").ja, "雷雨");
assert.equal(parseWeather("TSRA").en, "Thunderstorm with rain");
assert.equal(parseWeather("+SN").ja, "強い雪");
assert.equal(parseWeather("BR").ja, "もや");
assert.equal(parseWeather("NSW").ja, "現象なし");
assert.equal(parseWeather("//"), null);
assert.equal(parseWeather("XYZ"), null);
for (const t of ["", "-", "VC", "RANSW", "RERA", "RJTT", undefined]) assert.equal(parseWeather(t), null, `天気ではない：${t}`);
for (const [t, ja, en] of [
  ["VCSH", "付近のにわか雨か雪", "In the vicinity: showers"],
  ["TS", "雷", "Thunderstorm"],
  ["VCTS", "付近の雷", "In the vicinity: thunderstorm"],
  ["SHRASN", "にわか雨と雪", "Rain and snow showers"],
  ["-SHSN", "弱いにわか雪", "Light snow showers"],
  ["+TSRAGR", "強い雷雨とひょう", "Heavy thunderstorm with rain and hail"],
  ["-FZDZ", "弱い着氷性霧雨", "Light freezing drizzle"],
  ["BLSN", "高い地ふぶき", "Blowing snow"],
  ["DRSN", "低い地ふぶき", "Low drifting snow"],
  ["BLSA", "高く舞う砂", "Blowing sand"],
  ["DRDU", "低く舞う砂じん", "Low drifting dust"],
]) assert.deepEqual(parseWeather(t), { code: t, ja, en });

// 雲（高さは 100ft 単位）
assert.deepEqual(parseCloud("FEW030"), { cover: "FEW", base: 3000, code: "FEW030", type: null, ja: "少し 3,000ft", en: "Few 3,000 ft" });
assert.deepEqual(parseCloud("VV002"), { cover: "VV", base: 200, code: "VV002", type: null, ja: "垂直視程 200ft", en: "Vertical visibility 200 ft" });
assert.equal(parseCloud("NSC").base, null);
assert.equal(parseCloud("BKN016CB").base, 1600);
assert.equal(parseCloud("XYZ"), null);
assert.deepEqual(parseCloud("BKN///"), { cover: "BKN", base: null, code: "BKN///", type: null, ja: "大部分 高さ不明", en: "Broken height unknown" });
assert.equal(parseCloud("FEW020CB").ja, "少し 2,000ft（積乱雲）");
assert.equal(parseCloud("FEW020CB").code, "FEW020CB");
assert.equal(parseCloud("SCT025TCU").en, "Scattered 2,500 ft (towering cumulus)");
assert.equal(parseCloud("NSC").ja, "低い雲なし");
assert.equal(ceilingOf([parseCloud("BKN///")]), null);
assert.equal(ceilingOf([parseCloud("FEW010"), parseCloud("BKN008"), parseCloud("OVC015")]), 800, "天井はいちばん低い BKN・OVC");
assert.equal(ceilingOf([parseCloud("FEW010")]), null, "BKN・OVC がなければ天井なし");

// 飛行区分
assert.equal(flightCategory(800, null), "LIFR", "視程 1マイル未満");
assert.equal(flightCategory(5000, 3000), "MVFR", "視程 3マイル以上・天井 3,000ft");
assert.equal(flightCategory(5000, 800), "IFR", "天井 1,000ft 未満");
assert.equal(flightCategory(10000, 5000), "VFR");

// 電文の読み解き（設計の見本と同じ形：羽田）
const t = readMetar("METAR RJTT 201500Z 34008KT 9999 FEW030 18/09 Q1021 NOSIG");
assert.equal(t.marked, "METAR RJTT [201500Z] [34008KT] [9999] [FEW030] [18/09] [Q1021] NOSIG", "見本のように [ ] で区切る");
assert.deepEqual(t.wind, {
  dir: 340, kt: 8, gust: null, variable: false, nameJa: "北北西", nameEn: "NNW", calm: false,
  textJa: "340° 8kt", textEn: "340° 8kt",
});
assert.equal(t.vis.textJa, "10km以上");
assert.equal(t.clouds[0].textJa, "少し 3,000ft");
assert.equal(t.clouds[0].code, "FEW030");
assert.equal(t.wx, null);
assert.equal(t.tempC, 18);
assert.equal(t.dewpC, 9);
assert.equal(t.qnh, 1021);
assert.equal(t.qnhInHg, 30.15, "inHg（小さく併記する）");
assert.equal(t.fltCat, "VFR", "暖かく視程も天井もよいので VFR");
assert.equal(t.obsTime, "1500Z");

// 雨・霧・風向不定も読む
const rain = readMetar("METAR RJTT 201500Z 34008G18KT 360V070 1200 -SHRA BR BKN008 OVC015 18/17 Q1008");
assert.equal(rain.wind.gust, 18);
assert.equal(rain.wind.textJa, "340° 8kt（突風 18kt）", "突風は文に入れる（部品ごとの条件分岐ができないため）");
assert.equal(rain.wind.textEn, "340° 8kt (gusts 18kt)");
assert.equal(rain.vis.textJa, "1.2km");
assert.equal(rain.wx.textJa, "弱いにわか雨・もや", "2 つ目からも落とさない");
assert.equal(rain.wx.code, "-SHRA BR");
assert.equal(rain.wx.textEn, "Light rain showers, Mist");
assert.deepEqual(rain.wxAll.map((w) => w.code), ["-SHRA", "BR"]);
assert.equal(rain.fltCat, "LIFR", "天井 800ft で IFR、視程 1.2km（0.75マイル）で LIFR");
assert.equal(rain.obsTime, "1500Z");
const fog = readMetar("METAR RJAA 201500Z VRB02KT 0800 FG VV002 12/12 Q1005");
assert.equal(fog.wind.variable, true);
assert.equal(fog.wind.nameJa, "風向不定");
assert.equal(fog.wind.textJa, "VRB 2kt", "風向不定は VRB と出す（0° にしない）");
const calm = readMetar("METAR RJAA 201500Z 00000KT 9999 FEW030 20/10 Q1015");
assert.equal(calm.wind.textJa, "静穏");
assert.equal(calm.wind.textEn, "Calm");
assert.equal(fog.vis.textJa, "800m");
assert.equal(fog.clouds[0].cover, "VV");
assert.equal(fog.wx.textJa, "霧");
assert.equal(fog.tempC, 12);
assert.equal(fog.dewpC, 12);
const cavok = readMetar("METAR RJBB 201500Z 20015KT CAVOK 25/12 Q1015");
assert.equal(cavok.vis.textJa, "10km以上");
assert.equal(cavok.clouds[0].textJa, "5,000ft 未満に雲なし", "CAVOK は「雲なし」ではない");
assert.equal(cavok.fltCat, "VFR");

// この先の変化（TEMPO など）と備考は、いまの値に混ぜない
for (const tail of ["TEMPO 4000 SHRA BKN008", "BECMG TL0800 -RA BR", "NOSIG RMK 1CU020 A3000", "RMK Q0999 TS"]) {
  const now = readMetar(`METAR RJTT 240500Z 18005KT 9999 FEW020 12/05 Q1016 ${tail}`);
  assert.equal(now.wx, null, tail);
  assert.deepEqual(now.wxAll, []);
  assert.deepEqual(now.clouds.map((c) => c.code), ["FEW020"], tail);
  assert.equal(now.qnh, 1016);
  assert.equal(now.obsTime, "0500Z");
  assert.equal(now.obsDay, 24);
}
// 静穏の 000 は北ではない・気圧の表示は小数 2 桁
assert.equal(calm.wind.nameJa, "");
assert.equal(calm.wind.calm, true);
assert.equal(readMetar("METAR RJTT 240500Z 36005KT 9999 FEW020 12/05 Q1016").wind.nameJa, "北");
const inHg = readMetar("METAR RJTT 240500Z 36005KT 9999 FEW020 12/05 Q1016=");
assert.equal(inHg.qnhInHg, 30);
assert.equal(inHg.qnhInHgText, "30.00");
assert.equal(readMetar("").qnhInHgText, null, "空でも落ちない");

// 表：空港は重複なし、観測がなければ metar は null、いちばん新しい報告を使う
const icaos = AIRPORTS.map((a) => a.icao);
assert.equal(new Set(icaos).size, icaos.length, "ICAO が重ならない");
assert.ok(icaos.includes("RJTT") && icaos.includes("ROAH"), "既定の空港が入っている");
for (const a of AIRPORTS) assert.ok(a.name && a.long && a.nameEn && a.longEn, `${a.icao} の名前`);

const rows = [
  { icaoId: "RJTT", obsTime: 1792506600, rawOb: "METAR RJTT 201330Z 03005KT 9999 FEW020 22/20 Q1017", fltCat: "VFR", lat: 35.55, lon: 139.78 },
  { icaoId: "RJTT", obsTime: 1792508400, rawOb: "METAR RJTT 201500Z 34008KT 9999 FEW030 18/09 Q1021", fltCat: "VFR" },
];
const table = buildMetar(rows, [], Date.UTC(2026, 9, 20, 15, 10));
assert.equal(table.version, 1);
assert.equal(table.updated, Math.floor(Date.UTC(2026, 9, 20, 15, 10) / 1000));
assert.equal(table.source, "NOAA Aviation Weather Center");
const rjtt = table.airports.find((a) => a.icao === "RJTT");
assert.equal(rjtt.metar.raw, "METAR RJTT 201500Z 34008KT 9999 FEW030 18/09 Q1021", "いちばん新しい報告");
assert.equal(rjtt.at, "2026-10-21T00:00:00+09:00");
assert.equal(rjtt.atZ, "2026-10-20T15:00:00Z");
assert.equal(rjtt.lat, 35.55, "位置は報告から");
assert.equal(table.airports.find((a) => a.icao === "RJAA").metar, null, "報告がなければ null");
assert.ok(JSON.stringify(buildMetar(rows, [])).length < 100000, "100KB 未満");

// TAF は電文と発行時刻だけ持つ
const withTaf = buildMetar([], [{ icaoId: "RJTT", rawTAF: "TAF RJTT 201105Z 2012/2118 30006KT 9999 FEW020", issueTime: "2026-10-20T11:05:00.000Z" }]);
assert.equal(withTaf.airports[0].taf.raw, "TAF RJTT 201105Z 2012/2118 30006KT 9999 FEW020");
assert.equal(withTaf.airports[0].taf.marked, "TAF RJTT [201105Z] [2012/2118] [30006KT] [9999] [FEW020]");
// BECMG などの変わり目の言葉は [ ] で囲まない（設計の見本と同じ）
assert.equal(
  markGroups("TAF RJTT 181100Z 1812/1918 34010KT 9999 FEW030 BECMG 1900/1903 18006KT".split(" ")),
  "TAF RJTT [181100Z] [1812/1918] [34010KT] [9999] [FEW030] BECMG [1900/1903] [18006KT]",
);
assert.equal(withTaf.airports[0].taf.at, "2026-10-20T11:05:00.000Z");

// 風向の変動・滑走路の見え方
assert.deepEqual(parseVarying("340V020"), { from: 340, to: 20 });
for (const t of ["150V", "400V020", "34008KT", undefined]) assert.equal(parseVarying(t), null);
assert.deepEqual(parseRvr("R08/0500V1400N"), { runway: "08", m: 500, limit: null, toM: 1400, toLimit: null, trend: "N", textJa: "500m～1,400m（変化なし）", textEn: "500 m to 1,400 m (no change)" });
assert.equal(parseRvr("R34L/P2000U").textJa, "2,000m以上（よくなっている）");
assert.equal(parseRvr("R16R/M0050VP2000").textEn, "50 m or less to 2,000 m or more");
for (const t of ["R12/////", "RERA", "R1/0500", undefined]) assert.equal(parseRvr(t), null);
const bad = readMetar("METAR RJCH 250900Z 06007KT 030V090 1000 R12/2000N R30/0600D -SN FEW003 BKN008 00/M00 Q1002 TEMPO R12/0100");
assert.deepEqual(bad.windVar, { from: 30, to: 90 });
assert.deepEqual(bad.rvr.map((r) => r.runway), ["12", "30"], "TEMPO の先は入れない");
assert.equal(bad.vis.m, 1000);
assert.equal(t.windVar, null);
assert.deepEqual(t.rvr, []);

// 予報（TAF）
const at = (s) => Date.parse(s) / 1000;
const jan = readTaf("TAF RJTT 232305Z 2400/2506 34006KT 9999 FEW020 SCT050 BECMG 2400/2402 20004KT BECMG 2406/2408 32006KT TEMPO 2500/2503 FEW005 BKN008 TEMPO 2503/2506 4000 RA BR FEW005 BKN008=", at("2026-12-23T23:05:00Z"));
assert.deepEqual([jan.from, jan.to], [at("2026-12-24T00:00:00Z"), at("2026-12-25T06:00:00Z")]);
assert.deepEqual(jan.periods.map((p) => [p.type, p.fltCat]), [["BASE", "VFR"], ["BECMG", undefined], ["BECMG", undefined], ["TEMPO", "IFR"], ["TEMPO", "IFR"]], "設計の見本と同じ");
assert.equal(jan.periods[1].wind.nameJa, "南南西");
assert.deepEqual(Object.keys(jan.periods[1]), ["type", "from", "to", "wind"], "書いていないものは入れない");
assert.deepEqual(jan.periods[1].wind, { dir: 200, kt: 4, nameJa: "南南西", nameEn: "SSW" });
assert.deepEqual(jan.periods[4].wxAll.map((w) => w.textJa), ["雨", "もや"]);
// 片方しか書いていないときは、そのときの予報で補う（雲 400ft のまま視程だけ変わる → LIFR）
const mix = readTaf("TAF AMD RJCC 250505Z 2506/2612 10005KT 9999 BKN004 TEMPO 2507/2508 4000 BR BECMG 2510/2512 SCT030 TEMPO 2511/2513 4000 TEMPO 2513/2515 5000 NSW", at("2026-12-25T05:05:00Z"));
assert.deepEqual(mix.periods.map((p) => p.fltCat), ["LIFR", "LIFR", "VFR", "LIFR", "MVFR"], "BECMG は変わり終わってから効く");
// 月・年をまたぐ・24 時・FM・PROB
const fm = readTaf("TAF RJFF 311705Z 3118/0124 VRB03KT CAVOK FM010230 18015G25KT 3000 -SHRA BKN012 PROB30 TEMPO 0106/0109 TSRA PROB40 0109/0110 0800 FG", at("2026-12-31T17:05:00Z"));
assert.deepEqual([fm.from, fm.to], [at("2026-12-31T18:00:00Z"), at("2027-01-02T00:00:00Z")]);
assert.deepEqual(fm.periods.map((p) => [p.type, p.prob ?? null, p.from, p.to]), [
  ["BASE", null, fm.from, at("2027-01-01T02:30:00Z")], ["FM", null, at("2027-01-01T02:30:00Z"), fm.to],
  ["TEMPO", 30, at("2027-01-01T06:00:00Z"), at("2027-01-01T09:00:00Z")], ["PROB", 40, at("2027-01-01T09:00:00Z"), at("2027-01-01T10:00:00Z")],
]);
assert.equal(fm.periods[0].clouds[0].textJa, "5,000ft 未満に雲なし");
assert.equal(readTaf("TAF RJTT 010005Z 0100/0206 34006KT 9999", at("2027-03-01T00:05:00Z")).to, at("2027-03-02T06:00:00Z"));
assert.equal(readTaf("TAF RJTT 282305Z 0100/0206 34006KT 9999", at("2027-02-28T23:05:00Z")).from, at("2027-03-01T00:00:00Z"), "2 月の末");
for (const x of ["", "TAF RJTT NIL", "TAF AMD RJTT 250505Z 2506/2612 CNL", "TAF RJTT 250505Z 2506/2612 34006KT TEMPO 4000"]) assert.equal(readTaf(x, at("2026-12-25T05:05:00Z")), null, x);
assert.equal(readTaf("TAF RJTT 250505Z 2506/2612 34006KT", NaN), null, "発表の時刻が無ければ読まない");
assert.deepEqual(Object.keys(withTaf.airports[0].taf), ["raw", "marked", "at"], "時間帯は metar.json に入れない");
const tafs = buildTaf([{ icaoId: "RJTT", rawTAF: "TAF RJTT 201105Z 2012/2118 30006KT 9999 FEW020", issueTime: "2026-10-20T11:05:00.000Z" }, { icaoId: "RJAA", rawTAF: "TAF RJAA NIL", issueTime: "2026-10-20T11:05:00.000Z" }], 1000);
assert.deepEqual([tafs.updated, tafs.airports.map((a) => [a.icao, a.at, a.periods.length])], [1, [["RJTT", "2026-10-20T11:05:00.000Z", 1]]]);
console.log("ok");
