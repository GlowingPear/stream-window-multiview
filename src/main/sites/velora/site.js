// Velora's main-process side (what every site module gives: sites/index.js). Its public API (api.velora.tv, no login)
// answers the live checks and profiles: a channel's user (/api/users/<name>, any case) says whether it's live, with
// its stream, and every live channel at once (/api/streams/live) answers many channels in one question.
// Its login: its pages keep their login token (a JWT that lasts a quarter of an hour, renewed while a Velora page is
// open) in localStorage and in a cookie of its own (velora_auth_token, on .velora.tv), which is what this side reads:
// the token says who you are (its username) even once it has run out; only a fresh one can ask anything with your login.
// The top half is plain logic (tested on its own); create() below wires it into the app.
const { SiteAdapter } = require('../adapter');   // (what every site's adapter has: adapter.js)
const { toTime, decodeHtml } = require('../../live');
const { social } = require('../../profiles');

const API = 'https://api.velora.tv';
const WWW = 'https://www.velora.tv';
// Its login's cookie
const LOGIN_COOKIE = 'velora_auth_token';
// velora.tv/<name> pages that aren't a channel (as src/page/sites/velora/site.js)
const NOT_CHANNELS = new Set(['admin', 'about', 'api', 'auth', 'browse', 'categories', 'category', 'clips', 'clip', 'cookies', 'dashboard', 'dmca', 'embed',
  'explore', 'following', 'guidelines', 'help', 'journal', 'journals', 'live', 'login', 'logout', 'messages', 'notifications', 'overlay', 'people', 'privacy',
  'purchases', 'refundpolicy', 'register', 'search', 'sessions', 'settings', 'signup', 'support', 'team', 'teams', 'terms', 'tools', 'vods']);
