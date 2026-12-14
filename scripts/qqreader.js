/**
 * QQ阅读自动任务脚本 (支持 Loon / Surge / Quantumult X / Shadowrocket / Node.js)
 *
 * 功能列表:
 * 1. 自动抓取并保存多账号 WebView Cookie (基于 ywguid 区分账号)
 * 2. 每日签到 (new_welfare/sign) + 可选签到弹窗视频加赠 (new_welfare/sign/ad_reward)
 * 3. 限时任务：看 3 次视频领赠币 (ih5 /api/comAds/scanThreeVideo)
 * 4. 看小视频领好礼 (ih5 /api/comAds/scan + /api/comAds/getGift，每日最多 12 次)
 * 5. 免除闪屏广告：静心丹炼丹视频任务 (pkg26059957，每日最多 10 次) + 可选自动兑换免广告天数
 *
 * 风控说明:
 * - 当接口返回 code === -9001（触发腾讯防水墙滑块验证）时，脚本会立即中止当前视频任务并推送通知，
 *   提醒用户在 QQ 阅读 App 内手动完成一次验证，避免高频重试导致账号风控加重。
 */

const SCRIPT_NAME = "QQ阅读";
const STORE_KEY = "qqreader_accounts_v1";
const CAPTURE_NOTIFY_COOLDOWN_MS = 10 * 60 * 1000; // 10 分钟内同账号未变更登录态不重复弹抓取通知

const DEFAULT_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) QQReader";

const ALCHEMY_TIERS = {
  1: { level: 1, cost: 2, days: 1 },
  2: { level: 2, cost: 5, days: 3 },
  3: { level: 3, cost: 10, days: 7 },
};

const DEFAULT_CONFIG = {
  debug: false,
  signEnable: true,
  signAdEnable: true,
  threeVideoEnable: true,
  multiVideoEnable: true,
  multiVideoMax: 3,
  alchemyEnable: true,
  alchemyMax: 3,
  alchemyExchangeLevel: 0, // 0=不兑换, 1=2丹换1天, 2=5丹换3天, 3=10丹换7天
  videoWaitSec: 30,
  webhookUrl: "",
  webhookToken: "",
  // 允许在本地测试时覆盖 API 基地址
  eventv3Base: "https://eventv3.reader.qq.com",
  ih5Base: "https://ih5.reader.qq.com",
};

// ============================================================================
// 跨平台运行环境封装 (Loon / Surge / QX / Shadowrocket / Node.js)
// ============================================================================

function createEnv(name) {
  const isLoon = typeof $loon !== "undefined";
  const isSurge = typeof $httpClient !== "undefined" && !isLoon;
  const isQuanX = typeof $task !== "undefined";
  const isNode = typeof module !== "undefined" && typeof process !== "undefined";

  let nodeStorePath = null;
  let fs = null;
  if (isNode) {
    fs = require("fs");
    nodeStorePath = process.env.QQREADER_STORE_FILE || ".qqreader_store.json";
  }

  function readNodeStore() {
    if (!isNode) return {};
    try {
      if (fs.existsSync(nodeStorePath)) {
        return JSON.parse(fs.readFileSync(nodeStorePath, "utf8"));
      }
    } catch (_) {}
    return {};
  }

  function writeNodeStore(obj) {
    if (!isNode) return false;
    try {
      fs.writeFileSync(nodeStorePath, JSON.stringify(obj, null, 2), "utf8");
      return true;
    } catch (_) {
      return false;
    }
  }

  function formatArgs(args) {
    return args
      .map((a) => {
        if (typeof a === "string") return a;
        try {
          return JSON.stringify(a);
        } catch (_) {
          return String(a);
        }
      })
      .join(" ");
  }

  return {
    name,
    isLoon,
    isSurge,
    isQuanX,
    isNode,
    debugEnabled: false,

    log(...args) {
      // Loon / Surge 的 console.log 仅支持单参数，必须拼接为单个字符串
      console.log(`[${this.name}] ${formatArgs(args)}`);
    },

    debug(...args) {
      if (this.debugEnabled) {
        console.log(`[${this.name}][DEBUG] ${formatArgs(args)}`);
      }
    },

    getData(key) {
      if (isLoon || isSurge) return $persistentStore.read(key);
      if (isQuanX) return $prefs.valueForKey(key);
      if (isNode) {
        const store = readNodeStore();
        return store[key] !== undefined ? store[key] : null;
      }
      return null;
    },

    setData(key, val) {
      const strVal = typeof val === "string" ? val : JSON.stringify(val);
      if (isLoon || isSurge) return $persistentStore.write(strVal, key);
      if (isQuanX) return $prefs.setValueForKey(strVal, key);
      if (isNode) {
        const store = readNodeStore();
        store[key] = strVal;
        return writeNodeStore(store);
      }
      return false;
    },

    notify(title, subtitle = "", body = "") {
      if (isLoon || isSurge) {
        $notification.post(title, subtitle, body);
      } else if (isQuanX) {
        $notify(title, subtitle, body);
      } else {
        console.log(`\n========== ${title} ==========`);
        if (subtitle) console.log(subtitle);
        if (body) console.log(body);
        console.log("==============================\n");
      }
    },

    httpRequest(options) {
      const method = (options.method || "GET").toUpperCase();
      const timeoutMs = options.timeout || 15000;
      const reqOpts = {
        url: options.url,
        headers: options.headers || {},
      };
      if (method !== "GET" && method !== "HEAD") {
        reqOpts.body = options.body !== undefined ? options.body : "";
      }

      if (isLoon || isSurge) {
        // Loon $httpClient 的 timeout 单位为毫秒，Surge 为秒
        reqOpts.timeout = isLoon ? timeoutMs : Math.max(5, Math.round(timeoutMs / 1000));
        return new Promise((resolve, reject) => {
          const fn = method === "POST" ? $httpClient.post : $httpClient.get;
          fn(reqOpts, (err, resp, data) => {
            if (err) return reject(new Error(String(err)));
            resolve({
              status: resp ? resp.status || resp.statusCode || 0 : 0,
              headers: (resp && resp.headers) || {},
              body: data || "",
            });
          });
        });
      }

      if (isQuanX) {
        return $task.fetch({ ...reqOpts, method }).then((resp) => ({
          status: resp.statusCode || 0,
          headers: resp.headers || {},
          body: resp.body || "",
        }));
      }

      if (isNode) {
        return fetch(reqOpts.url, {
          method,
          headers: reqOpts.headers,
          body: method === "GET" || method === "HEAD" ? undefined : reqOpts.body,
          signal: AbortSignal.timeout(timeoutMs),
        }).then(async (resp) => ({
          status: resp.status,
          headers: Object.fromEntries(resp.headers.entries()),
          body: await resp.text(),
        }));
      }

      return Promise.reject(new Error("Unsupported runtime environment"));
    },

    done(val = {}) {
      if (typeof $done === "function") {
        $done(val);
      }
    },
  };
}

