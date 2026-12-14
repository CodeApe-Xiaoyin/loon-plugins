# QQ阅读自动任务

支持多账号执行 QQ 阅读任务中心每日签到、限时看 3 次视频领赠币、看小视频领好礼以及静心丹炼丹免闪屏广告任务。

## 安装

```text
https://raw.githubusercontent.com/CodeApe-Xiaoyin/loon-plugins/main/plugins/qqreader.plugin
```

首次使用流程：

1. 在 Loon 中安装并启用插件，确认已开启 MitM 且信任证书（插件会自动为 `eventv3.reader.qq.com` 配置主机名）。
2. 保持插件参数「是否开启抓取重写」为开启状态，打开 **QQ 阅读 App → 我的 → 福利/任务中心**（或进入静心丹免广告活动页）。
3. 收到「Cookie 新增/更新成功」通知后即可关闭抓取开关，并在 Loon 中按需调整各项任务开关与定时表达式。

## 工作方式

QQ 阅读任务中心与静心丹活动页（`eventv3.reader.qq.com`、`ih5.reader.qq.com`）使用 WebView `Cookie`（含 `ywguid`、`ywkey`、`ywtoken` 等）与 `User-Agent` 鉴权，脚本按 `ywguid` 区分并持久化保存多账号凭证：

| 任务模块 | 核心接口 | 说明 |
| --- | --- | --- |
| Cookie 抓取 | `GET eventv3.reader.qq.com/activity/new_welfare/init` | 截取请求头中的 `Cookie` 与 `User-Agent` 并保存，不修改原请求 |
| 每日签到 | `GET eventv3.reader.qq.com/activity/new_welfare/sign` | 检查 `weekVos` 当日状态，未签则执行签到；可选开启签到弹窗视频加赠（`POST new_welfare/sign/ad_reward`） |
| 限时看 3 视频领赠币 | `GET ih5.reader.qq.com/api/comAds/scanThreeVideo?mark=0\|1&currentRound=N` | 按当前轮次执行开始上报 → 等待 → 领奖上报，完成本轮赠币下发 |
| 看小视频领好礼 | `GET ih5.reader.qq.com/api/comAds/scan?mark=0&scene=1`<br>`GET ih5.reader.qq.com/api/comAds/getGift?giftId=...&scene=1` | 按 `multiVideoRewardVo.giftInfoList` 依次领取未领取礼物，每日最多 12 个 |
| 静心丹炼丹免闪屏广告 | `GET eventv3.reader.qq.com/activity/webapp/pkg26059957/init`<br>`POST .../videoReport` → `POST .../videoFinish`<br>`POST .../exchange?level=1\|2\|3` | 每日最多炼制 10 枚静心丹，可选自动兑换 1/3/7 天免闪屏广告权益（2/5/10 丹） |

## 滑块验证与限频说明

- 当 `scanThreeVideo` 或 `comAds/getGift` 触发腾讯防水墙风控时，接口会返回 `code: -9001` 与 `checkRisk`（`该账号当前风险等级较高，请稍后再试`）。
- 脚本**不会**尝试破解或绕过滑块验证码；检测到 `-9001` 后会**立即中止当前视频任务并推送通知**，避免持续重试加重风控。此时在 QQ 阅读 App 内手动完成一次看视频与滑块验证即可恢复。
- **静心丹限频规律**：实机测出服务端连续炼化 3 枚后会返回 `code: -3`（`操作频繁，10分钟后再进行炼化`）。因此插件默认采用分 4 个时段运行（`15 8,9,10,11 * * *`）+ 单次炼丹上限 `3` + 小视频单次上限 `3`，既可稳拿每日 10 枚静心丹，又能降低触发 `-9001` 的概率。
- 建议将「单视频模拟等待秒数」保持在 `30~35` 秒（默认 `30` 秒），并将超时时间设为 `300~600` 秒（默认 `360` 秒）。
- 若脚本通知提示「Cookie 已失效」，重新打开抓取开关并进入一次「福利/任务中心」即可刷新凭证。

## 与 `qqread` 服务联动（Cookie 自动同步）

如果你同时部署了独立 Python/Docker 版 `qqread` 服务，可在 Loon 插件参数中选填：
- `Cookie同步Webhook地址`：`http(s)://<服务器地址>:8787/api/cookie`
- `Cookie同步Token`：与服务端 `WEBHOOK_TOKEN` 一致

开启抓取开关后，每次在 QQ 阅读 App 进入「福利/任务中心」触发新凭证抓取时，Loon 会自动把最新 Cookie（含 `ywguid`、`User-Agent`）通过 `POST` 同步到 `qqread` 服务端，无需手动复制粘贴。

## 验证记录

- **2026-12-14（v0.2.0）**：新增可选 Cookie Webhook 自动同步（支持与 `qqread` 服务端自动联动更新凭证）；本地 Node.js 与 Python 端到端联调通过，Loon 实机 Webhook 同步待实机复测。
- **2026-12-13（v0.1.3）**：根据 v0.1.2 实机日志测出的静心丹 3 次/10 分钟限频规律，调整默认定时为 `15 8,9,10,11 * * *`、单次炼丹与小视频上限均为 `3`、单视频等待 `30` 秒，并默认开启实机验证通过的签到视频加赠；本地模拟测试通过，分时段配置与小视频解风控效果待实机复测。
- **2026-12-13（v0.1.2）**：修正 Loon `$httpClient` 超时单位为毫秒并改用 `argument=[{...}]`。**Loon 实机已验证**：参数注入正常、签到弹窗视频加赠成功（`+5 赠币`）、静心丹连续炼丹成功（`+3 枚`，第 4 次触发 `code=-3` 10 分钟限频）、`comAds/getGift` 命中 `-9001` 风控后安全中止。
- **2026-12-13（v0.1.1）**：修复 Loon `console.log` 多参数丢弃导致日志空白的问题，兼容带外层引号的 `$argument` 并补充各视频步骤返回日志。
- **2026-12-13（v0.1.0）**：基于抓包 HAR 与任务中心/静心丹活动前端逻辑完成接口还原与本地端到端回归测试。
