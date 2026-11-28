/**
 * Yang移动咪咕-重定向
 * 基于 Yang（YanG-1989）的咪咕源进行修复。
 * 源作者仓库：https://github.com/YanG-1989/m3u
 * 原始咪咕源：https://raw.githubusercontent.com/YanG-1989/m3u/refs/heads/main/Migu.m3u
 *
 * 将调度接口返回的已知失效目标改为咪咕 CDN 主机，保留完整路径和鉴权查询参数。
 * 验证过的播放链路：M3U8 HTTP 200，首个 TS 分片 HTTP 200。
 */
(function () {
  const headers = $response.headers || {};
  let locationKey = null;
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === "location") {
      locationKey = key;
      break;
    }
  }

  if (!locationKey || typeof headers[locationKey] !== "string") {
    $done({});
    return;
  }

  const rewritten = headers[locationKey].replace(
    /^http:\/\/(?:111\.63\.118\.100:6060|heidong\.cdn\.cmvideo\.cn(?::80)?)(?=\/)/i,
    "http://cache.ott.fifalive.itv.cmvideo.cn"
  );

  if (rewritten === headers[locationKey]) {
    $done({});
    return;
  }

  headers[locationKey] = rewritten;
  $done({ headers });
})();