// ============================================================================
// 工具函数 & 参数解析
// ============================================================================

function toBool(v, fallback) {
  if (typeof v === "boolean") return v;
  if (v === undefined || v === null || v === "") return fallback;
  const s = String(v).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(s)) return true;
  if (["false", "0", "no", "off"].includes(s)) return false;
  return fallback;
}

function toInt(v, fallback, min, max) {
  if (v === undefined || v === null || v === "") return fallback;
  const n = parseInt(String(v).trim(), 10);
  if (Number.isNaN(n)) return fallback;
  let out = n;
  if (min !== undefined && out < min) out = min;
  if (max !== undefined && out > max) out = max;
  return out;
}

function parseArguments(rawArg) {
  const cfg = { ...DEFAULT_CONFIG };
  const map = {};

  if (rawArg && typeof rawArg === "object") {
    Object.assign(map, rawArg);
  } else if (typeof rawArg === "string" && rawArg.trim()) {
    let trimmed = rawArg.trim();
    // 兼容 Loon 保留 argument="..." 外层引号的情况
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      trimmed = trimmed.slice(1, -1).trim();
    }
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      // 兼容 Loon 位置参数格式: argument=[{DEBUG},{SIGN},...]
      const items = trimmed
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""));
      // 兼容 http-request 简短位置参数: [debug, webhookUrl, webhookToken]
      const positionalKeys =
        items.length <= 3
          ? ["debug", "webhookUrl", "webhookToken"]
          : [
              "debug",
              "signEnable",
              "signAdEnable",
              "threeVideoEnable",
              "multiVideoEnable",
              "multiVideoMax",
              "alchemyEnable",
              "alchemyMax",
              "alchemyExchangeLevel",
              "videoWaitSec",
            ];
      items.forEach((val, idx) => {
        if (positionalKeys[idx] && val !== "") {
          map[positionalKeys[idx]] = val;
        }
      });
    } else if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        Object.assign(map, JSON.parse(trimmed));
      } catch (_) {}
    } else {
      // 推荐的 key=value&key2=value2 格式
      trimmed.split("&").forEach((pair) => {
        if (!pair) return;
        const eqIdx = pair.indexOf("=");
        if (eqIdx === -1) return;
        const k = decodeURIComponent(pair.slice(0, eqIdx).trim());
        const v = decodeURIComponent(pair.slice(eqIdx + 1).trim());
        map[k] = v;
      });
    }
  }

  // Node.js 环境变量覆盖，便于本地调试
  if (typeof process !== "undefined" && process.env) {
    const envMap = {
      QQREADER_DEBUG: "debug",
      QQREADER_SIGN_ENABLE: "signEnable",
      QQREADER_SIGN_AD_ENABLE: "signAdEnable",
      QQREADER_THREE_VIDEO_ENABLE: "threeVideoEnable",
      QQREADER_MULTI_VIDEO_ENABLE: "multiVideoEnable",
      QQREADER_MULTI_VIDEO_MAX: "multiVideoMax",
      QQREADER_ALCHEMY_ENABLE: "alchemyEnable",
      QQREADER_ALCHEMY_MAX: "alchemyMax",
      QQREADER_ALCHEMY_EXCHANGE_LEVEL: "alchemyExchangeLevel",
      QQREADER_VIDEO_WAIT_SEC: "videoWaitSec",
      QQREADER_WEBHOOK_URL: "webhookUrl",
      QQREADER_WEBHOOK_TOKEN: "webhookToken",
      QQREADER_EVENTV3_BASE: "eventv3Base",
      QQREADER_IH5_BASE: "ih5Base",
    };
    Object.entries(envMap).forEach(([envKey, cfgKey]) => {
      if (process.env[envKey] !== undefined) {
        map[cfgKey] = process.env[envKey];
      }
    });
  }

  cfg.debug = toBool(map.debug ?? map.QQREADER_DEBUG, cfg.debug);
  cfg.signEnable = toBool(map.signEnable ?? map.sign ?? map.QQREADER_SIGN_ENABLE, cfg.signEnable);
  cfg.signAdEnable = toBool(map.signAdEnable ?? map.signAd ?? map.QQREADER_SIGN_AD_ENABLE, cfg.signAdEnable);
  cfg.threeVideoEnable = toBool(map.threeVideoEnable ?? map.threeVideo ?? map.QQREADER_THREE_VIDEO_ENABLE, cfg.threeVideoEnable);
  cfg.multiVideoEnable = toBool(map.multiVideoEnable ?? map.multiVideo ?? map.QQREADER_MULTI_VIDEO_ENABLE, cfg.multiVideoEnable);
  cfg.multiVideoMax = toInt(map.multiVideoMax ?? map.QQREADER_MULTI_VIDEO_MAX, cfg.multiVideoMax, 1, 12);
  cfg.alchemyEnable = toBool(map.alchemyEnable ?? map.alchemy ?? map.QQREADER_ALCHEMY_ENABLE, cfg.alchemyEnable);
  cfg.alchemyMax = toInt(map.alchemyMax ?? map.QQREADER_ALCHEMY_MAX, cfg.alchemyMax, 1, 10);
  cfg.alchemyExchangeLevel = toInt(
    map.alchemyExchangeLevel ?? map.exchangeLevel ?? map.QQREADER_ALCHEMY_EXCHANGE_LEVEL,
    cfg.alchemyExchangeLevel,
    0,
    3
  );
  cfg.videoWaitSec = toInt(map.videoWaitSec ?? map.QQREADER_VIDEO_WAIT_SEC, cfg.videoWaitSec, 0, 60);
  const rawWhUrl = map.webhookUrl ?? map.QQREADER_WEBHOOK_URL;
  if (rawWhUrl !== undefined && rawWhUrl !== null) {
    cfg.webhookUrl = String(rawWhUrl).trim();
  }
  const rawWhToken = map.webhookToken ?? map.QQREADER_WEBHOOK_TOKEN;
  if (rawWhToken !== undefined && rawWhToken !== null) {
    cfg.webhookToken = String(rawWhToken).trim();
  }
  if (map.eventv3Base) cfg.eventv3Base = String(map.eventv3Base).replace(/\/+$/, "");
  if (map.ih5Base) cfg.ih5Base = String(map.ih5Base).replace(/\/+$/, "");

  return cfg;
}