const veloraName = s => (/^[A-Za-z0-9_.-]{1,40}$/.test(s || '') && !NOT_CHANNELS.has(String(s).toLowerCase()) ? String(s).toLowerCase() : null);
const handleOf = ch => String(ch).replace(/^ve:/, '');
const str = v => (v == null ? '' : String(v));
const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const httpsUrl = u => (/^https:\/\/[^\s"'<>]+$/i.test(str(u)) ? str(u) : '');

// Whether a user's stream is on (its streamInfo, with its liveState; one without a state: the user's isLive)
const isLive = d => { const s = d && d.streamInfo; return !!s && (s.liveState ? s.liveState === 'live' : d.isLive !== false); };
// A channel's user (/api/users/<name>) -> its live info: { live, title, viewers, category, startedAt, name, checked },
// or null when it isn't one
function parseVeloraLive(d, ch) {
  if (!d || typeof d !== 'object' || !d.username) return null;
  const s = isLive(d) ? d.streamInfo : null;
  return { live: !!s, title: s ? str(s.title) : '', viewers: s ? num(s.viewerCount) : null, category: s ? str(s.categoryName || s.category) : '',
    startedAt: s ? toTime(s.startedAt) : null, name: str(d.displayName || d.username || handleOf(ch)), checked: Date.now() };
}
// Every live channel (/api/streams/live: { streams: [...] }) -> Map(channel id -> its live info), or null when it isn't
// that answer
function parseVeloraStreams(d) {
  const list = d && Array.isArray(d.streams) ? d.streams : null;
  if (!list) return null;
  const out = new Map();
  for (const s of list) {
    const n = s && veloraName(s.username);
    if (!n) continue;
    out.set('ve:' + n, { live: true, title: str(s.title), viewers: num(s.viewerCount), category: str(s.category), startedAt: toTime(s.startedAt),
      name: str(s.displayName || s.username), checked: Date.now() });
  }
  return out;
}
// Its list of live channels has every one (it takes no paging): a list this long may have been cut short, so the
// channels not in it are then asked one at a time
const LIVE_LIST_MAX = 200;
// A streamer's profile from their user (profiles.js's shape). mature: the stream's tags say it's for adults
function parseVeloraProfile(d, ch) {
  if (!d || typeof d !== 'object' || !d.username) return null;
  const s = isLive(d) ? d.streamInfo : null, tags = [...(Array.isArray(d.streamTags) ? d.streamTags : []), ...(s && Array.isArray(s.sessionTags) ? s.sessionTags : [])].map(str);
  const bio = decodeHtml(str(d.bio).replace(/<\/p>\s*<p[^>]*>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim().slice(0, 1000);
  return {
    platform: 'velora', ch, url: `${WWW}/${str(d.username)}`, name: str(d.displayName || d.username), avatar: httpsUrl(d.avatarUrl), banner: httpsUrl(d.bannerUrl), bio,
    followers: num(d.followerCount), followersText: '', verified: false, partner: false, affiliate: false, created: toTime(d.createdAt),
    socials: (Array.isArray(d.profileLinks) ? d.profileLinks : []).filter(l => l && l.visible !== false).map(l => social(l.type, l.url, l.title || l.label)).filter(Boolean).slice(0, 12),
    live: s ? { title: str(s.title), category: str(s.categoryName || s.category), viewers: num(s.viewerCount), startedAt: toTime(s.startedAt),
      thumb: httpsUrl(s.thumbnail), mature: tags.some(t => /^(mature|mature-audiences|18\+?)$/i.test(t)), language: '' } : null,
    chat: null, badges: [], vods: []
  };
}
// Its login token (the cookie's value) -> what it says: { sub (your user's id), username, exp (seconds) }, or null
function tokenClaims(token) {
  const part = str(token).split('.')[1];
  if (!part) return null;
  try {
    const d = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return d && typeof d === 'object' && d.sub ? d : null;
  } catch { return null; }
}
// Whether a token is still good for a while (not run out, nor about to)
const tokenFresh = (claims, now = Date.now()) => !!claims && Number.isFinite(+claims.exp) && +claims.exp * 1000 > now + 30e3;
// One page of whom someone follows (/api/users/<name>/following) -> { items: [{ ch, name }], pages }, or null
function parseFollowing(d) {
  if (!d || !Array.isArray(d.following)) return null;
  const items = d.following.map(u => { const n = u && veloraName(u.username); return n ? { ch: 've:' + n, name: str(u.displayName || u.username) } : null; }).filter(Boolean);
  return { items, pages: Math.max(1, num(d.totalPages) || 1) };
}
// Its emote list (www.velora.tv/api/emotes?channel=<name>: { collections: [{ type, slug, displayName, ownerUsername,
// emotes: [{ code, isAnimated, assetVariants, requiredTier }] }] }) -> the picker's groups (emote-picker.js): the
// channel's own first (its subscribers' emotes), then Velora's sets. Each is sent as its word. Empty sets are left out;
// null when it isn't its answer
function veloraGroups(d, ch) {
  const list = d && Array.isArray(d.collections) ? d.collections : null;
  if (!list) return null;
  const name = handleOf(ch);
  const picOf = e => { const a = (e && e.assetVariants) || {}; return httpsUrl((e.isAnimated ? a.animated2x || a.animated1x : '') || a.static2x || a.static1x || a.animated2x); };
  const own = c => c.type === 'channel' && (str(c.ownerUsername).toLowerCase() === name || str(c.slug).toLowerCase() === 'channel-' + name);
  const groups = list.filter(c => c && Array.isArray(c.emotes) && (own(c) || c.type === 'global')).map(c => {
    const mine = own(c);
    const emotes = c.emotes.filter(e => e && /^[\w-]{1,60}$/.test(str(e.code)) && picOf(e) && (!e.status || e.status === 'active'))
      .map(e => ({ name: str(e.code), url: picOf(e), send: str(e.code), ...(mine ? { subs: true } : {}) }));
    if (!emotes.length) return null;
    return { id: mine ? 'velora-channel' : 'velora-' + str(c.slug || c.id), label: str(c.displayName || (mine ? 'Channel emotes' : 'Velora')), emotes,
      ...(mine && httpsUrl(c.ownerAvatarUrl) ? { pic: c.ownerAvatarUrl } : {}) };
  }).filter(Boolean);
  return groups.sort((a, b) => (b.id === 'velora-channel') - (a.id === 'velora-channel'));
}
// A link on its pages -> the channel id it's for, or null
function fromLink(href) {
  let u; try { u = new URL(href, WWW); } catch { return null; }
  if (!/(^|\.)velora\.tv$/.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  const n = parts.length === 1 ? veloraName(parts[0]) : parts[0] === 'embed' && parts.length === 2 ? veloraName(parts[1]) : null;
  return n ? 've:' + n : null;
}
// A request to it, in words for Settings › Developer (devlog.js), or null when it isn't its
function describeRequest(u) {
  if (!/(^|\.)velora\.tv$/.test(u.hostname)) return null;
  const p = u.pathname;
  if (u.hostname !== 'api.velora.tv') return p === '/api/emotes' ? 'emotes' : 'page';
  if (p === '/api/streams/live') return 'live channels (all of them)';
  if (/^\/api\/users\/[^/]+\/following$/.test(p)) return 'follow list';
  if (p === '/api/auth/profile') return 'your login (does it still work)';
  if (/^\/api\/users\/follow-status\//.test(p)) return 'whether you follow them';
  if (/\/mod-actions$/.test(p)) return 'moderator check';
  return /^\/api\/users\/[^/]+$/.test(p) ? 'channel (live and profile)' : 'API';
}

/* ---------- the app's side (ctx: sites/index.js) ---------- */
function create(ctx) {
  const { site } = ctx;
  const apiBase = ctx.devEnv('SMV_VELORA_API') || API;   // (the tests' stand-ins for its API and pages)
  const wwwBase = ctx.devEnv('SMV_VELORA_WWW') || WWW;
  const get = (path, token) => ctx.fetch(apiBase + path, { headers: { ...ctx.headers(), Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, signal: ctx.netSignal() });
  const json = async r => { try { return await r.json(); } catch { return null; } };

  // Its login token, from its cookie (none: signed out)
  async function token() {
    const list = await ctx.session().cookies.get({ name: LOGIN_COOKIE }).catch(() => []);
    const c = list.find(x => /(^|\.)velora\.tv$/.test(x.domain || '') && x.value);
    if (!c) return null;
    let t = c.value; try { t = decodeURIComponent(t); } catch {}
    return tokenClaims(t) ? t : null;
  }
  const signedIn = async () => !!(await token());
  // Who: your username, from the token (your own messages are never mentions of you); signed out: false
  async function account() {
    const t = await token();
    return t ? str(tokenClaims(t).username) || true : false;
  }
  // Whether that login still works: its own answer, with it (its login's profile); a token that has run out can't
  // ask (a Velora page renews it, and its renewal replaces the one its pages keep, so this side never renews it):
  // can't tell
  async function loginWorks() {
    const t = await token();
    if (!t || !tokenFresh(tokenClaims(t))) return null;
    try {
      const r = await get('/api/auth/profile', t);
      return r.ok ? true : r.status === 401 ? false : null;
    } catch { return null; }
  }
  // A channel's user: its answer, { missing } (no such user), or null (no answer)
  async function user(ch) {
    try {
      const r = await get('/api/users/' + encodeURIComponent(handleOf(ch)));
      if (r.status === 404) return { missing: true };
      return r.ok ? await json(r) : null;
    } catch { return null; }
  }
  async function liveOne(ch) {
    const d = await user(ch);
    return d && d.missing ? d : parseVeloraLive(d, ch);
  }
  // Many channels at once: every live channel in one answer; the others are offline (their names come with their
  // profiles), unless the list may have been cut short (then asked one at a time)
  async function liveBatch(chs) {
    let live = null;
    try { const r = await get('/api/streams/live'); if (r.ok) live = parseVeloraStreams(await json(r)); } catch {}
    if (!live) return { results: [], rest: chs };
    const whole = live.size < LIVE_LIST_MAX, results = [], rest = [];
    for (const ch of chs) {
      if (live.has(ch)) results.push([ch, live.get(ch)]);
      else if (whole) results.push([ch, { live: false, title: '', viewers: null, category: '', startedAt: null, name: '', checked: Date.now() }]);
      else rest.push(ch);
    }
    return { results, rest };
  }
  async function profile(ch) {
    const d = await user(ch);
    if (!d || d.missing) return d;
    const p = parseVeloraProfile(d, ch);
    if (!p) return null;
    // whether you follow them: asked with a fresh login only
    const t = await token();
    if (t && d.id && tokenFresh(tokenClaims(t))) {
      try {
        const r = await get('/api/users/follow-status/' + encodeURIComponent(d.id), t);
        const f = r.ok ? await json(r) : null;
        if (f && typeof f.isFollowing === 'boolean') { p.following = f.isFollowing ? { since: null } : false; p.loggedIn = true; }
      } catch {}
    }
    return p;
  }

  /* the channels you follow: whom your user follows (its public list, by the name your login says), a page at a time;
     for suggestions, read again in the background at most once a day while you're signed in (no live state) */
  async function importFollows() {
    const t = await token(), me = t && str(tokenClaims(t).username);
    if (!me) return { error: 'login' };
    const found = new Map();
    for (let page = 1, pages = 1; page <= pages && page <= 50; page++) {
      let d = null;
      try { const r = await get(`/api/users/${encodeURIComponent(me)}/following?limit=100&page=${page}`); d = r.ok ? parseFollowing(await json(r)) : null; } catch {}
      if (!d) { if (page === 1) return { error: 'failed' }; break; }
      d.items.forEach(x => found.set(x.ch, x.name));
      ctx.progress(`Found ${found.size} so far…`);
      pages = d.pages;
    }
    return { items: [...found].map(([ch, name]) => ({ ch, name })) };
  }
  let followTried = 0;
  async function followsTick(now) {
    const saved = ctx.follows.saved();
    if ((!saved || now - saved.at > 24 * 3600e3) && now - followTried > 6 * 3600e3 && !ctx.importing.busy() && (await signedIn())) {
      await ctx.importing.run(async () => {
        followTried = now;
        const r = await importFollows().catch(() => null);
        if (r && r.items && r.items.length) ctx.follows.keep(r.items);
      });
    }
  }

  /* whether you can moderate a channel: your own, or its moderators' log opens for you (with a fresh login; signed
     out, or one that has run out: can't tell) */
  async function modCheck(ch) {
    const t = await token(), claims = t && tokenClaims(t);
    if (!claims) return null;
    if (str(claims.username).toLowerCase() === handleOf(ch)) return true;
    if (!tokenFresh(claims)) return null;
    const d = await user(ch);
    if (!d || !d.id) return null;
    try {
      const r = await get(`/api/chat/channels/${encodeURIComponent(d.id)}/mod-actions?limit=1`, t);
      return r.ok ? true : r.status === 403 ? false : null;
    } catch { return null; }
  }

  /* emotes: the channel's and Velora's (its emote list, public) */
  async function emoteGroups(ch) {
    try {
      const r = await ctx.fetch(`${wwwBase}/api/emotes?channel=${encodeURIComponent(handleOf(ch))}`, { headers: { ...ctx.headers(), Accept: 'application/json' }, signal: ctx.netSignal() });
      return (r.ok && veloraGroups(await json(r), ch)) || [];
    } catch { return []; }
  }

  return new SiteAdapter({
    id: site.id, site,
    loginUrl: WWW + '/login',
    named: true,                      // (its login says who you are: account())
    signedIn, account, loginWorks,
    liveOne, liveBatch,
    follows: { import: importFollows, tick: followsTick, retry() { followTried = 0; } },
    modCheck,
    emotes: {
      pick: async ch => ({ groups: await emoteGroups(ch), id: null }),
      list: async ch => { const g = (await emoteGroups(ch)).find(x => x.id === 'velora-channel'); return g ? { names: g.emotes.map(e => e.name), id: null } : null; },
      addOns: {}
    },
    profile,
    byName: name => 've:' + String(name).replace(/^@/, '').toLowerCase(),
    fromLink,
    emoteHost: h => h === 'assets.velora.tv'
  });
}

module.exports = { create, describeRequest, fromLink, parseVeloraLive, parseVeloraStreams, parseVeloraProfile, parseFollowing, veloraGroups, tokenClaims, tokenFresh,
  LOGIN_COOKIE, LIVE_LIST_MAX };
