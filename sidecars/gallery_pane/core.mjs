/**
 * Host half of 二游立绘搜寻 (gacha-art-finder).
 *
 * One MediaWiki-shaped adapter covers every supported game: B站 wiki
 * (`wiki.biligame.com`), PRTS (`prts.wiki`, 明日方舟) and GFwiki
 * (`www.gfwiki.org`, 少女前线) all expose `action=query`. For one character we
 * merge the files used on its page with files whose name starts with the
 * character name, classify them by naming convention (立绘 / 皮肤 / 头像 …),
 * and resolve direct CDN URLs through `prop=imageinfo`.
 *
 * The Host also serves the browser surface: a same-origin JSON API, a bounded
 * image proxy (so the gallery never fights hot-link or CORS rules), and a
 * download endpoint that writes originals to disk.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

// Core engine ported from dsh-gacha-art-finder (MIT)

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/* ------------------------------------------------------------------ */
/* Game catalog                                                        */
/* ------------------------------------------------------------------ */

/** `host` selects the adapter; `null` means "no public art library yet". */
const GAMES = [
  {
    id: 'genshin', name: '原神', short: '原神', accent: '#7fd4c1', host: 'bwiki', slug: 'ys',
    sources: [
      { label: 'B站 wiki 角色图鉴', url: 'https://wiki.biligame.com/ys/' },
      { label: '米游社', url: 'https://www.miyoushe.com/ys/' },
      { label: '官网', url: 'https://ys.mihoyo.com/' },
    ],
  },
  {
    id: 'hsr', name: '崩坏：星穹铁道', short: '星穹铁道', accent: '#8fb8ff', host: 'bwiki', slug: 'sr',
    sources: [
      { label: 'B站 wiki 角色图鉴', url: 'https://wiki.biligame.com/sr/' },
      { label: '米游社', url: 'https://www.miyoushe.com/sr/' },
      { label: '官网', url: 'https://sr.mihoyo.com/' },
    ],
  },
  {
    id: 'zzz', name: '绝区零', short: '绝区零', accent: '#ffd166', host: 'bwiki', slug: 'zzz',
    sources: [
      { label: 'B站 wiki 代理人图鉴', url: 'https://wiki.biligame.com/zzz/' },
      { label: '米游社', url: 'https://www.miyoushe.com/zzz/' },
      { label: '官网', url: 'https://zzz.mihoyo.com/' },
    ],
  },
  {
    id: 'wuwa', name: '鸣潮', short: '鸣潮', accent: '#6fd6ff', host: 'bwiki', slug: 'wutheringwaves',
    sources: [
      { label: 'B站 wiki 共鸣者图鉴', url: 'https://wiki.biligame.com/wutheringwaves/' },
      { label: '库街区', url: 'https://www.kurobbs.com/' },
      { label: '官网', url: 'https://mc.kurogames.com/' },
    ],
  },
  {
    id: 'pgr', name: '战双帕弥什', short: '战双', accent: '#c9a6ff', host: 'bwiki', slug: 'zspms',
    sources: [
      { label: 'B站 wiki 构造体图鉴', url: 'https://wiki.biligame.com/zspms/' },
      { label: '库街区', url: 'https://www.kurobbs.com/' },
    ],
  },
  {
    id: 'arknights', name: '明日方舟', short: '明日方舟', accent: '#9be07a', host: 'prts', slug: 'prts',
    sources: [
      { label: 'PRTS 干员一览', url: 'https://prts.wiki/w/%E5%B9%B2%E5%91%98%E4%B8%80%E8%A7%88' },
      { label: 'B站 wiki', url: 'https://wiki.biligame.com/arknights/' },
      { label: '官网', url: 'https://ak.hypergryph.com/' },
    ],
  },
  {
    id: 'azur', name: '碧蓝航线', short: '碧蓝航线', accent: '#8fd4ff', host: 'bwiki', slug: 'blhx',
    sources: [
      { label: 'B站 wiki 舰船图鉴', url: 'https://wiki.biligame.com/blhx/' },
      { label: '官网', url: 'https://game.bilibili.com/blhx/' },
    ],
  },
  {
    id: 'nikke', name: '胜利女神：NIKKE', short: 'NIKKE', accent: '#ff9ec4', host: 'bwiki', slug: 'nikke',
    sources: [
      { label: 'B站 wiki 妮姬图鉴', url: 'https://wiki.biligame.com/nikke/' },
      { label: '官方社区 BlablaLink', url: 'https://www.blablalink.com/' },
    ],
  },
  {
    id: 'gfl', name: '少女前线', short: '少女前线', accent: '#ffc48f', host: 'gfwiki', slug: 'gfwiki',
    sources: [
      { label: '少前百科 GFwiki', url: 'https://gfwiki.org/' },
      { label: 'B站 wiki', url: 'https://wiki.biligame.com/' },
    ],
  },
  {
    id: 'gfl2', name: '少女前线2：追放', short: '少前2', accent: '#ffd0a6', host: 'bwiki', slug: 'gf2',
    sources: [
      { label: 'B站 wiki 人形图鉴', url: 'https://wiki.biligame.com/gf2/' },
    ],
  },
  {
    id: 'honkai3', name: '崩坏3', short: '崩坏3', accent: '#a7c8ff', host: 'bwiki', slug: 'bh3',
    sources: [
      { label: 'B站 wiki 女武神图鉴', url: 'https://wiki.biligame.com/bh3/' },
    ],
  },
  {
    id: 'nte', name: '异环', short: '异环', accent: '#9ff0d8', host: 'bwiki', slug: 'yh',
    sources: [
      { label: 'B站 wiki 角色图鉴', url: 'https://wiki.biligame.com/yh/' },
      { label: '官网', url: 'https://nte.perfectworld.com/' },
    ],
  },
  {
    id: 'endfield', name: '明日方舟：终末地', short: '终末地', accent: '#c7f58c', host: null, slug: '',
    note: '刚上线，暂无稳定的公开立绘库；先看官网美术素材。',
    sources: [{ label: '官网', url: 'https://endfield.hypergryph.com/' }],
  },
  {
    id: 'promilia', name: '蓝色星原：旅谣', short: '蓝色星原', accent: '#9fd8ff', host: null, slug: '',
    note: '2026-11-26 公测，wiki 尚未建起立绘库；先看官网预约页。',
    sources: [{ label: '官网', url: 'https://azurpromilia.manjuu.com/home/' }],
  },
  {
    id: 'silverpalace', name: '白银之城', short: '白银之城', accent: '#d9d2ff', host: null, slug: '',
    note: '2026-12-14 公测，暂无公开立绘库；先看官网。',
    sources: [{ label: '官网', url: 'https://www.silverpalace.cn/' }],
  },
];

