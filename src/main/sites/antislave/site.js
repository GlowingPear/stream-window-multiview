// Antislave's main-process side (what every site module gives: sites/index.js). The site is a page on Supabase
// (api.antislave.com): its REST answers (/rest/v1) say who's live (live_now: a row a live channel), a channel's profile
// (profiles, and user_card for its follower count) and, with your login, who you follow (my_following).
// Its REST answers need the site's public key (the apikey header): Supabase's "anon" key, the same for everyone, which
// its own script carries. It's kept here (it's good until 2031), and read afresh from the site's script if the site
// refuses it (401: a new key), so a change there doesn't stop the live checks.
// Its login isn't a cookie: Supabase keeps it in the page's storage (localStorage "sb-api-auth-token": your user, an
// access token for an hour and a token that renews it), which the main process only reaches through a page of the
// site. So a hidden window in its storage opens a small file of the site's (robots.txt, no page script) and reads it
// there; when the access token has run out, the site's own page (its privacy page) renews it as it loads.
// The top half is plain logic (tested on its own); create() below wires it into the app.
const { SiteAdapter } = require('../adapter');   // (what every site's adapter has: adapter.js)
const { toTime, withTimeout } = require('../../live');
const { social } = require('../../profiles');

const AS = 'https://www.antislave.com';
const API = 'https://api.antislave.com';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzg3MjcwODExLCJleHAiOjE5NDQ5NTA4MTF9.uEDtPP3BPNLvVzwhmVyRbfjz6H6YRLbmFfB2sDJrkJ4';
const STORE_KEY = 'sb-api-auth-token';
const LIVE_COLS = 'username,title,category,viewers,chatters,started_at,source,kick_slug,twitch_login,avatar_url,frame_url,thumbnail_url,lang_iso';
const PROFILE_COLS = 'id,username,bio,avatar_url,banner_url,verified,socials,kick_slug,twitch_login,created_at,creator_since,is_staff';
const NAME_RE = /^[a-z0-9_]{1,32}$/;

const nameOf = ch => String(ch).slice(3).toLowerCase();
const https = u => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');
// The site's script's address on its home page (/assets/index-<hash>.js), or ''
const mainScriptIn = html => ((/\/assets\/index-[\w-]+\.js/.exec(typeof html === 'string' ? html : '') || [])[0] || '');
// Its public key in its script: the first Supabase key there for role "anon" (a JWT: its middle part says), or ''
function anonKeyIn(js) {
  for (const m of String(js || '').matchAll(/eyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{20,}/g)) {
    try { if (JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role === 'anon') return m[0]; } catch {}
  }
  return '';
}
// A live_now row -> its live info (live.js's shape). relay: where the stream comes from when it isn't its own ('kick',
// 'twitch': a streamer live only there, whose stream its page plays through its relay)
function parseLiveRow(r, ch) {
  return { live: true, title: String(r.title || ''), viewers: Number.isFinite(r.viewers) ? r.viewers : null, category: String(r.category || ''),
    startedAt: toTime(r.started_at), name: String(r.username || nameOf(ch)), checked: Date.now(),
    ...(r.source && r.source !== 'antislave' ? { relay: String(r.source) } : {}) };
}
const offline = (name, ch) => ({ live: false, title: '', viewers: null, category: '', startedAt: null, name: String(name || nameOf(ch)), checked: Date.now() });
// Rows of a table by their username (ilike: its own capitals), as a Map by the name in lower case. (ilike reads _ as
// any letter: only the exact name counts)
function byUsername(rows) {
  const m = new Map();
  (Array.isArray(rows) ? rows : []).forEach(r => { if (r && typeof r.username === 'string') m.set(r.username.toLowerCase(), r); });
  return m;
}
// A streamer's profile (profiles.js's shape) from their profiles row and user_card (their followers)
function parseAntislaveProfile(p, card, ch) {
  if (!p || typeof p.username !== 'string') return null;
  const s = p.socials && typeof p.socials === 'object' ? p.socials : {};
  const socials = [
    ...['x', 'youtube', 'tiktok', 'instagram', 'discord'].map(k => social(k, s[k])),
    social('kick', p.kick_slug), social('twitch', p.twitch_login)
  ].filter(Boolean);
  const followers = card && Number.isFinite(+card.followers) ? +card.followers : null;
  return {
    platform: 'antislave', ch, url: `${AS}/${nameOf(ch)}`, name: p.username, avatar: https(p.avatar_url), banner: https(p.banner_url), bio: String(p.bio || ''),
    followers, followersText: '', verified: !!p.verified, partner: false, affiliate: false, created: toTime(p.creator_since || p.created_at),
    socials, live: null, chat: null, badges: p.is_staff ? ['staff'] : [], vods: []
  };
}
// Its stored login (the page's "sb-api-auth-token") -> { userId, name, token, expiresAt (ms) }, or null (none, or not a
// login: it needs its user and the token that renews it)
function sessionFrom(text) {
  let d; try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch { return null; }
  if (!d || typeof d !== 'object' || !d.refresh_token || !d.user || !d.user.id) return null;
  const meta = d.user.user_metadata || {};
  return { userId: String(d.user.id), name: /^[A-Za-z0-9_]{1,32}$/.test(meta.username || '') ? meta.username : '', token: String(d.access_token || ''),
    expiresAt: (+d.expires_at || 0) * 1000 };
}
// my_following's rows -> Import follows' items
const followsFrom = rows => (Array.isArray(rows) ? rows : []).filter(r => r && /^[A-Za-z0-9_]{1,32}$/.test(r.username || ''))
  .map(r => ({ ch: 'as:' + r.username.toLowerCase(), name: r.username }));
