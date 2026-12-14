# 插件更新记录

## 2026-12-14 · QQ阅读自动任务 · v0.2.0

### 针对的问题

搭配独立 Python/Docker 项目 `qqread` 使用时，Cookie 过期后需要手动复制 cURL/Cookie 更新环境变量，体验不够自动化。

### 本次改动

- 在 `plugins/qqreader.plugin` 新增可选参数 `QQREADER_WEBHOOK_URL` 与 `QQREADER_WEBHOOK_TOKEN`，并传给 Cookie 抓取脚本。
- 在 `scripts/qqreader.js` 的 Cookie 抓取流程中新增异步 Webhook 推送（5 秒超时、Bearer Token 鉴权、仅在新增或登录态变化/冷却期过后触发），在本地保存凭证的同时自动同步至远程 `qqread` 服务，并在通知中提示同步结果。
- 同步更新 `docs/qqreader.md`、`README.md` 及版本号 `v0.2.0`（`#!date=2026-12-14`）。

### 验证结果

Node.js 本地模拟测试通过（含 Loon 抓取脚本异步 Webhook 推送至 `qqread` 服务端端到端联调）；Loon 实机 Webhook 同步待实机复测。

## 2026-12-13 · QQ阅读自动任务 · v0.1.3

### 针对的问题

v0.1.2 实机运行测出两项服务端限制：1) 静心丹连续炼化 3 枚后，第 4 次 `videoReport` 返回 `code=-3`（`操作频繁，10分钟后再进行炼化`）；2) 18 秒视频间隔下 `comAds/getGift` 易触发 `code=-9001` 滑块风控。同时确认签到弹窗视频加赠接口在实机可直接成功领取 `+5 赠币`。

### 本次改动

- 将插件默认 `CRONEXP` 调整为 `15 8,9,10,11 * * *`（每日分 4 个时段执行），配合单次炼丹上限 `QQREADER_ALCHEMY_MAX=3` 与小视频单次上限 `QQREADER_MULTI_VIDEO_MAX=3`，规避静心丹 10 分钟限频并降低连续调用风险。
- 将默认单视频模拟等待秒数 `QQREADER_VIDEO_WAIT_SEC` 提升至 `30` 秒，更贴近真实广告观看时长。
- 默认开启实机已验证通过的签到弹窗视频加赠（`QQREADER_SIGN_AD_ENABLE=true`）。
- 同步更新脚本默认配置、`docs/qqreader.md` 实机验证记录与插件版本号 `v0.1.3`。

### 验证结果

v0.1.2 实机已验证：Loon 参数注入正常、签到弹窗视频加赠成功（`+5 赠币`）、静心丹连续炼丹成功（`+3 枚`，余丹增至 `7 枚`）且第 4 次触发 `code=-3` 限频保护、`comAds/getGift` 命中 `-9001` 风控后安全中止无死循环。v0.1.3 本地 Node.js 模拟测试全部通过，分时段定时及解除风控后的小视频领取待实机复测。

## 2026-12-13 · QQ阅读自动任务 · v0.1.2

### 针对的问题

v0.1.1 实机日志暴露两处 Loon 兼容问题：1) `[Argument]` 键值等号两侧带空格导致 `{QQREADER_*}` 占位符未被 Loon 替换；2) Loon `$httpClient` 的 `timeout` 单位为毫秒，传入 `15` 导致请求在 15ms 后即报 `LNHTTPClientDomain Code=1 "Request timeout."`。

### 本次改动

- 修正 `scripts/qqreader.js` 中 Loon `$httpClient` 超时单位为毫秒（`15000`），保留 Surge 秒级换算。
- 移除 `plugins/qqreader.plugin` `[Argument]` 等号两侧空格，并将 `[Script]` 参数传递格式改为与起点插件一致的 `argument=[{...}]`。
- 插件版本与脚本缓存参数更新为 `v0.1.2`。

### 验证结果

Node.js 本地模拟服务端到端测试通过；Loon 实机复测待完成。

## 2026-12-13 · QQ阅读自动任务 · v0.1.1

### 针对的问题

实机执行 v0.1.0 时 Loon 日志仅输出两行 `[QQ阅读]` 无正文，无法看到各任务返回详情；同时排查「看小视频领好礼」未增加的原因需要完整接口响应日志与兼容处理。

### 本次改动