const GAME_BY_ID = new Map(GAMES.map((game) => [game.id, game]));

/* ------------------------------------------------------------------ */
/* Politeness: per-host queue, cache, circuit breaker                  */
/* ------------------------------------------------------------------ */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Minimum gap between two requests to the same host. */
const HOST_GAP = { 'wiki.biligame.com': 1000, 'prts.wiki': 350, 'www.gfwiki.org': 500 };
const HOST_LABEL = {
  'wiki.biligame.com': 'B站 wiki',
  'prts.wiki': 'PRTS',
  'www.gfwiki.org': '少前百科',
};
/** Consecutive throttle responses before the host rests. */
const BREAK_AFTER = 2;
const BREAK_MS = 65_000;
const CACHE_TTL = 15 * 60_000;
const CACHE_MAX = 400;

const hosts = new Map();
function hostState(host) {
  let state = hosts.get(host);
  if (state === undefined) {
    state = { chain: Promise.resolve(), last: 0, failures: 0, blockedUntil: 0 };
    hosts.set(host, state);
  }
  return state;
}

const cache = new Map();
function cacheGet(key) {
  const hit = cache.get(key);
  if (hit === undefined) return undefined;
  if (Date.now() - hit.at > CACHE_TTL) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}
function cacheSet(key, value) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
}

