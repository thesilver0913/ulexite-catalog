// Ulexite の共通サーバー。各アプリのデータを作り、GitHub Pages（docs/v1/）に JSON で書き出す。
// 動画の一覧（videos）・共通の feed（common）・天気（weather）・天気の地図（map）・航空気象（metar）。
// アプリのカタログなどは、仕事（job）を足して同じ Worker に相乗りさせる。
// 手動で動かすときは POST /run?job=videos（Authorization: Bearer RUN_TOKEN）。&force を付けると、変わっていなくても書き出す。
// 不具合の報告フォームの受け口は POST /v1/contact（src/contact.js。サイトから送る）。
// 同じ分の仕事の書き出しは1コミットにまとめる（beginBatch / flushBatch。Pages のビルドが重ならないように）。

import { beginBatch, flushBatch, dispatchWorkflow } from "./github.js";
import { runVideos, runVideosRefresh } from "./videos.js";
import { runCommon } from "./common.js";
import { runWeather, runWeatherBatch, publishWeather, BATCHES } from "./weather.js";
import { runMap } from "./map.js";
import { runMetar } from "./metar.js";
import { runRates } from "./rates.js";
import { handleContact, cleanupReports } from "./contact.js";
import { handleSubmit, cleanupSubmissions } from "./submit.js";
import { runRadioPoll, runRadioPublish, handleRadioRegister } from "./radio.js";

// cron は1分おきの1つだけ（wrangler.toml）。その分にやる仕事をここで決め、順番に動かす。
// 別々の cron にすると同じ分に並んで動き、Pages のブランチを上書きし合って片方の書き出しが消えるため。
// 外への読み込みは1回50件まで（無料プラン）なので、重い仕事の分は組み合わせを絞る。
// 時差の表（timezones）は計算が重いので Worker では作らず、GitHub Actions が作る。
export function jobsAt(date) {
  const h = date.getUTCHours(), m = date.getUTCMinutes();
  if (m === 0 && (h === 3 || h === 15)) return [(env) => runVideos(env)]; // 日本時間の 12時・24時。共通の feed は次の分に回す
  const jobs = [(env) => runCommon(env)]; // 1分おきに確かめ、変わったときだけ書き出す
  if (m >= 15 && m < 15 + BATCHES) jobs.push((env) => runWeatherBatch(env, m - 15)); // 毎時15〜18分に天気を15件ずつ読む
  if (m === 15 + BATCHES) jobs.push((env) => publishWeather(env));                 // 19分にまとめて書き出す
  if (m % 20 === 5) jobs.push((env) => runMap(env));                                // 天気の地図（20分おき。変わったときだけ書き出す）
  if (m % 30 === 20) jobs.push((env) => runMapImages(env));                         // 地図の画像を作る Actions を起こす（30分おき。約3分で配られ、25分の map に間に合う）
  if (m % 10 === 7) jobs.push((env) => runMetar(env));                              // 航空気象（10分おき。変わったときだけ書き出す）
  if (m % 5 === 4) jobs.push((env) => runRadioPoll(env));                            // ラジオの曲名を読む（5分おき。天気の15〜18分は避ける）
  if (m % 15 === 4) jobs.push((env) => runRadioPublish(env));                        // ラジオの feed を書き出す（15分おき。変わったときだけ）
  if (m === 11) jobs.push((env) => runVideosRefresh(env));                          // 動画の候補を古い順に1250本取り直す（毎時。書き出しはしない）
  if (m === 32 && h % 6 === 0) jobs.push((env) => runRates(env));                   // 両替用の為替レート（1日4回。変わったときだけ書き出す）
  if (h === 4 && m === 30) jobs.push(cleanupReports, cleanupSubmissions);           // 不具合の報告と掲載の申請の古い行（1年より前）を消す
  return jobs;
}

const runMapImages = (env) => dispatchWorkflow(env, "map-images"); // .github/workflows/map-images.yml

const JOBS = {
  videos: runVideos, videosrefresh: runVideosRefresh, common: runCommon, weather: runWeather, map: runMap, mapimages: runMapImages, metar: runMetar,
  rates: runRates,
  radio: runRadioPoll, radiopublish: runRadioPublish,
};

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      // 同じ分に走る仕事の書き出しは1コミットにまとめる（Pages のビルドが重なって失敗するのを減らす）
      beginBatch(env);
      try {
        for (const job of jobsAt(new Date(event.scheduledTime)))
          try { await job(env); } catch (e) { console.log(e.message); } // 1つ失敗してもほかは動かす
      } finally {
        try { await flushBatch(env); } catch (e) { console.log("publish failed: " + e.message); }
      }
    })());
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    // 不具合の報告フォーム（POST と、ブラウザの事前確認の OPTIONS）
    if (url.pathname === "/v1/contact") return handleContact(request, env);
    // アプリの掲載の申請フォーム
    if (url.pathname === "/v1/submit-app") return handleSubmit(request, env);
    // ラジオの局の登録（「テレビを作り直す」ときにエディタから送る）
    if (url.pathname === "/v1/register/radio") return handleRadioRegister(request, env);
    if (request.method === "POST" && url.pathname === "/run") {
      if (!env.RUN_TOKEN || request.headers.get("Authorization") !== `Bearer ${env.RUN_TOKEN}`)
        return new Response("forbidden", { status: 403 });
      const job = JOBS[url.searchParams.get("job") ?? "videos"];
      if (!job) return new Response("unknown job", { status: 404 });
      beginBatch(env);
      try {
        const result = await job(env, { force: url.searchParams.has("force") });
        const flushed = await flushBatch(env);
        return Response.json({ ...result, published: flushed });
      } catch (e) {
        try { await flushBatch(env); } catch {}
        return Response.json({ error: e.message }, { status: 500 }); // 秘密の値はメッセージに含めない
      }
    }
    return new Response("Ulexite server");
  },
};