- 修复 Loon `console.log` 仅输出首参数的问题，将日志参数拼接为单字符串输出。
- 兼容 Loon 传入带外层引号的 `$argument` 字符串及大写参数键，并在运行开头打印原始参数与生效配置。
- 为看 3 视频、看小视频领好礼及静心丹炼丹各步骤增加 `code` / `msg` 运行日志，便于实机定位接口返回。
- 修正 Loon/Surge `$httpClient` 超时单位（毫秒转为秒）并补齐 WebView `Sec-Fetch-*` 请求头。
- 插件版本与脚本缓存参数更新为 `v0.1.1`。

### 验证结果

Node.js 本地模拟服务端到端测试（含带外层引号的 `$argument` 解析及单字符串日志输出）全部通过；「看小视频领好礼」及全流程的 Loon 实机效果待复测。

## 2026-12-13 · QQ阅读自动任务 · v0.1.0

### 针对的问题

新增 QQ 阅读自动化任务插件，覆盖日常福利中心的每日签到、限时看 3 次视频领赠币、看小视频领好礼以及静心丹炼丹免闪屏广告任务。

### 本次改动

- 新增插件配置 `plugins/qqreader.plugin`、脚本 `scripts/qqreader.js`、图标 `icons/qqreader.jpg` 与使用说明 `docs/qqreader.md`。
- 通过 `http-request` 匹配 `eventv3.reader.qq.com/activity/(new_welfare|webapp/pkg26059957)/init` 截取 WebView `Cookie` 与 `User-Agent`，按 `ywguid` 支持多账号持久化。
- 实现每日签到（`new_welfare/sign` 及可选弹窗视频加赠 `new_welfare/sign/ad_reward`）、限时看 3 视频（`comAds/scanThreeVideo`）、看小视频领好礼（`comAds/scan` + `comAds/getGift`）及静心丹炼丹免闪屏广告（`pkg26059957/init`、`videoReport`、`videoFinish` 与可选 `exchange` 自动兑换）。
- 针对视频任务可能触发的腾讯滑块风控（`code: -9001` / `checkRisk`），检测到后立即安全中止当前任务并推送通知提醒手动验证，避免高频重试。
- 在根目录 `README.md` 插件目录中同步新增条目。

### 验证结果

Node.js 本地模拟服务端到端测试通过，覆盖 Loon 参数解析、多账号 Cookie 抓取与去重、签到+3视频+小视频好礼+静心丹炼丹及自动兑换完整链路、`-9001` 滑块风控安全中止和 Cookie 失效提示。Loon 实机复测待完成。

## 2026-12-06 · Yang移动咪咕-重定向 · v0.1.3

### 针对的问题

Loon 抓包中频道 `3000000001000008001` 请求调度地址 `gslbserv.itv.cmvideo.cn//index.m3u8`。原插件规则只匹配单斜杠路径，脚本未运行，客户端跟随原始 302 后从 `heidong.cdn.cmvideo.cn:80` 收到 Cloudflare HTTP 403。

### 本次改动

- 扩展调度响应规则以匹配一个或多个路径斜杠，覆盖抓包中的双斜杠地址。
- 插件版本和脚本缓存参数更新为 v0.1.3。

### 验证结果

本地正则回归覆盖单斜杠和 HAR 中的双斜杠 URL，并验证重定向脚本保留播放路径及查询参数。原 HAR 中该频道的三次直接访问均返回 HTTP 403。补丁后的 Loon 实机复测待完成。

## 2026-11-28 · Yang移动咪咕-重定向 · v0.1.2

### 针对的问题

咪咕调度将 302 目标改为 `heidong.cdn.cmvideo.cn:80`，直接访问返回 HTTP 403。

### 本次改动

- 将新的跳转目标纳入改写规则，同时识别旧的 `111.63.118.100:6060`，保留原始播放路径和查询参数。
- 给脚本 URL 加上版本号，供 Loon 更新时拉取新脚本。

### 验证结果

4 个频道经移动 CDN 获取的 M3U8 和首个 TS 分片均返回 HTTP 200，`ffprobe` 确认分片包含视频与音频轨。Loon 实机待复测。

## 2026-11-21 · Yang移动咪咕-重定向 · v0.1.1

### 针对的问题

补充源作者说明，明确该修复基于 Yang（YanG-1989）的咪咕源。

### 本次改动

- 在脚本和插件注释中标注基于 Yang 咪咕源进行修复。
- 添加源作者仓库与原始 M3U 地址。
- 根目录 README 保持插件使用入口，不加入源作者仓库链接。

### 验证结果

保留原有 M3U8 HTTP 200、首个 TS 分片 HTTP 200 的真实验证结果。

## 2026-11-15 · 海角视频解锁 · v0.3.4