function getHeaderCI(headers, name) {
  if (!headers) return "";
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) {
      return headers[k] || "";
    }
  }
  return "";
}

function parseCookieMap(cookieStr) {
  const out = {};
  if (!cookieStr) return out;
  cookieStr.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  });
  return out;
}

function maskUid(uid) {
  const s = String(uid || "");
  if (s.length <= 4) return s;
  return `${s.slice(0, 3)}***${s.slice(-3)}`;
}

function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitVideoDuration(waitSec, env) {
  if (waitSec <= 0) return;
  // 附带 0~2 秒随机抖动，模拟自然观看时长
  const jitterMs = Math.floor(Math.random() * 2000);
  const totalMs = waitSec * 1000 + jitterMs;
  env.debug(`等待视频时长 ${(totalMs / 1000).toFixed(1)}s...`);
  await sleep(totalMs);
}

function formatExpiry(ts) {
  const n = Number(ts || 0);
  if (!n || n <= 0) return "暂无";
  const ms = n < 1e12 ? n * 1000 : n;
  const d = new Date(ms);
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isRiskCheckResponse(res) {
  if (!res || typeof res !== "object") return false;
  if (Number(res.code) === -9001) return true;
  if (res.checkRisk || (res.data && res.data.checkRisk)) return true;
  return false;
}

// ============================================================================
// 账号存取与 Cookie 抓取
// ============================================================================

function loadAccounts(env) {
  const raw = env.getData(STORE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    env.log("解析已保存账号失败，将重置:", e.message);
    return [];
  }
}

function saveAccounts(env, accounts) {
  return env.setData(STORE_KEY, JSON.stringify(accounts));
}

async function syncCookieToWebhook(env, account, config) {
  if (!config || !config.webhookUrl || !/^https?:\/\//i.test(config.webhookUrl)) {
    return null;
  }
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
  };
  if (config.webhookToken) {
    headers.Authorization = `Bearer ${config.webhookToken}`;
  }
  try {
    const resp = await env.httpRequest({
      method: "POST",
      url: config.webhookUrl,
      headers,
      body: JSON.stringify({
        ywguid: account.ywguid,
        cookie: account.cookie,
        userAgent: account.userAgent,
        source: "loon",
        updatedAt: account.updatedAt,
      }),
      timeout: 5000,
    });
    if (resp.status >= 200 && resp.status < 300) {
      env.log(`Webhook 同步成功 (HTTP ${resp.status}): ${config.webhookUrl}`);
      return { ok: true, msg: "已同步至远程 qqread 服务" };
    }
    env.log(`Webhook 同步失败 (HTTP ${resp.status}): ${String(resp.body).slice(0, 120)}`);
    return { ok: false, msg: `远程同步失败(HTTP ${resp.status})` };
  } catch (err) {
    env.log("Webhook 同步异常:", err.message);
    return { ok: false, msg: `远程同步异常(${err.message})` };
  }
}