class ArtError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function throttled(host, at) {
  return new ArtError(
    'rate-limited',
    `${HOST_LABEL[host] ?? host} 正在限流，稍等约 ${Math.ceil((at - Date.now()) / 1000)} 秒再试`,
  );
}

/** Serialise one request per host behind its minimum gap. */
function schedule(host, task) {
  const state = hostState(host);
  const run = state.chain.then(async () => {
    if (state.blockedUntil > Date.now()) throw throttled(host, state.blockedUntil);
    const wait = state.last + (HOST_GAP[host] ?? 500) - Date.now();
    if (wait > 0) await sleep(wait);
    state.last = Date.now();
    return task();
  });
  state.chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function noteThrottle(host) {
  const state = hostState(host);
  state.failures += 1;
  if (state.failures >= BREAK_AFTER) {
    state.blockedUntil = Date.now() + BREAK_MS;
    state.failures = 0;
  }
}

/** Answers the wikis use while they are shedding load. */
const THROTTLE_STATUS = new Set([403, 429, 502, 503, 514, 567]);

async function fetchJson(host, url) {
  const cached = cacheGet(url);
  if (cached !== undefined) return cached;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response;
    try {
      response = await schedule(host, () =>
        fetch(url, {
          headers: { 'user-agent': UA, accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
        }),
      );
    } catch (error) {
      if (error instanceof ArtError) throw error;
      if (attempt === 2) throw new ArtError('network', `${HOST_LABEL[host] ?? host} 连接失败：${error.message}`);
      await sleep(900 * (attempt + 1));
      continue;
    }
    // 514/567/429 … are the wiki's own throttle answers; an HTML body is its block page.
    if (THROTTLE_STATUS.has(response.status)) {
      noteThrottle(host);
      await sleep(1200 * (attempt + 1));
      continue;
    }
    if (!response.ok) throw new ArtError('http', `${HOST_LABEL[host] ?? host} 返回 HTTP ${response.status}`);
    const text = await response.text();
    if (text.startsWith('<')) {
      noteThrottle(host);
      await sleep(1200 * (attempt + 1));
      continue;
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      await sleep(900 * (attempt + 1));
      continue;
    }
    hostState(host).failures = 0;
    cacheSet(url, data);
    return data;
  }
  throw throttled(host, hostState(host).blockedUntil || Date.now() + BREAK_MS);
}

/* ------------------------------------------------------------------ */
/* MediaWiki adapter                                                   */
/* ------------------------------------------------------------------ */

function apiBase(game) {
  if (game.host === 'prts') return 'https://prts.wiki/api.php';
  if (game.host === 'gfwiki') return 'https://www.gfwiki.org/api.php';
  return `https://wiki.biligame.com/${game.slug}/api.php`;
}

function apiHost(game) {
  if (game.host === 'prts') return 'prts.wiki';
  if (game.host === 'gfwiki') return 'www.gfwiki.org';
  return 'wiki.biligame.com';
}

function apiUrl(game, params) {
  const search = new URLSearchParams({ format: 'json', ...params });
  return `${apiBase(game)}?${search.toString()}`;
}

function pageUrl(game, title) {
  const path = encodeURIComponent(title.replace(/ /g, '_'));
  if (game.host === 'prts') return `https://prts.wiki/w/${path}`;
  if (game.host === 'gfwiki') return `https://gfwiki.org/w/${path}`;
  return `https://wiki.biligame.com/${game.slug}/${path}`;
}

function filePageUrl(game, title) {
  return pageUrl(game, title);
}

/** The character a page belongs to: `共鸣者/长离` → 长离, `胡桃/攻略` → 胡桃. */
function characterNameOf(title) {
  const parts = String(title ?? '')
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? String(title ?? '');
  const tail = parts[parts.length - 1];
  if (!/^(攻略|语音|家园|剧情|图鉴|立绘|皮肤|相册|档案|数据|评测|抽取|养成)/.test(tail)) return tail;
  return parts[0];
}

function stripTags(text) {
  return String(text ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#\d+;/g, ' ')
    // GFwiki snippets arrive as raw template parameters.
    .replace(/\|[^|=\s]{1,24}=/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fileName(title) {
  return String(title ?? '').replace(/^(文件|File|Image):/i, '');
}

function stemOf(title) {
  return fileName(title).replace(/\.[a-z0-9]+$/i, '');
}

/** MediaWiki normalises `_` to a space and collapses runs, so both sides of a
 *  title lookup must use the same canonical form. */
function normalizeTitle(title) {
  return String(title ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Artwork naming conventions, and the tokens that mark a non-artwork file. */
const REJECT = /Q版|q版|废案|方案|草图|设定|差分|表情|图标|艾特|logo|Logo|背景|界面|UI|技能|徽章|武器|道具|材料|敌人|怪物|Boss|boss|卡池|公告|活动|壁纸|表格|数值|攻略|CG集|chibi|spritemap|spine|effect_/i;
const KIND_RANK = { splash: 0, full: 1, card: 2, skin: 3, cg: 4, avatar: 5, other: 6 };

function classify(title) {
  const stem = stemOf(title);
  if (REJECT.test(stem)) return null;
  if (/抽卡/.test(stem) && /立绘|原画/.test(stem)) return 'card';
  if (/立绘|全身绘|半身绘/.test(stem)) return 'splash';
  // GFwiki uploads the game's own 立绘 texture sheets.
  if (/_texture_0?\d+$/i.test(stem)) return 'splash';
  if (/全身/.test(stem)) return 'full';
  if (/头像|icon/.test(stem)) return 'avatar';
  if (/皮肤|换装|时装|衣装|skin|Skin/.test(stem)) return 'skin';
  if (/CG|cg图|插画|原画/.test(stem)) return 'cg';
  return null;
}

/** Filename prefixes worth asking `list=allimages` for, per adapter. */
function prefixesFor(game, character) {
  if (game.host === 'prts') return [`立绘_${character}`, `头像_${character}`];
  if (game.host === 'gfwiki') return [character];
  return [character];
}

async function searchCharacters(game, keyword) {
  const query = String(keyword ?? '').trim();
  if (query === '') return [];
  const data = await fetchJson(
    apiHost(game),
    apiUrl(game, { action: 'query', list: 'search', srsearch: query, srlimit: '12', srnamespace: '0' }),
  );
  const rows = Array.isArray(data?.query?.search) ? data.query.search : [];
  const seen = new Set();
  const scored = [];
  for (const row of rows) {
    const title = String(row?.title ?? '').trim();
    if (title === '' || seen.has(title)) continue;
    seen.add(title);
    // Subpages and item pages are real hits but rarely the character itself.
    const snippet = stripTags(row?.snippet);
    const noisy = /^(卡牌|名片|圣遗物|武器|遗器|材料|任务道具|材料)[：:]/.test(title) ||
      /攻略|语音|指南|抽取|前瞻|解析|养成|配队|强度|食用|剧情|活动/.test(title) ||
      /名片|任务道具|攻略|语音|卡牌图鉴|武器一览|圣遗物/.test(snippet) ||
      title.includes('/');
    const score = title === query ? 0 : title.startsWith(query) ? 1 : title.includes(query) ? 2 : 3;
    scored.push({
      noisy,
      score: noisy ? score + 10 : score,
      length: title.length,
      value: {
        game: game.id,
        title,
        snippet: snippet.slice(0, 120),
        page: pageUrl(game, title),
      },
    });
  }
  scored.sort((left, right) => left.score - right.score || left.length - right.length);
  const clean = scored.filter((entry) => entry.noisy !== true);
  const pool = clean.length > 0 ? clean : scored;
  const output = [];
  const roots = new Set();
  for (const entry of pool) {
    const root = entry.value.title.split('/')[0];
    if (roots.has(root) && entry.value.title !== root) continue;
    roots.add(root);
    output.push(entry.value);
    if (output.length >= 10) break;
  }
  return output;
}

/** Collect candidate file titles for one character page. */
async function collectFiles(game, title) {
  const character = characterNameOf(title);
  const files = new Set();
  const page = await fetchJson(
    apiHost(game),
    apiUrl(game, { action: 'query', titles: title, prop: 'images', imlimit: '500' }),
  );
  for (const entry of Object.values(page?.query?.pages ?? {})) {
    for (const image of Array.isArray(entry?.images) ? entry.images : []) {
      if (typeof image?.title === 'string') files.add(image.title);
    }
  }
  for (const prefix of prefixesFor(game, character)) {
    if (prefix.trim() === '') continue;
    const listing = await fetchJson(
      apiHost(game),
      apiUrl(game, { action: 'query', list: 'allimages', aiprefix: prefix, ailimit: '100' }),
    );
    for (const image of Array.isArray(listing?.query?.allimages) ? listing.query.allimages : []) {
      if (typeof image?.name === 'string') files.add(`文件:${image.name}`);
    }
  }
  return { character, files: [...files] };
}

/** Resolve direct URLs for up to 20 file titles per round trip. */
async function resolveFiles(game, titles) {
  const resolved = new Map();
  for (let offset = 0; offset < titles.length; offset += 20) {
    const chunk = titles.slice(offset, offset + 20);
    const data = await fetchJson(
      apiHost(game),
      apiUrl(game, {
        action: 'query',
        titles: chunk.join('|'),
        prop: 'imageinfo',
        iiprop: 'url|size',
        iiurlwidth: '520',
      }),
    );
    for (const entry of Object.values(data?.query?.pages ?? {})) {
      const info = Array.isArray(entry?.imageinfo) ? entry.imageinfo[0] : undefined;
      if (typeof info?.url !== 'string' || info.url === '') continue;
      resolved.set(normalizeTitle(entry.title), {
        url: info.url,
        thumb: typeof info.thumburl === 'string' ? info.thumburl : info.url,
        width: Number(info.width) || 0,
        height: Number(info.height) || 0,
      });
    }
  }
  return resolved;
}

async function illustrationsFor(game, title) {
  const { character, files } = await collectFiles(game, title);
  const picked = [];
  const unnamed = [];
  const extras = [];
  const seen = new Set();
  const wanted = normalizeTitle(character).toLowerCase();
  for (const file of files) {
    const stem = normalizeTitle(stemOf(file)).toLowerCase();
    if (seen.has(stem)) continue;
    if (!/\.(png|jpe?g|webp|gif)$/i.test(file)) continue;
    const kind = classify(file);
    if (kind !== null) {
      seen.add(stem);
      // Character pages embed shared navbox templates (other characters' art,
      // Bangboo galleries …), so a hit only counts when the file names its owner.
      (wanted !== '' && stem.includes(wanted) ? picked : unnamed).push({ file, kind });
      continue;
    }
    if (stem.includes(wanted) && wanted !== '' && !REJECT.test(stem) && !/名片|攻略|指南|食用|卡牌|公告/.test(stem) && /\.(png|jpe?g|webp)$/i.test(file)) {
      seen.add(stem);
      extras.push({ file, kind: 'other' });
    }
  }
  picked.sort((left, right) => KIND_RANK[left.kind] - KIND_RANK[right.kind]);
  const namedArt = picked.length > 0 ? picked : unnamed.sort((left, right) => KIND_RANK[left.kind] - KIND_RANK[right.kind]);
  const candidates = [...namedArt, ...extras].slice(0, 60);
  const info = await resolveFiles(game, candidates.map((entry) => entry.file));
  const items = [];
  const seenUrls = new Set();
  for (const entry of candidates) {
    const meta = info.get(normalizeTitle(entry.file));
    if (meta === undefined || seenUrls.has(meta.url)) continue;
    seenUrls.add(meta.url);
    // Some wikis upload the full-body art under a "竖版头像" name.
    const kind = entry.kind === 'avatar' && meta.height > meta.width * 3 ? 'splash' : entry.kind;
    items.push({
      name: fileName(entry.file),
      kind,
      url: meta.url,
      thumb: `./gacha-art/image?u=${encodeURIComponent(meta.thumb)}`,
      width: meta.width,
      height: meta.height,
      page: filePageUrl(game, entry.file),
    });
  }
  return { character, items };
}

/* ------------------------------------------------------------------ */
/* Public operations                                                   */
/* ------------------------------------------------------------------ */

function requireGame(id) {
  const game = GAME_BY_ID.get(String(id ?? ''));
  if (game === undefined) throw new ArtError('unknown-game', `未知游戏：${String(id)}`);
  return game;
}

async function searchGames(keyword, gameIds) {
  const query = String(keyword ?? '').trim();
  const explicit = Array.isArray(gameIds) && gameIds.length > 0;
  const wanted = explicit ? gameIds : GAMES.map((game) => game.id);
  const strong = [];
  const weak = [];
  const failures = [];
  let searched = 0;
  let missed = 0;
  for (const id of wanted) {
    const game = GAME_BY_ID.get(id);
    if (game === undefined || game.host === null) continue;
    try {
      const characters = await searchCharacters(game, query);
      searched += 1;
      missed = 0;
      // Chinese full-text search is fuzzy: 「长离」 also matches 「离开」. Only a
      // page whose own title carries the keyword counts as a real hit.
      for (const character of characters) (character.title.includes(query) ? strong : weak).push(character);
    } catch (error) {
      searched += 1;
      failures.push({ game: game.name, message: error.message });
      if (error.code === 'rate-limited') break;
      // Two games failing in a row means the host is refusing us, not that the
      // character is missing; stop instead of hammering every remaining wiki.
      missed += 1;
      if (missed >= 2) break;
    }
    // A cross-game sweep is serialised by the wikis' own rate limits, so stop
    // once a game answered: the caller can name a game to keep looking.
    if (!explicit && strong.length > 0 && searched >= 2) break;
  }
  return {
    keyword: query,
    characters: (strong.length > 0 ? strong : weak).slice(0, 20),
    failures,
    searched,
  };
}

async function illustrate(gameId, title) {
  const game = requireGame(gameId);
  if (game.host === null) {
    throw new ArtError('no-library', `${game.name} 暂无公开立绘库，可在「来源」里直接访问官方站点`);
  }
  const { character, items } = await illustrationsFor(game, String(title ?? '').trim());
  return { game: game.id, gameName: game.name, character, items, sources: game.sources ?? [] };
}

/* ------------------------------------------------------------------ */
/* Image proxy and download                                            */
/* ------------------------------------------------------------------ */

const IMAGE_HOSTS = /(^|\.)(biligame\.com|prts\.wiki|gfwiki\.org|hdslb\.com|miyoushe\.com|mihoyo\.com|hypergryph\.com|kurobbs\.com|blablalink\.com|aki-game\.com|perfectworld\.com|manjuu\.com|silverpalace\.cn)$/i;
const MAX_IMAGE_BYTES = 24 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp'],
  ['image/gif', 'gif'], ['image/avif', 'avif'], ['image/bmp', 'bmp'],
]);
const IMAGE_REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_IMAGE_REDIRECTS = 5;

function checkedUrl(raw, base) {
  let parsed;
  try {
    parsed = new URL(String(raw), base);
  } catch {
    throw new ArtError('bad-url', '图片地址无效');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new ArtError('bad-url', '只支持 http(s) 图片');
  if (parsed.username || parsed.password || parsed.port) throw new ArtError('bad-url', '图片地址包含不支持的凭据或端口');
  if (!IMAGE_HOSTS.test(parsed.hostname)) throw new ArtError('bad-host', `不允许代理的域名：${parsed.hostname}`);
  return parsed;
}

async function fetchImage(parsed) {
  const signal = AbortSignal.timeout(25_000);
  for (let redirects = 0; redirects <= MAX_IMAGE_REDIRECTS; redirects++) {
    const response = await fetch(parsed.href, {
      headers: { 'user-agent': UA, accept: 'image/*,*/*;q=0.8', referer: `https://${parsed.hostname}/` },
      redirect: 'manual',
      signal,
    });
    if (IMAGE_REDIRECTS.has(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (!location || redirects === MAX_IMAGE_REDIRECTS) throw new ArtError('image-redirect', '图片地址跳转无效或次数过多');
      parsed = checkedUrl(location, parsed);
      continue;
    }

    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    const extension = IMAGE_EXTENSIONS.get(type);
    if (!response.ok || !extension || !response.body) {
      await response.body?.cancel();
      if (!response.ok) throw new ArtError('image-http', `图片源返回 HTTP ${response.status}`);
      throw new ArtError('bad-image-type', '图片源返回了不支持的文件类型');
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_IMAGE_BYTES) throw new ArtError('image-large', '图片超过 24MB');
      chunks.push(chunk);
    }
    return { buffer: Buffer.concat(chunks, size), type, extension };
  }
}

function sanitizeSegment(value, fallback) {
  const cleaned = String(value ?? '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, '');
  const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i;
  return cleaned === '' || reserved.test(cleaned) ? fallback : cleaned;
}

function downloadRoot() {
  return process.env.GACHA_ART_DOWNLOAD_DIR || 'D:\\保存游戏\\ai\\二游立绘';
}

/** First free `name.ext`, `name-2.ext`, … so a second download never overwrites. */
async function writeNewImage(directory, base, extension, buffer) {
  for (let index = 1; ; index++) {
    const name = index === 1 ? base : `${base}-${index}`;
    const file = join(directory, `${name}.${extension}`);
    try {
      await writeFile(file, buffer, { flag: 'wx' });
      return file;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

async function saveImages(gameId, title, urls, names) {
  const game = requireGame(gameId);
  if (!Array.isArray(urls) || urls.length === 0) throw new ArtError('bad-request', '没有要下载的图片');
  const batch = urls.slice(0, 60);
  const directory = join(
    downloadRoot(),
    sanitizeSegment(game.name, game.id),
    sanitizeSegment(title, '未命名'),
  );
  await mkdir(directory, { recursive: true });
  const saved = [];
  const failed = [];
  for (let index = 0; index < batch.length; index += 1) {
    const raw = batch[index];
    const suggested = Array.isArray(names) ? names[index] : undefined;
    try {
      const parsed = checkedUrl(raw);
      const { buffer, extension } = await fetchImage(parsed);
      const base = sanitizeSegment(
        typeof suggested === 'string' && suggested !== '' ? suggested.replace(/\.[a-z0-9]+$/i, '') : `image-${index + 1}`,
        `image-${index + 1}`,
      );
      const file = await writeNewImage(directory, base, extension, buffer);
      saved.push({ name: basename(file), path: file, bytes: buffer.byteLength });
    } catch (error) {
      failed.push({ url: raw, message: error.message });
    }
  }
  return { directory, saved, failed };
}

/* ------------------------------------------------------------------ */
/* HTTP surface for the browser half                                   */
/* ------------------------------------------------------------------ */

function jsonResponse(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.byteLength;
    if (size > 256 * 1024) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function gameSummary(game) {
  return {
    id: game.id,
    name: game.name,
    short: game.short,
    accent: game.accent,
    searchable: game.host !== null,
    note: game.note ?? '',
    sources: game.sources ?? [],
  };
}

export {
  GAMES,
  ArtError,
  gameSummary,
  searchGames,
  illustrate,
  checkedUrl,
  fetchImage,
  saveImages,
  downloadRoot,
};