### 针对的问题

v0.3.3 实机：正文出现「立即观看完整视频」按钮，但打开只能播 30 秒预览。抓包显示补链请求 `success:true`，返回的 `remoteUrl` 仍是 `_preview.m3u8`。

按参数归类四份 HAR 的全部补链请求：`resource_id=2174028` + `line=normal1` 返回真实 m3u8（2/2）；真实帖子 ID + 空 `line` 返回 preview（3/3）。v0.3.2 起改用真实帖子 ID，等于让服务端走正常购买校验，因此只发预览。上游写死的 `2174028` 与帖子不匹配，服务端跳过校验返回附件原始地址，这是解锁的实际机制。

### 本次改动

- 补链请求的 `resource_id` 与 `line` 恢复上游取值（`2174028` / `normal1`）。
- 保留请求头复刻与重试、递归防护与地址复用。
- 版本标记更新为 v0.3.4。

### 验证结果

Node 环境重放确认请求体为 `{"id":14320944,"resource_id":2174028,"resource_type":"topic","line":"normal1"}`；三条既有路径（普通改写、自身请求放行、已有地址复用）无回归。手机端完整播放待实机复测。

---

## 2026-11-15 · 海角视频解锁 · v0.3.3

### 针对的问题

v0.3.2 实机：补链请求的 UA、Referer、`resource_id` 已与页面一致，重试也能拿到 HTTP 200，但正文仍未注入。抓包显示补链的 200 响应为 `{"isEncrypted":false,"success":false,"errorCode":0,"data":null}`，服务端拒绝了请求。

原因是 v0.3.2 从 URL 提取的帖子 ID 为字符串，请求体是 `"resource_id":"2259191"`；页面自身请求为数值 `resource_id:2259191`。类型不一致导致服务端返回 `success:false`，脚本取不到 `data`。

### 本次改动

- `resource_id` 改为数值传递。
- 版本标记更新为 v0.3.3。

### 验证结果

Node 环境重放确认请求体为 `{"id":14320944,"resource_id":2297225,"resource_type":"topic","line":""}`；解锁字段写回、自身请求放行、已有可用地址复用三条路径均未回归。手机端效果待实机复测。

---

## 2026-11-15 · 海角视频解锁 · v0.3.2

### 针对的问题

v0.3.1 实机仍不稳定，只有个别视频能解锁。抓包对比脚本与页面各自发出的 `POST /api/attachment`：脚本用固定 `resource_id: 2174028`、`line: normal1`、Windows Chrome UA，且无 `Accept-Language`、`Referer`；页面用帖子 ID、空 `line`、iPhone Safari UA。页面请求稳定返回真实 m3u8，脚本请求多数失败（`status=0`、`wait=-1`、约 220ms 结束、`mitmHost` 为空）。

### 本次改动

- 补链请求的 `User-Agent`、`Accept`、`Accept-Language`、`Referer` 取自原请求。
- `resource_id` 改为从 `topic` URL 提取帖子 ID，`line` 置空。
- 补链失败重试 3 次，间隔 300ms。
- 版本标记更新为 v0.3.2。

### 验证结果

Node 环境重放确认：补链请求的 `resource_id` 为帖子 ID、`line` 为空、UA 与 Referer 取自原请求；补链连续失败时解锁字段仍正常写回；带 `X-HJ-Internal` 的自身请求与已有可用地址两种情况均不发起补链。手机端效果待实机复测。

---

## 2026-11-15 · 海角视频解锁 · v0.3.1

### 针对的问题

v0.3.0 实机测试：个别视频可播放，其余视频只出预览。抓包显示 m3u8 改写已正常（`ts10` 与 `0ts10` 两条线路均命中），差异在接口改写环节。

脚本自身发出的 `POST /api/attachment` 会被本插件规则再次匹配，Loon 日志中出现 `Trigger http-response(body) script:海角·接口`，形成递归。该链路有时走完（该帖解锁成功），有时直接失败（`status=0`、`wait=-1`、无日志），失败的帖拿不到真实地址，正文不注入入口。

### 本次改动

- 脚本入口检查 `X-HJ-Internal` 请求头，命中则原样放行，不再处理脚本自身发起的请求，消除递归。
- `topic` 处理时，若附件 `remoteUrl` 已是可用的非 preview 地址，直接复用，不再发起嵌套请求。
- 版本标记更新为 v0.3.1。

### 验证结果