async function handleCookieCapture(env, request, config = {}) {
  try {
    const headers = (request && request.headers) || {};
    const cookie = getHeaderCI(headers, "cookie");
    const userAgent = getHeaderCI(headers, "user-agent") || DEFAULT_UA;

    if (!cookie) {
      env.debug("请求中未包含 Cookie，跳过抓取");
      return;
    }

    const ckMap = parseCookieMap(cookie);
    const ywguid = ckMap.ywguid;
    const ywkey = ckMap.ywkey || "";
    const ywtoken = ckMap.ywtoken || "";

    if (!ywguid || (!ywkey && !ywtoken)) {
      env.debug("Cookie 缺少 ywguid 或 ywkey/ywtoken（可能是游客态），跳过抓取");
      return;
    }

    const accounts = loadAccounts(env);
    const now = Date.now();
    const idx = accounts.findIndex((a) => String(a.ywguid) === String(ywguid));

    let shouldNotify = false;
    let actionLabel = "新增";
    let savedAccount;

    if (idx === -1) {
      savedAccount = {
        ywguid: String(ywguid),
        cookie,
        userAgent,
        updatedAt: now,
        lastNotifyAt: now,
      };
      accounts.push(savedAccount);
      shouldNotify = true;
    } else {
      const prev = accounts[idx];
      const prevCk = parseCookieMap(prev.cookie);
      const authChanged = prevCk.ywkey !== ywkey || prevCk.ywtoken !== ywtoken;
      const cooldownPassed = now - (prev.lastNotifyAt || 0) > CAPTURE_NOTIFY_COOLDOWN_MS;

      savedAccount = {
        ...prev,
        cookie,
        userAgent,
        updatedAt: now,
        lastNotifyAt: authChanged || cooldownPassed ? now : prev.lastNotifyAt || 0,
      };
      accounts[idx] = savedAccount;
      actionLabel = "更新";
      shouldNotify = authChanged || cooldownPassed;
    }

    saveAccounts(env, accounts);
    env.log(`${actionLabel}账号 Cookie 成功: ywguid=${maskUid(ywguid)} (共 ${accounts.length} 个账号)`);

    let syncResult = null;
    if (shouldNotify && config && config.webhookUrl) {
      syncResult = await syncCookieToWebhook(env, savedAccount, config);
    }

    if (shouldNotify) {
      const syncText = syncResult ? `；${syncResult.msg}` : "";
      env.notify(
        `${SCRIPT_NAME} - Cookie ${actionLabel}成功`,
        `账号 ${maskUid(ywguid)} (共 ${accounts.length} 个账号)`,
        `已保存 WebView 鉴权凭证${syncText}。`
      );
    }
  } catch (err) {
    env.log("抓取 Cookie 异常:", err.message);
  }
}

// ============================================================================
// QQ 阅读 API 客户端
// ============================================================================