// A link on its pages -> the channel id it's for, or null (its own pages, its chat's, the overlay's)
const NOT_CHANNELS = new Set(['app', 'auth', 'api', 'assets', 'storage', 'browse', 'following', 'settings', 'dashboard', 'search', 'lounge', 'lounges', 'rooms', 'room',
  'games', 'market', 'shop', 'music', 'films', 'events', 'event', 'community', 'forum', 'privacy', 'terms', 'support', 'help', 'contact', 'golive', 'overlay',
  'popout', 'clips', 'clip', 'shorts', 'post', 'posts', 'premium', 'apps', 'developers', 'careers', 'sports', 'pit', 'movienight', 'movienights',
  'delete-account', 'delete-my-account', 'account-deletion', 'data-deletion', 'child-safety', 'child-safety-standards', 'modview', 'deck', 'recaps',
  'space', 'signup', 'login', 'logout', 'watch', 'live', 'category', 'categories', 'feed', 'earn', 'about', 'drops', 'unchained', 'home', 'notfound']);
function fromLink(href) {
  let u; try { u = new URL(href, AS + '/'); } catch { return null; }
  if (!/(^|\.)antislave\.com$/.test(u.hostname)) return null;
  const p = u.pathname.split('/').filter(Boolean);
  const n = (p[0] === 'popout' && p[2] === 'chat' && p.length === 3 ? p[1] : p.length === 1 && !NOT_CHANNELS.has(p[0].toLowerCase()) ? p[0] : '').toLowerCase();
  return NAME_RE.test(n) ? 'as:' + n : null;
}
// A request to it, in words for Settings › Developer (devlog.js), or null when it isn't its
function describeRequest(u) {
  if (!/(^|\.)antislave\.com$/.test(u.hostname)) return null;
  const p = u.pathname;
  if (/\/rest\/v1\/live_now/.test(p)) return 'who\'s live';
  if (/\/rest\/v1\/rpc\/user_card/.test(p)) return 'a profile\'s followers';
  if (/\/rest\/v1\/profiles/.test(p)) return 'profiles';
  if (/\/rest\/v1\/my_following/.test(p)) return 'follows';
  if (/\/auth\/v1\/user/.test(p)) return 'your login';
  if (/\/assets\/index-[\w-]+\.js$/.test(p)) return 'its script (its public key)';
  return u.hostname === 'api.antislave.com' ? 'API ' + p.replace(/^\/rest\/v1\//, '') : 'page';
}

/* ---------- the app's side (ctx: sites/index.js) ---------- */
function create(ctx) {
  const { site } = ctx;
  const API_BASE = ctx.devEnv('SMV_ANTISLAVE_API') || API;     // the tests' stand-ins for its API
  const PAGES = ctx.devEnv('SMV_ANTISLAVE_PAGES') || AS;       // ... and its pages
  let key = ANON_KEY, keyTried = 0;
  const call = (path, opts = {}) => ctx.fetch(API_BASE + path, { ...opts, signal: ctx.netSignal(),
    headers: { ...ctx.headers(), Accept: 'application/json', apikey: key, ...(opts.headers || {}) } });
  // Its public key again, from its script (at most once an hour): whether it's a new one
  async function freshKey() {
    if (Date.now() - keyTried < 3600e3) return false;
    keyTried = Date.now();
    try {
      const home = await ctx.pageFetch(PAGES + '/', { headers: ctx.headers(), signal: ctx.netSignal() });
      const src = home.ok ? mainScriptIn(await home.text()) : '';
      if (!src) return false;
      const js = await ctx.pageFetch(PAGES + src, { headers: ctx.headers(), signal: ctx.netSignal() });
      const k = js.ok ? anonKeyIn(await js.text()) : '';
      if (!k || k === key) return false;
      key = k;
      return true;
    } catch { return false; }
  }
  // A REST answer as JSON (with its key; a refused key read again once): the rows, or null (no answer)
  async function rest(path, opts) {
    let r = await call(path, opts);
    if (r.status === 401 && !(opts && opts.headers && opts.headers.Authorization) && await freshKey()) r = await call(path, opts);
    return r.ok ? r.json() : null;
  }
  const orNames = names => encodeURIComponent('(' + names.map(n => 'username.ilike.' + n).join(',') + ')');

  // One channel: its live_now row; without one, whether it's there at all (its profile)
  async function liveOne(ch) {
    const n = nameOf(ch);
    if (!NAME_RE.test(n)) return { missing: true };
    try {
      const live = byUsername(await rest(`/rest/v1/live_now?select=${LIVE_COLS}&username=ilike.${n}`));
      if (live.has(n)) return parseLiveRow(live.get(n), ch);
      const rows = await rest(`/rest/v1/profiles?select=username&username=ilike.${n}`);
      if (!rows) return null;
      const p = byUsername(rows).get(n);
      return p ? offline(p.username, ch) : { missing: true };
    } catch { return null; }
  }
  // Many channels at once: 40 names a question, to each of the two tables. -> { results, rest }
  async function liveBatch(chs) {
    const results = [], rest_ = [];
    const ok = chs.filter(ch => NAME_RE.test(nameOf(ch)));
    for (let i = 0; i < ok.length; i += 40) {
      const part = ok.slice(i, i + 40), names = [...new Set(part.map(nameOf))];
      try {
        const live = await rest(`/rest/v1/live_now?select=${LIVE_COLS}&or=${orNames(names)}`);
        const there = live && await rest(`/rest/v1/profiles?select=username&or=${orNames(names)}`);
        if (!live || !there) { rest_.push(...part); continue; }
        const L = byUsername(live), P = byUsername(there);
        for (const ch of part) {
          const n = nameOf(ch);
          results.push([ch, L.has(n) ? parseLiveRow(L.get(n), ch) : P.has(n) ? offline(P.get(n).username, ch) : { missing: true }]);
        }
      } catch { rest_.push(...part); }
    }
    return { results, rest: [...rest_, ...chs.filter(ch => !NAME_RE.test(nameOf(ch)))] };
  }
  async function profile(ch) {
    const n = nameOf(ch);
    if (!NAME_RE.test(n)) return { missing: true };
    try {
      const rows = await rest(`/rest/v1/profiles?select=${PROFILE_COLS}&username=ilike.${n}`);
      if (!rows) return null;
      const p = byUsername(rows).get(n);
      if (!p) return { missing: true };
      const card = await rest('/rest/v1/rpc/user_card', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_username: n }) }).catch(() => null);
      return parseAntislaveProfile(p, Array.isArray(card) ? card[0] : null, ch);
    } catch { return null; }
  }

  /* your login: read from its page's storage in a hidden window (see the top). Kept for 15 seconds: the account
     menu asks for it with signedIn and account together */
  let kept = null;
  const readJs = `(() => { try { return localStorage.getItem(${JSON.stringify(STORE_KEY)}); } catch (e) { return null; } })()`;
  // -> { s: its session or null (signed out) }, or null (couldn't tell)
  async function stored() {
    if (kept && Date.now() - kept.at < 15e3) return kept.v;
    let w = null;
    try {
      w = new ctx.BrowserWindow({ show: false, width: 800, height: 600,
        webPreferences: { partition: site.partition, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
      w.webContents.setAudioMuted(true);
      const load = url => withTimeout(w.loadURL(url).then(() => true, () => false), ctx.netTimeout, false);
      const read = () => withTimeout(w.webContents.executeJavaScript(readJs, true).then(sessionFrom, () => undefined), ctx.netTimeout, undefined);
      if (!(await load(PAGES + '/robots.txt'))) return null;
      let s = await read();
      if (s === undefined) return null;
      if (s && s.expiresAt < Date.now() + 60e3 && (await load(PAGES + '/privacy?nointro'))) {
        // its access token has run out: its own page renews it (or, its login gone, signs out) as it loads
        for (let i = 0; i < 24; i++) {
          await ctx.sleep(500);
          const n = await read();
          if (n === null || (n && n.expiresAt >= Date.now() + 60e3)) { s = n; break; }
        }
      }
      kept = { at: Date.now(), v: { s } };
      return kept.v;
    } catch { return null; } finally { if (w && !w.isDestroyed()) w.destroy(); }
  }
  const signedIn = async () => !!((await stored()) || {}).s;
  // The same, read from its page in the login window (then what's kept is asked again)
  async function signedInIn(wc) {
    const s = await withTimeout(wc.executeJavaScript(readJs, true).then(sessionFrom, () => null), ctx.netTimeout, null);
    if (s) kept = null;
    return !!s;
  }
  // its home page keeps the sign-in form behind its "Log In" button: pressed once it's there
  const loginStart = `(() => { let n = 0; const t = setInterval(() => { const b = document.querySelector('button.bar-login');
    if (b) { clearInterval(t); b.click(); } else if (++n > 60) clearInterval(t); }, 250); })()`;
  // Who: your name in its own capitals (your profile, by your user's id), else the one your login was made with;
  // signed in, no name: true; signed out: false
  async function account() {
    const st = await stored();
    if (!st || !st.s) return false;
    try {
      const rows = await rest(`/rest/v1/profiles?select=username&id=eq.${encodeURIComponent(st.s.userId)}`);
      const p = Array.isArray(rows) && rows[0];
      if (p && /^[A-Za-z0-9_]{1,32}$/.test(p.username || '')) return p.username;
    } catch {}
    return st.s.name || true;
  }
  // Whether that login still works: its auth's own answer with its token (an old token its page couldn't renew in
  // time: can't tell)
  async function loginWorks() {
    const st = await stored();
    if (!st || !st.s || !st.s.token || st.s.expiresAt < Date.now()) return null;
    try {
      const r = await call('/auth/v1/user', { headers: { Authorization: 'Bearer ' + st.s.token } });
      return r.ok ? true : r.status === 401 || r.status === 403 ? false : null;
    } catch { return null; }
  }

  /* the channels you follow: its my_following, with your login, 100 a question (by name, after the last one); for
     suggestions, read again in the background at most once a day while you're signed in */
  async function importFollows() {
    const st = await stored();
    if (!st) return { error: 'failed' };
    if (!st.s || !st.s.token) return { error: 'login' };
    const items = new Map();
    let after = '';
    for (let i = 0; i < 50; i++) {
      const r = await call(`/rest/v1/my_following?select=username&order=username.asc&limit=100${after ? '&username=gt.' + encodeURIComponent(after) : ''}`,
        { headers: { Authorization: 'Bearer ' + st.s.token } }).catch(() => null);
      if (!r) return items.size ? { items: [...items.values()] } : { error: 'failed' };
      if (r.status === 401) return { error: 'login' };
      const rows = r.ok ? await r.json().catch(() => null) : null;
      if (!Array.isArray(rows)) break;
      followsFrom(rows).forEach(x => items.set(x.ch, x));
      ctx.progress(`Found ${items.size} so far…`);
      if (rows.length < 100) break;
      after = rows[rows.length - 1].username;
    }
    return { items: [...items.values()] };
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

  return new SiteAdapter({
    id: site.id, site,
    loginUrl: AS + '/',               // (its sign-in is its home page's "Log In": loginStart)
    loginStart,
    named: true,                      // (its login says who you are: account())
    signedIn, signedInIn, account, loginWorks,
    liveOne, liveBatch,
    follows: { import: importFollows, tick: followsTick, retry() { followTried = 0; } },
    profile,
    byName: name => 'as:' + String(name).replace(/^@/, '').toLowerCase(),
    fromLink,
    loggedOut: () => { kept = null; },
    emoteHost: h => h === 'files.kick.com' || h === 'cdn.7tv.app' || h === 'www.antislave.com'
  });
}

module.exports = { create, describeRequest, fromLink, anonKeyIn, mainScriptIn, parseLiveRow, parseAntislaveProfile, sessionFrom, followsFrom, byUsername, ANON_KEY, STORE_KEY };