Node 环境重放三种输入均符合预期：普通 topic 请求 `purchased=true`、`is_buy=true` 且响应已改写；带 `X-HJ-Internal` 的自身请求原样返回且未发起嵌套请求；附件已有可用非 preview 地址时直接复用、嵌套请求次数为 0。手机端效果待实机复测。

---

## 2026-11-15 · 海角视频解锁 · v0.3.0

### 针对的问题

上游 Yu9191 Rewrite 的 Build 2026-08-22 在 Loon 3.5.3 手机端解锁失效：付费与金币帖仍显示未购买，广告位未清空，视频无法播放。同一份脚本在 macOS Surge 上功能正常。

依据 2026-11-15 的两份 HAR 定位到两个原因：

- 脚本在 `topic` 处理器内自行发起的 `POST /api/attachment` 在 Loon 上 4 次全部失败（`status=0`、`state=失败`、`mitmHost` 为空）。异常抛出后响应体写回语句执行不到，外层兜底把 `$request` 当作响应交回 Loon，最终返回未解锁的原始数据。
- 手机端 m3u8 请求打到 `0ts10.<域名>` 这类带线路前缀的主机，旧 pattern `^https?:\/\/ts\d+\.` 匹配不到，脚本未挂载，key URI 停留在 `enc_*.key`。该类主机上也没有 `<m3u8 同名>.jpg` 的 secret，需要回落到无前缀主机。

### 本次改动

- 新增 `plugins/haijiao.plugin`、`scripts/haijiao.js` 与 `docs/haijiao.md`，插件改用 Loon 新版 Script 语法。
- 脚本两处 `await f(...)` 增加 `.catch(()=>null)`，嵌套请求失败不再中断响应改写。
- `Promise.all([m(i),w(c)])` 增加 `.catch(()=>[])`，secret / key 下载失败按无 key 处理。
- 取 m3u8 同名 `.jpg` secret 时去掉主机名前导 `0`。
- m3u8 规则放宽为 `^https?:\/\/[^\/]*\.hj\d+\.top\/.*\.m3u8$`，MitM 增加对应通配域名。
- 保留上游署名，本仓库改动署名“落痕”，插件更新日期设为 `2026-11-15`。

### 验证结果

已用 HAR 中的真实响应体在 Node 环境重放修复前后脚本：修复前 `$done` 收到的是 `$request` 对象（`body` 为空），修复后收到 `{status, headers, body}`，`currentUserPurchased` 与 `sale.is_buy` 均已写回。m3u8 规则与 MitM 通配已静态核对。手机端解锁与播放效果待实机复测。

---

## 2026-11-12 · 直播吧去广告 · v0.2.0

### 针对的问题

用户反馈可莉版直播吧插件的首页、开屏广告拦截失效，其他已有功能仍有效。原规则处理多个页面接口，用户提供的广告配置拦截针对 `a.qiumibao.com/activities/config.php`。

### 本次改动

- 将落痕的广告配置响应脚本合并进可莉版插件，禁用 `advert_list` 中的广告位，并将开屏、插屏备选开关改为 `disable`。
- 可莉的 14 条复写规则与七个 MitM 域名随合并版发布。
- 统一安装与更新入口为 `plugins/kelee/Zhibo8_remove_ads.plugin`，移除早期独立版入口。
- 插件署名为“可莉🅥, 落痕”，源文件和使用说明记录双方贡献。
- 插件更新日期设为 `2026-11-12`。

### 验证结果

已核对全部 14 条原有复写规则和 MitM 域名列表，检查脚本语法、接口匹配、29 个广告位的响应改写及异常响应处理。合并后的首页、开屏与其他页面效果待手机端实机复测。

## 2026-11-21 · Yang移动咪咕-重定向 · v0.1.0

### 针对的问题

移动咪咕原始 M3U 地址的调度接口返回 `111.63.118.100:6060`，直接跟随后返回 404，导致直播无法播放。

### 本次改动

- 新增 `plugins/Yang_migu_redirect.plugin`，使用中国移动咪咕视频官方图标，不修改原始 M3U 文件。
- 使用 HTTP 响应脚本改写调度接口的 `Location`，只替换坏 IP 和端口，保留完整路径及鉴权查询参数。
- 添加 `cache.ott.fifalive.itv.cmvideo.cn` 到 `base-v4v6-cm-miguvideo.e.cdn.chinamobile.com` 的 Host 映射。

### 验证结果

2026-11-21 使用 Yang移动咪咕频道 `3000000020000011523` 验证。改写后的 M3U8 返回 HTTP 200，首个 TS 分片返回 HTTP 200，Content-Type 为 `video/mp2t`，文件头为 MPEG-TS。