function createClient(env, account, config) {
  const ua = account.userAgent || DEFAULT_UA;
  const cookie = account.cookie;

  async function requestJson({ method = "GET", url, origin, referer, secFetchSite, body }) {
    const headers = {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh-Hans;q=0.9",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Dest": "empty",
      "User-Agent": ua,
      Cookie: cookie,
    };
    if (secFetchSite) headers["Sec-Fetch-Site"] = secFetchSite;
    if (origin) headers.Origin = origin;
    if (referer) headers.Referer = referer;

    env.debug(`--> ${method} ${url}`);
    const resp = await env.httpRequest({ method, url, headers, body });
    env.debug(`<-- [${resp.status}] ${url} :: ${String(resp.body).slice(0, 400)}`);

    if (!resp.body) {
      return { code: -999, msg: `空响应 (HTTP ${resp.status})` };
    }
    try {
      const parsed = JSON.parse(resp.body);
      if (parsed && typeof parsed === "object" && parsed._httpStatus === undefined) {
        parsed._httpStatus = resp.status;
      }
      return parsed;
    } catch (_) {
      return { code: -998, msg: `JSON 解析失败 (HTTP ${resp.status})`, _raw: String(resp.body).slice(0, 120) };
    }
  }

  const welfareHeaders = {
    origin: "https://ih5.reader.qq.com",
    referer: "https://ih5.reader.qq.com/",
    secFetchSite: "same-site",
  };

  const ih5Headers = {
    referer: "https://ih5.reader.qq.com/h5/taskCenter",
    secFetchSite: "same-origin",
  };

  const alchemyHeaders = {
    origin: "https://iyuedu.reader.qq.com",
    referer: "https://iyuedu.reader.qq.com/",
    secFetchSite: "same-site",
  };

  return {
    // 任务中心初始化
    welfareInit() {
      return requestJson({
        url: `${config.eventv3Base}/activity/new_welfare/init?notify=1`,
        ...welfareHeaders,
      });
    },

    // 每日签到
    welfareSign() {
      return requestJson({
        url: `${config.eventv3Base}/activity/new_welfare/sign`,
        ...welfareHeaders,
      });
    },

    // 签到弹窗额外视频赠币
    signAdReward() {
      return requestJson({
        method: "POST",
        url: `${config.eventv3Base}/activity/new_welfare/sign/ad_reward`,
        body: "",
        ...welfareHeaders,
      });
    },

    // 限时任务：看3次视频领赠币 (mark=0 开始, mark=1 结束)
    scanThreeVideo(mark, currentRound) {
      return requestJson({
        url: `${config.ih5Base}/api/comAds/scanThreeVideo?mark=${encodeURIComponent(mark)}&currentRound=${encodeURIComponent(currentRound)}`,
        ...ih5Headers,
      });
    },

    // 看小视频领好礼：上报开始观看
    scanMultiVideo() {
      return requestJson({
        url: `${config.ih5Base}/api/comAds/scan?mark=0&scene=1`,
        ...ih5Headers,
      });
    },

    // 看小视频领好礼：领取指定 giftId 奖励
    getMultiVideoGift(giftId) {
      return requestJson({
        url: `${config.ih5Base}/api/comAds/getGift?giftId=${encodeURIComponent(giftId)}&scene=1`,
        ...ih5Headers,
      });
    },

    // 免除闪屏广告（静心丹）：查询状态
    alchemyInit() {
      return requestJson({
        url: `${config.eventv3Base}/activity/webapp/pkg26059957/init`,
        ...alchemyHeaders,
      });
    },

    // 静心丹：上报开始观看视频
    alchemyVideoReport() {
      return requestJson({
        method: "POST",
        url: `${config.eventv3Base}/activity/webapp/pkg26059957/videoReport`,
        body: "",
        ...alchemyHeaders,
      });
    },

    // 静心丹：完成观看领取1枚静心丹
    alchemyVideoFinish() {
      return requestJson({
        method: "POST",
        url: `${config.eventv3Base}/activity/webapp/pkg26059957/videoFinish`,
        body: "",
        ...alchemyHeaders,
      });
    },

    // 静心丹：兑换免闪屏广告天数 (level: 1=2丹1天, 2=5丹3天, 3=10丹7天)
    alchemyExchange(level) {
      return requestJson({
        method: "POST",
        url: `${config.eventv3Base}/activity/webapp/pkg26059957/exchange?level=${encodeURIComponent(level)}`,
        body: "",
        ...alchemyHeaders,
      });
    },
  };
}

// ============================================================================
// 各任务执行模块
// ============================================================================

function findTodaySignItem(initData) {
  const today = initData && initData.today;
  const weekVos = (initData && initData.weekVos) || [];
  const curWeek = weekVos.find((w) => w && w.current) || weekVos[0];
  if (!curWeek || !Array.isArray(curWeek.dateVoList)) return null;
  return curWeek.dateVoList.find((d) => d && d.date === today) || null;
}

async function runSignTask(env, client, initData, config) {
  const todayItem = findTodaySignItem(initData);
  const signDays = (initData.continueSign && initData.continueSign.signNum) || 0;
  const lines = [];

  if (todayItem && Number(todayItem.state) === 1) {
    lines.push(`已签到（连签 ${signDays} 天）`);
  } else {
    const res = await client.welfareSign();
    if (res && Number(res.code) === 0) {
      const rewardCount =
        (res.data && (res.data.count || res.data.coin || res.data.awardCount)) ||
        (todayItem && todayItem.count) ||
        "";
      lines.push(rewardCount ? `签到成功（+${rewardCount}赠币）` : "签到成功");
    } else if (res && [-4, -5].includes(Number(res.code))) {
      lines.push(`已签到/无需重复（${res.msg || res.code}）`);
    } else {
      lines.push(`签到失败：${(res && res.msg) || "未知错误"}`);
    }
  }

  // 可选：签到弹窗额外看视频领赠币
  if (config.signAdEnable) {
    if (initData.adqiandao > 0 && initData.isReceived === false) {
      await waitVideoDuration(config.videoWaitSec, env);
      const adRes = await client.signAdReward();
      if (adRes && Number(adRes.code) === 0) {
        lines.push(`签到视频加赠成功（+${initData.adCoin || 5}赠币）`);
      } else {
        lines.push(`签到视频加赠：${(adRes && adRes.msg) || "未领取"}`);
      }
    } else if (initData.isReceived === true) {
      lines.push("签到视频加赠已领");
    }
  }

  return lines.join("；");
}

