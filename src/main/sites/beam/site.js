// Beam's main-process side (what every site module gives: sites/index.js). Its public API answers without a login:
// a channel (/api/main/api/v1/channel/<name, uuid or beamstreamgg%2F<uuid>>) with its live stream, many channels at once
// (/channels/multi, by their names), their live streams (/channels/multi-live-streams, by their numbers) and followers
// (/channels/multi-followers), who's watching a channel by where they watch (/channel/<number>/viewers-breakdown: a
// live stream's viewers count everyone on every site it's streamed to, so the app shows Beam's own), a channel's past broadcasts (/channel/<number>/videos), and the games its streams are of
// (games.beamstream.gg/digest). With your login: who you are (/auth/user, and your own channel: /channel), the channels
// you follow (/followed-channel-ids) and the chats you moderate (/api/chat/api/v1/moderators/me).
// The top half is plain logic (tested on its own); create() below wires it into the app.
const { SiteAdapter } = require('../adapter');   // (what every site's adapter has: adapter.js)
const { social } = require('../../profiles');

const BM = 'https://beamstream.gg';
const API = BM + '/api/main/api/v1';
const GAMES = 'https://games.beamstream.gg';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = v => (v == null ? '' : String(v));
const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

// A channel id's part of its addresses (and of its API's): its name or uuid, or beamstreamgg%2F<uuid> for "bm:g:<uuid>"
const slugOf = ch => (ch.startsWith('bm:g:') ? 'beamstreamgg%2F' + ch.slice(5) : ch.slice(3));
// ... as its API's "slug" says it (/channels/multi takes and gives it so: beamstreamgg/<uuid>)
const slugText = ch => (ch.startsWith('bm:g:') ? 'beamstreamgg/' + ch.slice(5) : ch.slice(3));
// A slug Beam gives -> its channel id, or null
function idOfSlug(slug) {
  const s = str(slug), g = /^beamstreamgg\/(.+)$/i.exec(s);
  if (g) return UUID.test(g[1]) ? 'bm:g:' + g[1].toLowerCase() : null;
  return UUID.test(s) || /^[A-Za-z0-9_]{1,40}$/.test(s) ? 'bm:' + s.toLowerCase() : null;
}
// Its own pages that aren't channels (the first part of their address; src/page/sites/beam/site.js has the same list)
const APP_PAGES = new Set(['store', 'studio', 'login', 'join', 'channel', 'moderator', 'desktop', 'ember-checkout', 'giveaway', 'what-is-beam', 'about',
  'pricing', 'badges', 'legal', 'privacy', 'terms', 'ai', 'press', 'dmca', 'moderate', 'oauth', 'embers', 'premium', 'invite', 'apps', 'delete-data',
  'delete-account', 'screensaver', 'screensaver2', 'feature-demo', 'interaction-preview', 'support', 'roadmap', 'settings', 'app-stream',
  'app-screen-stream', 'code', 'whispers', 'checkout-return', 'oauth-return', 'paypal-return', 'app-return', 'web-return', 'stripe-return',
  'extension-privacy', 'desktop-privacy', 'ko', 'defiant', 'logos', 'half', 'quarter', 'clip', 'game', 'category', 'api', 'assets', 'icons', 'i18n']);