async function runThreeVideoTask(env, client, initData, config) {
  let vo = initData.threeVideoRewardVo;
  if (!vo) {
    return "已完成或当前无此任务";
  }
  if (Number(vo.ret) === -6) {
    return "需先在 App 内阅读解锁（ret=-6）";
  }
  if (Number(vo.ret) !== 0) {
    return `当前不可执行（ret=${vo.ret}）`;
  }

  let doneCount = 0;
  let grantedCount = 0;
  let stopReason = "";
  let currentRound = Number(vo.currentRound || 1);
  const totalRound = Number(vo.totalRound || 1);
  let finished = Number(vo.finished || 0);
  let total = Number(vo.total || 3);

  let guard = 0;
  while (guard < 12) {
    guard++;
    if (finished >= total) {
      if (currentRound < totalRound) {
        const refreshed = await client.welfareInit();
        vo = refreshed && refreshed.data && refreshed.data.threeVideoRewardVo;
        if (!vo || Number(vo.ret) !== 0) break;
        currentRound = Number(vo.currentRound || currentRound + 1);
        finished = Number(vo.finished || 0);
        total = Number(vo.total || 3);
        continue;
      }
      break;
    }

    // 1) 上报开始观看 mark=0
    const startRes = await client.scanThreeVideo(0, currentRound);
    env.log(
      `[看3视频] mark=0(round=${currentRound}) -> code=${startRes && startRes.code}, msg=${(startRes && startRes.msg) || ""}`
    );
    if (isRiskCheckResponse(startRes)) {
      stopReason = "触发滑块风控验证(-9001)，请在 App 内手动验证一次";
      break;
    }
    if (!startRes || Number(startRes.code) !== 0) {
      stopReason = (startRes && startRes.msg) || `开始上报失败(code=${startRes && startRes.code})`;
      break;
    }

    // 2) 模拟观看等待
    await waitVideoDuration(config.videoWaitSec, env);

    // 3) 上报观看完成 mark=1
    const endRes = await client.scanThreeVideo(1, currentRound);
    env.log(
      `[看3视频] mark=1(round=${currentRound}) -> code=${endRes && endRes.code}, msg=${(endRes && endRes.msg) || ""}`
    );
    if (isRiskCheckResponse(endRes)) {
      stopReason = "触发滑块风控验证(-9001)，请在 App 内手动验证一次";
      break;
    }
    if (!endRes || Number(endRes.code) !== 0) {
      stopReason = (endRes && endRes.msg) || `完成上报失败(code=${endRes && endRes.code})`;
      break;
    }

    doneCount++;
    const d = endRes.data || {};
    finished = d.finished !== undefined ? Number(d.finished) : finished + 1;
    total = d.total !== undefined ? Number(d.total) : total;
    if (d.rewardGranted) {
      grantedCount++;
    }
  }

  const parts = [`进度 ${finished}/${total}`];
  if (doneCount > 0) parts.push(`本次观看 ${doneCount} 次`);
  if (grantedCount > 0) parts.push("奖励已下发");
  if (stopReason) parts.push(`中止：${stopReason}`);
  return parts.join("，");
}

async function runMultiVideoTask(env, client, initData, config) {
  const vo = initData.multiVideoRewardVo;
  if (!vo || !Array.isArray(vo.giftInfoList) || vo.giftInfoList.length === 0) {
    return "当前无小视频好礼任务";
  }

  const totalCount = vo.giftInfoList.length;
  const pending = vo.giftInfoList.filter((g) => g && !g.received);
  if (pending.length === 0) {
    return `今日已全部完成（${totalCount}/${totalCount}）`;
  }

  const runLimit = Math.min(pending.length, config.multiVideoMax);
  const claimedNames = [];
  let stopReason = "";

  for (let i = 0; i < runLimit; i++) {
    const gift = pending[i];

    // 1) 上报开始观看
    const scanRes = await client.scanMultiVideo();
    env.log(
      `[小视频 ${i + 1}/${runLimit}] scan -> code=${scanRes && scanRes.code}, msg=${(scanRes && scanRes.msg) || ""}`
    );
    if (isRiskCheckResponse(scanRes)) {
      stopReason = "触发滑块风控验证(-9001)，请在 App 内手动验证一次";
      break;
    }
    if (!scanRes || Number(scanRes.code) !== 0) {
      stopReason = (scanRes && scanRes.msg) || `上报观看失败(code=${scanRes && scanRes.code})`;
      break;
    }

    // 2) 模拟观看等待
    await waitVideoDuration(config.videoWaitSec, env);

    // 3) 领取该档位礼物
    const giftRes = await client.getMultiVideoGift(gift.giftId);
    env.log(
      `[小视频 ${i + 1}/${runLimit}] getGift(${gift.giftId}/${gift.giftName}) -> code=${giftRes && giftRes.code}, msg=${(giftRes && giftRes.msg) || ""}`
    );
    if (isRiskCheckResponse(giftRes)) {
      stopReason = `领取「${gift.giftName}」时触发滑块风控验证(-9001)，请在 App 内手动验证一次`;
      break;
    }
    if (!giftRes || Number(giftRes.code) !== 0) {
      stopReason = (giftRes && giftRes.msg) || `领奖失败(code=${giftRes && giftRes.code})`;
      break;
    }

    claimedNames.push(gift.giftName || `礼物#${gift.giftId}`);
    // 连续观看之间稍作间隔
    if (i < runLimit - 1 && config.videoWaitSec > 0) {
      await sleep(1000);
    }
  }

  const alreadyFinished = Number(vo.finished || totalCount - pending.length);
  const nowFinished = alreadyFinished + claimedNames.length;
  const parts = [`进度 ${nowFinished}/${totalCount}`];
  if (claimedNames.length > 0) {
    parts.push(`本次领取 ${claimedNames.length} 个（${claimedNames.join("、")}）`);
  }
  if (stopReason) parts.push(`中止：${stopReason}`);
  return parts.join("，");
}

async function runAlchemyTask(env, client, config) {
  const initRes = await client.alchemyInit();
  if (!initRes) return "初始化失败：无响应";
  if (Number(initRes.code) === -4) return "活动已结束";
  if (initRes.isLogin === false) return "未登录或 Cookie 已失效";
  if (Number(initRes.code) !== 0 || !initRes.data) {
    return `初始化失败：${initRes.msg || `code=${initRes.code}`}`;
  }

  let { adFreeUntil = 0, pillCount = 0, todayRemain = 0 } = initRes.data;
  const runLimit = Math.min(Number(todayRemain || 0), config.alchemyMax);
  let gainedPills = 0;
  let stopReason = "";

  for (let i = 0; i < runLimit; i++) {
    // 1) 上报开始观看
    const repRes = await client.alchemyVideoReport();
    env.log(`[静心丹 ${i + 1}/${runLimit}] videoReport -> code=${repRes && repRes.code}, msg=${(repRes && repRes.msg) || ""}`);
    if (isRiskCheckResponse(repRes)) {
      stopReason = "触发滑块风控验证(-9001)";
      break;
    }
    if (!repRes || Number(repRes.code) !== 0) {
      stopReason = (repRes && repRes.msg) || `videoReport失败(code=${repRes && repRes.code})`;
      break;
    }

    // 2) 模拟观看等待
    await waitVideoDuration(config.videoWaitSec, env);

    // 3) 完成观看领取 1 枚静心丹
    const finRes = await client.alchemyVideoFinish();
    env.log(`[静心丹 ${i + 1}/${runLimit}] videoFinish -> code=${finRes && finRes.code}, msg=${(finRes && finRes.msg) || ""}`);
    if (isRiskCheckResponse(finRes)) {
      stopReason = "触发滑块风控验证(-9001)";
      break;
    }
    if (!finRes || Number(finRes.code) !== 0) {
      stopReason = (finRes && finRes.msg) || `videoFinish失败(code=${finRes && finRes.code})`;
      break;
    }

    gainedPills++;
    if (i < runLimit - 1 && config.videoWaitSec > 0) {
      await sleep(1000);
    }
  }

  // 刷新最新静心丹余额与到期时间
  if (gainedPills > 0) {
    const afterRes = await client.alchemyInit();
    if (afterRes && Number(afterRes.code) === 0 && afterRes.data) {
      adFreeUntil = afterRes.data.adFreeUntil || adFreeUntil;
      pillCount = afterRes.data.pillCount !== undefined ? afterRes.data.pillCount : pillCount + gainedPills;
      todayRemain = afterRes.data.todayRemain !== undefined ? afterRes.data.todayRemain : Math.max(0, todayRemain - gainedPills);
    } else {
      pillCount += gainedPills;
      todayRemain = Math.max(0, todayRemain - gainedPills);
    }
  }

  // 可选：自动兑换免闪屏广告权益
  const exchangeMsgs = [];
  const tier = ALCHEMY_TIERS[config.alchemyExchangeLevel];
  if (tier) {
    let exchangeGuard = 0;
    while (pillCount >= tier.cost && exchangeGuard < 5) {
      exchangeGuard++;
      const exRes = await client.alchemyExchange(tier.level);
      if (exRes && Number(exRes.code) === 0 && exRes.data) {
        const d = exRes.data;
        pillCount = d.remainPills !== undefined ? Number(d.remainPills) : pillCount - tier.cost;
        adFreeUntil = d.adFreeUntil || adFreeUntil;
        exchangeMsgs.push(`兑换+${d.freeDays || tier.days}天`);
      } else {
        exchangeMsgs.push(`兑换失败(${(exRes && exRes.msg) || "未知错误"})`);
        break;
      }
    }
  }

  const parts = [];
  if (gainedPills > 0) {
    parts.push(`本次炼丹 +${gainedPills} 枚`);
  } else if (Number(todayRemain) === 0) {
    parts.push("今日炼丹已上限(10/10)");
  } else {
    parts.push("未新增丹药");
  }
  parts.push(`余丹 ${pillCount} 枚，今日剩余 ${todayRemain} 次`);
  if (exchangeMsgs.length > 0) parts.push(exchangeMsgs.join("、"));
  if (adFreeUntil > 0) parts.push(`免闪屏到期：${formatExpiry(adFreeUntil)}`);
  if (stopReason) parts.push(`中止：${stopReason}`);

  return parts.join("；");
}