// A link on its pages -> the channel id it's for, or null: a channel's page, and its chat, player, profile and videos
function fromLink(href) {
  let u; try { u = new URL(href, BM + '/'); } catch { return null; }
  if (u.hostname !== 'beamstream.gg' && u.hostname !== 'www.beamstream.gg') return null;
  let p = u.pathname.split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  if (/^beamstreamgg\//i.test(p[0] || '')) p = [...p[0].split('/'), ...p.slice(1)];
  let ch, rest;
  if (/^beamstreamgg$/i.test(p[0] || '')) { ch = UUID.test(p[1] || '') ? 'bm:g:' + p[1].toLowerCase() : null; rest = p.slice(2); }
  else { const n = (p[0] || '').replace(/^@/, ''); ch = n && !APP_PAGES.has(n.toLowerCase()) ? idOfSlug(n) : null; rest = p.slice(1); }
  return ch && (!rest.length || ['chat', 'obs-chat', 'embed', 'profile', 'videos'].includes(rest[0].toLowerCase())) ? ch : null;
}

// Its categories that aren't games (a stream's category: 'music', 'just_chatting') in words
const categoryName = c => { const s = str(c).replace(/[_-]+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
// A live stream's category: its game's name (games: { <id>: name }), or its category's
const categoryOf = (ls, games = {}) => (ls.gameId != null ? str(games[ls.gameId]) : '') || categoryName(ls.category);
// The games' digest (games.beamstream.gg/digest?id=…) -> { <id>: name }
function parseGames(d) {
  const out = {};
  if (d && typeof d === 'object') for (const g of Object.values(d)) if (g && g.id != null && g.name) out[g.id] = str(g.name);
  return out;
}
// A channel's live stream (its liveStream, or one of /channels/multi-live-streams) -> its live info
function liveInfo(ls, name, games) {
  return {
    live: !!ls, title: ls ? str(ls.title) : '', viewers: ls ? num(ls.viewers) : null, category: ls ? categoryOf(ls, games) : '',
    startedAt: ls ? num(ls.startedAt) : null, name, checked: Date.now()
  };
}
// Who's watching a channel, by where they watch (/channel/<number>/viewers-breakdown: { internal, kick, twitch, … },
// or those under sources), -> how many watch on Beam itself (Beam's own page names internal and beam "BEAM"), or null
// when it isn't one. A live stream's own viewers are everyone watching on every site Beam streams it to.
function ownViewers(d) {
  const s = d && typeof d === 'object' && d.sources && typeof d.sources === 'object' ? d.sources : d;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  return ['internal', 'beam'].reduce((n, k) => n + (num(s[k]) || 0), 0);
}
// A channel's answer (/channel/<slug>) -> its live info, or null when it isn't one
function parseBeamLive(d, ch, games) {
  if (!d || typeof d !== 'object' || !d.id) return null;
  return liveInfo(d.liveStream || null, str(d.name || d.slug || ch.replace(/^bm:(g:)?/, '')), games);
}
// Its pictures: a channel's avatar and banner are uuids
const avatarUrl = id => (UUID.test(str(id)) ? `https://content.beamstream.gg/avatars/${id}-large.jpeg` : '');
const bannerUrl = id => (UUID.test(str(id)) ? `https://content.beamstream.gg/covers/${id}-desktop.jpeg` : '');
// Its description: a Quill document ({ ops: [{ insert }] }) -> its words
const quillText = q => (q && Array.isArray(q.ops) ? q.ops.map(o => (typeof (o && o.insert) === 'string' ? o.insert : '')).join('') : str(typeof q === 'string' ? q : '')).trim();
// Its social links ({ type, username | pathname | address }) as the profiles' ({ site, label, url })
function beamSocials(list) {
  return (Array.isArray(list) ? list : []).map(s => {
    if (!s || typeof s !== 'object') return null;
    if (s.address) { let host = ''; try { host = new URL(s.address).hostname.replace(/^www\./, ''); } catch {} return social('web', s.address, host || 'Link'); }
    const v = str(s.username || s.pathname).replace(/^\//, '');
    return /^gtribe/.test(str(s.type)) ? null : social(s.type, v);
  }).filter(Boolean).slice(0, 10);
}
// Its past broadcasts (/channel/<number>/videos: its recordings) as the profiles' ({ id, start, end, title, category })
function beamVods(list, games) {
  return (Array.isArray(list) ? list : []).map(v => {
    const d = v && v.data;
    if (!d || !num(d.startedAt) || !num(d.endedAt)) return null;
    return { id: str(d.id || v.id), start: +d.startedAt, end: +d.endedAt, title: str(d.title).slice(0, 200), category: categoryOf(d, games), views: num(d.viewers) };
  }).filter(Boolean);
}
// A streamer's profile from their channel's answer (profiles.js's shape), with their followers and their chat's room
function parseBeamProfile(d, ch, { followers = null, room = null, games = {}, vods = [] } = {}) {
  if (!d || typeof d !== 'object' || !d.id) return null;
  const ls = d.liveStream, x = room && room.restrictions;
  return {
    platform: 'beam', ch, url: `${BM}/${slugOf(ch)}`, name: str(d.name || d.slug), avatar: avatarUrl(d.avatar), banner: bannerUrl(d.banner),
    bio: quillText(d.description).slice(0, 1000), followers: num(followers), verified: (Array.isArray(d.badges) ? d.badges : []).some(b => /verified|partner/i.test(str(b && (b.type || b)))),
    partner: false, affiliate: false, created: null, socials: beamSocials(d.social),
    live: ls ? { title: str(ls.title), category: categoryOf(ls, games), viewers: num(ls.viewers), startedAt: num(ls.startedAt), thumb: '', mature: +ls.ageRating >= 18, language: str(ls.sourceLang) } : null,
    chat: x ? { followersOnly: !!x.followerOnly, followMinutes: x.followerOnly ? num(x.followerMinDuration) : null, subsOnly: !!x.subscriberOnly,
      emoteOnly: !!(x.emoteOnlyBeam || x.emoteOnlyUnichat), slowSeconds: num(x.slowModeSeconds) || null } : null,
    badges: [], vods: beamVods(vods, games)
  };
}
// /channels/multi's answer -> Map(channel id -> its channel), for the ones asked (by their slugs)
function multiByCh(list) {
  const out = new Map();
  for (const c of Array.isArray(list) ? list : []) { const ch = c && idOfSlug(c.slug); if (ch && c.id) out.set(ch, c); }
  return out;
}
// Who you are (/auth/user, with your login) -> { userId, channelId }, or null
const whoFrom = d => (d && d.userId ? { userId: str(d.userId), channelId: str(d.channelId) } : null);
// The chats you moderate (/api/chat/api/v1/moderators/me) -> their numbers
const modChannels = d => (d && Array.isArray(d.channels) ? d.channels.map(c => str(c && c.channelId)).filter(Boolean) : []);
// Its login: a cookie its sign-in leaves that its pages' scripts can't read (HttpOnly), not one of Cloudflare's
const isLoginCookie = c => !!(c && c.httpOnly && c.value && /(^|\.)beamstream\.gg$/.test(str(c.domain).replace(/^\./, '')) && !/^(__cf|_cf|cf_)/i.test(str(c.name)));

// A request to Beam, in words for Settings › Developer (devlog.js), or null when it isn't Beam's
function describeRequest(u) {
  if (!/(^|\.)beamstream\.gg$/.test(u.hostname)) return null;
  if (u.hostname === 'games.beamstream.gg') return 'games\' names';
  const p = u.pathname.replace(/^\/api\/(main|chat)\/api\/v1/, '');
  if (/^\/channels\/multi-live-streams$/.test(p)) return 'many channels\' live streams';
  if (/^\/channels\/multi-followers$/.test(p)) return 'follower counts';
  if (/^\/channels\/multi$/.test(p)) return 'many channels at once';
  if (/^\/channel\/[^/]+\/videos$/.test(p)) return 'past broadcasts';
  if (/^\/channel\/[^/]+\/viewers-breakdown$/.test(p)) return 'who\'s watching, by site';
  if (/^\/channel\/[^/]+$/.test(p)) return 'a channel (its live stream)';
  if (p === '/channel') return 'your own channel (your name)';
  if (p === '/auth/user') return 'whether you\'re signed in';
  if (p === '/followed-channel-ids') return 'the channels you follow';
  if (p === '/moderators/me') return 'the chats you moderate';
  if (/^\/rooms\/[^/]+$/.test(p)) return 'a chat\'s settings';
  return 'page';
}

/* ---------- the app's side (ctx: sites/index.js) ---------- */
function create(ctx) {
  const { site } = ctx;
  const BM_API = ctx.devEnv('SMV_BEAM_API');   // the tests' stand-in for its API
  const api = url => (BM_API ? url.replace(/^https:\/\/(beamstream\.gg|games\.beamstream\.gg)/, BM_API) : url);
  const get = url => ctx.pageFetch(api(url), { headers: { ...ctx.headers(), Accept: 'application/json' }, signal: ctx.netSignal() });
  const post = (url, body) => ctx.pageFetch(api(url), { method: 'POST', headers: { ...ctx.headers(), Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: ctx.netSignal() });
  const mine = url => ctx.loginFetch(api(url), { headers: { ...ctx.headers(), Accept: 'application/json' }, signal: ctx.netSignal() });
  const json = async r => (r && r.ok ? r.json() : null);

  // The games' names, kept (a game's name doesn't change): ids -> { <id>: name }
  const games = new Map();
  async function gameNames(ids) {
    const want = [...new Set(ids.filter(x => x != null && x !== '').map(String))].filter(id => !games.has(id));
    for (let i = 0; i < want.length; i += 100) {
      try {
        const d = await json(await get(`${GAMES}/digest?` + want.slice(i, i + 100).map(id => 'id=' + encodeURIComponent(id)).join('&')));
        if (games.size > 2000) games.clear();
        for (const [id, name] of Object.entries(parseGames(d))) games.set(String(id), name);
      } catch {}
    }
    return Object.fromEntries(ids.filter(x => x != null).map(id => [id, games.get(String(id)) || '']));
  }

  // Beam's own viewers of live channels (ownViewers): each live info's viewers, asked a few at a time; unread: none
  // (its stream's number is everyone's on every site). [[info, channel number]] -> the same infos
  async function ownOf(list) {
    const live = list.filter(([x, id]) => x && x.live && id);
    for (let i = 0; i < live.length; i += 6) {
      await Promise.all(live.slice(i, i + 6).map(async ([x, id]) => {
        x.viewers = ownViewers(await get(`${API}/channel/${id}/viewers-breakdown`).then(json).catch(() => null));
      }));
    }
    return list.map(([x]) => x);
  }

  // One channel: is it live (404: Beam has no such channel)
  async function channelOf(ch) {
    const r = await get(`${API}/channel/${slugOf(ch)}`);
    if (r.status === 404) return { missing: true };
    return r.ok ? r.json() : null;
  }
  async function liveOne(ch) {
    try {
      const d = await channelOf(ch);
      if (!d || d.missing) return d;
      const ls = d.liveStream;
      const [x] = await ownOf([[parseBeamLive(d, ch, ls && ls.gameId != null ? await gameNames([ls.gameId]) : {}), d.id]]);
      return x;
    } catch { return null; }
  }
  // Many at once: their channels by name (up to 100 a question), then those channels' live streams by number. One it
  // didn't answer for (a name that has changed, a channel gone) is asked on its own (rest).
  async function liveBatch(chs) {
    const results = [], rest = [];
    for (let i = 0; i < chs.length; i += 100) {
      const part = chs.slice(i, i + 100);
      let byCh = null, streams = null;
      try {
        byCh = multiByCh(await json(await post(`${API}/channels/multi`, { slugs: part.map(slugText) })));
        const ids = part.map(c => byCh.get(c)).filter(Boolean).map(c => String(c.id));
        streams = ids.length ? await json(await post(`${API}/channels/multi-live-streams`, { ids })) : {};
      } catch {}
      if (!byCh || !streams || typeof streams !== 'object') { rest.push(...part); continue; }
      const g = await gameNames(Object.values(streams).filter(Boolean).map(s => s.gameId).filter(x => x != null));
      const got = [];
      for (const c of part) {
        const d = byCh.get(c);
        if (!d || !(String(d.id) in streams)) { rest.push(c); continue; }
        got.push([c, liveInfo(streams[d.id] || null, str(d.name || d.slug), g), String(d.id)]);
      }
      await ownOf(got.map(([, x, id]) => [x, id]));
      results.push(...got.map(([c, x]) => [c, x]));
    }
    return { results, rest };
  }

  // Signed in: its login's cookie (isLoginCookie)
  const signedIn = () => ctx.session().cookies.get({ domain: 'beamstream.gg' }).then(l => l.some(isLoginCookie), () => false);
  // Who you are, with your login -> { userId, channelId }, false (Beam says you're signed out), or null (no answer)
  async function who() {
    try {
      const r = await mine(`${API}/auth/user`);
      if (r.status === 401 || r.status === 403) return false;
      return r.ok ? whoFrom(await r.json()) : null;
    } catch { return null; }
  }
  // Your name: your own channel's (its address's name, else, an address that's a long id, the name it shows), from
  // Beam with your login; signed in but unread: true
  async function account() {
    if (!(await signedIn())) return false;
    const w = await who();
    if (w === false) return false;
    try {
      const c = await json(await mine(`${API}/channel`));
      const ch = c && idOfSlug(c.slug);
      if (ch && !ch.startsWith('bm:g:') && !UUID.test(ch.slice(3))) return ch.slice(3);
      const name = str(c && c.name).trim();
      if (/^[\w.-]{1,40}$/.test(name) && !UUID.test(name)) return name;
    } catch {}
    return true;
  }
  const loginWorks = async () => { const w = await who(); return w === false ? false : w ? true : null; };

  // Whether you can moderate a channel: yours, or one of the chats Beam says you moderate (signed out: can't tell)
  async function modCheck(ch) {
    if (!(await signedIn())) return null;
    const w = await who();
    if (!w) return null;
    const c = await channelOf(ch).catch(() => null);
    if (!c || !c.id) return null;
    if (w.channelId && w.channelId === String(c.id)) return true;
    try { const r = await mine(BM + '/api/chat/api/v1/moderators/me'); return r.ok ? modChannels(await r.json()).includes(String(c.id)) : null; } catch { return null; }
  }

  /* the channels you follow: their numbers (with your login), then their names (/channels/multi) */
  async function importFollows() {
    if (!(await signedIn())) return { error: 'login' };
    let ids;
    try {
      const r = await mine(`${API}/followed-channel-ids`);
      if (r.status === 401 || r.status === 403) return { error: 'login' };
      ids = r.ok ? await r.json() : null;
    } catch { ids = null; }
    if (!Array.isArray(ids)) return null;
    const items = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      let list = null;
      try { list = await json(await post(`${API}/channels/multi`, { ids: ids.slice(i, i + 100).map(String) })); } catch {}
      if (!Array.isArray(list)) return items.size ? { items: [...items].map(([ch, name]) => ({ ch, name })) } : null;
      for (const [ch, c] of multiByCh(list)) items.set(ch, str(c.name || c.slug));
      ctx.progress(`Found ${items.size} so far…`);
    }
    return { items: [...items].map(([ch, name]) => ({ ch, name })) };
  }
  // For suggestions while you're signed in: what Import follows found, read again at most once a day, and who's live
  // among them (two questions per 100 channels, every 2 minutes)
  let followLive = new Map(), followLiveAt = 0, followTried = 0;
  async function followsTick(now) {
    if (!(await signedIn())) { if (followLive.size) { followLive = new Map(); ctx.follows.changed(); } return; }
    const saved = ctx.follows.saved();
    if ((!saved || now - saved.at > 24 * 3600e3) && now - followTried > 6 * 3600e3 && !ctx.importing.busy()) {
      await ctx.importing.run(async () => {
        followTried = now;
        const r = await importFollows().catch(() => null);
        if (r && r.items && r.items.length) ctx.follows.keep(r.items);
      });
    }
    const chs = ((ctx.follows.saved() || {}).items || []).map(x => x.ch);
    if (chs.length && now - followLiveAt > 120e3) {
      const r = await liveBatch(chs).catch(() => null);
      if (r) {
        const m = new Map(r.results.filter(([, x]) => x && x.live).map(([ch, x]) => [ch, x]));
        if (m.size || followLive.size) ctx.follows.changed();
        followLive = m; followLiveAt = now;
      }
    }
  }

  /* a streamer's profile: their channel, followers, chat settings, past broadcasts, who's watching on Beam and whether you follow them */
  async function profile(ch) {
    const d = await channelOf(ch).catch(() => null);
    if (!d || d.missing) return d;
    const id = String(d.id);
    const [fol, room, vods, watching] = await Promise.all([
      post(`${API}/channels/multi-followers`, { ids: [id] }).then(json).catch(() => null),
      get(`${BM}/api/chat/api/v1/rooms/${id}`).then(json).catch(() => null),
      get(`${API}/channel/${id}/videos`).then(json).catch(() => null),
      d.liveStream ? get(`${API}/channel/${id}/viewers-breakdown`).then(json).catch(() => null) : null
    ]);
    const ids = [d.liveStream && d.liveStream.gameId, ...(Array.isArray(vods) ? vods.map(v => v && v.data && v.data.gameId) : [])].filter(x => x != null);
    const p = parseBeamProfile(d, ch, { followers: fol && fol[id], room, vods, games: ids.length ? await gameNames(ids) : {} });
    if (p && p.live) p.live.viewers = ownViewers(watching);   // (Beam's own, as in its live check)
    // whether you follow them: the channels you follow, with your login (signed out: not asked)
    if (p && (await signedIn())) {
      try {
        const r = await mine(`${API}/followed-channel-ids`);
        const ids = r.ok ? await r.json() : null;
        if (r.status === 401 || r.status === 403) p.loggedIn = false;
        else if (Array.isArray(ids)) { p.following = ids.map(String).includes(id) ? { since: null } : false; p.loggedIn = true; }
      } catch {}
    }
    return p;
  }

  return new SiteAdapter({
    id: site.id, site,
    loginUrl: BM + '/login',
    named: true,                      // (your own channel says who you are: account())
    signedIn, account, loginWorks,
    liveOne, liveBatch,
    follows: { import: importFollows, tick: followsTick, live: () => followLive,
      clearLive() { followLive = new Map(); }, retry() { followTried = 0; } },
    modCheck,
    profile,
    byName: name => 'bm:' + String(name).replace(/^@/, '').toLowerCase(),
    fromLink,
    emoteHost: h => h === 'content.beamstream.gg' || h === 'img-proxy.beamstream.gg'
  });
}

module.exports = { create, describeRequest, fromLink, slugOf, slugText, idOfSlug, categoryOf, parseGames, parseBeamLive, ownViewers, parseBeamProfile, beamSocials, beamVods,
  quillText, avatarUrl, bannerUrl, multiByCh, whoFrom, modChannels, isLoginCookie, liveInfo };