// ============================================================================
// 单账号主流程 & 全局入口
// ============================================================================

async function runAccount(env, account, config) {
  const uidLabel = maskUid(account.ywguid);
  const client = createClient(env, account, config);
  const summary = [`【账号 ${uidLabel}】`];

  const initRes = await client.welfareInit();
  if (!initRes || Number(initRes.code) !== 0 || initRes.isLogin === false || !initRes.data) {
    const reason =
      (initRes && initRes.isLogin === false) || (initRes && Number(initRes.code) === -3)
        ? "Cookie 已失效，请重新打开 QQ 阅读「福利中心」抓取"
        : `初始化失败：${(initRes && initRes.msg) || "网络异常"}`;
    summary.push(`❌ ${reason}`);
    return summary.join("\n");
  }

  let initData = initRes.data;

  // 1. 每日签到
  if (config.signEnable) {
    const signResult = await runSignTask(env, client, initData, config);
    summary.push(`📅 每日签到：${signResult}`);
    const refreshed = await client.welfareInit();
    if (refreshed && Number(refreshed.code) === 0 && refreshed.data) {
      initData = refreshed.data;
    }
  }

  // 2. 限时任务：看 3 次视频领赠币
  if (config.threeVideoEnable) {
    const threeResult = await runThreeVideoTask(env, client, initData, config);
    summary.push(`🎬 看3视频任务：${threeResult}`);
  }

  // 3. 看小视频领好礼
  if (config.multiVideoEnable) {
    const multiResult = await runMultiVideoTask(env, client, initData, config);
    summary.push(`🎁 看小视频领好礼：${multiResult}`);
  }

  // 4. 免除闪屏广告（静心丹炼丹）
  if (config.alchemyEnable) {
    const alchemyResult = await runAlchemyTask(env, client, config);
    summary.push(`✨ 静心丹免广告：${alchemyResult}`);
  }

  // 最终查询今日赠币统计
  const finalInit = await client.welfareInit();
  if (finalInit && Number(finalInit.code) === 0 && finalInit.data) {
    const d = finalInit.data;
    summary.push(`💰 今日已获赠币：${d.receive ?? "-"}（今日还可领：${d.titleNumber ?? "-"}）`);
  }

  return summary.join("\n");
}

async function main() {
  const env = createEnv(SCRIPT_NAME);
  const rawArg = typeof $argument !== "undefined" ? $argument : "";
  const config = parseArguments(rawArg);
  env.debugEnabled = config.debug;

  // 1) HTTP 请求重写模式：抓取 Cookie（支持可选 Webhook 自动同步）
  if (typeof $request !== "undefined") {
    try {
      await handleCookieCapture(env, $request, config);
    } finally {
      env.done({});
    }
    return;
  }

  // 2) 定时任务模式：遍历所有已保存账号执行任务
  try {
    const accounts = loadAccounts(env);
    if (accounts.length === 0) {
      env.notify(
        `${SCRIPT_NAME} - 未配置账号`,
        "请先开启 Cookie 抓取重写",
        "打开 QQ 阅读 App 进入「福利/任务中心」即可自动保存凭证。"
      );
      env.done();
      return;
    }

    env.log(`原始参数($argument): ${typeof rawArg === "string" ? rawArg : JSON.stringify(rawArg)}`);
    env.log(`开始执行任务，共 ${accounts.length} 个账号，配置:`, JSON.stringify({
      signEnable: config.signEnable,
      signAdEnable: config.signAdEnable,
      threeVideoEnable: config.threeVideoEnable,
      multiVideoEnable: config.multiVideoEnable,
      multiVideoMax: config.multiVideoMax,
      alchemyEnable: config.alchemyEnable,
      alchemyMax: config.alchemyMax,
      alchemyExchangeLevel: config.alchemyExchangeLevel,
      videoWaitSec: config.videoWaitSec,
    }));

    const reports = [];
    for (const acc of accounts) {
      try {
        const rep = await runAccount(env, acc, config);
        reports.push(rep);
      } catch (e) {
        reports.push(`【账号 ${maskUid(acc.ywguid)}】\n❌ 执行异常：${e.message}`);
      }
    }

    const body = reports.join("\n\n");
    env.log("\n" + body);
    env.notify(`${SCRIPT_NAME}自动任务完成`, `共处理 ${accounts.length} 个账号`, body);
  } catch (err) {
    env.log("脚本顶层异常:", err.stack || err.message);
    env.notify(`${SCRIPT_NAME}执行异常`, "", err.message);
  } finally {
    env.done();
  }
}

// 导出内部函数便于 Node.js 单元测试，同时在直接运行时自动启动 main()
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    main,
    parseArguments,
    parseCookieMap,
    handleCookieCapture,
    runAccount,
    createEnv,
    STORE_KEY,
  };
  if (require.main === module) {
    main();
  }
} else {
  main();
}
