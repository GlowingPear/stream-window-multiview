// Velora's main-process side (src/main/sites/velora/site.js): reading its API's answers (a channel's user, every live
// stream, whom someone follows, its emotes), its login token, links, and the adapter with its API made up. Runs offline.
const test = require('node:test');
const assert = require('node:assert/strict');
const velora = require('../../../../../src/main/sites/velora/site');
const { parseVeloraLive, parseVeloraStreams, parseVeloraProfile, parseFollowing, veloraGroups, tokenClaims, tokenFresh, fromLink, describeRequest, LOGIN_COOKIE, LIVE_LIST_MAX } = velora;
const { stubCtx, answer } = require('../stub-ctx');

const STREAM = { title: 'Late show', viewerCount: 42, categoryName: 'Just Chatting', startedAt: '2026-11-20T19:30:42.000Z', liveState: 'live',
  thumbnail: 'https://assets.velora.tv/thumbs/owl.jpg', sessionTags: ['cozy'] };
const USER = (o = {}) => ({ id: 'u-owl', username: 'NightOwl', displayName: 'Night Owl', isLive: true, streamInfo: STREAM, avatarUrl: 'https://assets.velora.tv/a/owl.png',
  bannerUrl: 'http://insecure/banner.png', bio: '<p>Hello &amp; welcome</p><p>Second</p>line<br/>three', followerCount: 1200, createdAt: '2025-01-02T00:00:00Z',
  streamTags: ['Mature'], profileLinks: [{ type: 'twitter', url: 'nightowl', visible: true }, { type: 'youtube', url: 'x', visible: false }, null,
    { type: 'website', url: 'https://owl.example', label: 'Site' }], ...o });
// a login token as its pages keep it (only its middle part is read)
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (o = {}) => `h.${b64({ sub: 'u-me', username: 'PixelPear', exp: Math.floor(Date.now() / 1000) + 900, ...o })}.sig`;

/* ---------- reading its answers ---------- */
test('a channel\'s user: live (its stream), offline (no stream, or one that has ended), and not one', () => {
  const live = parseVeloraLive(USER(), 've:nightowl');
  assert.deepEqual({ ...live, checked: 0 }, { live: true, title: 'Late show', viewers: 42, category: 'Just Chatting', startedAt: Date.UTC(2026, 10, 20, 19, 30, 42), name: 'Night Owl', checked: 0 });
  const off = parseVeloraLive(USER({ streamInfo: undefined, isLive: false, displayName: '' }), 've:nightowl');
  assert.deepEqual([off.live, off.title, off.viewers, off.category, off.startedAt, off.name], [false, '', null, '', null, 'NightOwl']);
  assert.equal(parseVeloraLive(USER({ streamInfo: { ...STREAM, liveState: 'ended' } }), 've:nightowl').live, false);
  assert.equal(parseVeloraLive(USER({ streamInfo: { title: 'x', category: 'Art' } })).category, 'Art', 'no state: its user says it\'s live');
  assert.equal(parseVeloraLive(USER({ streamInfo: { title: 'x' }, isLive: false })).live, false);
  assert.equal(parseVeloraLive(USER({ streamInfo: { ...STREAM, viewerCount: 'many' } })).viewers, null);
  assert.equal(parseVeloraLive({}, 've:nightowl'), null);
  assert.equal(parseVeloraLive(null), null);
});

test('every live stream: by channel, leaving out ones that aren\'t a channel\'s', () => {
  const m = parseVeloraStreams({ streams: [{ username: 'NightOwl', displayName: 'Night Owl', title: 'Late', viewerCount: 3, category: 'Art', startedAt: '2026-11-20T19:30:42Z' },
    { username: 'Pip' }, { username: 'login' }, { username: 'bad name' }, null] });
  assert.deepEqual([...m.keys()], ['ve:nightowl', 've:pip']);
  assert.deepEqual({ ...m.get('ve:nightowl'), checked: 0 }, { live: true, title: 'Late', viewers: 3, category: 'Art', startedAt: Date.UTC(2026, 10, 20, 19, 30, 42), name: 'Night Owl', checked: 0 });
  assert.deepEqual([m.get('ve:pip').name, m.get('ve:pip').title, m.get('ve:pip').viewers], ['Pip', '', null]);
  assert.equal(parseVeloraStreams({}), null);
  assert.equal(parseVeloraStreams(null), null);
  assert.equal(LIVE_LIST_MAX, 200);
});

test('a profile: its bio as text, only https pictures, its visible links, its stream (mature by its tags)', () => {
  const p = parseVeloraProfile(USER(), 've:nightowl');
  assert.deepEqual([p.platform, p.ch, p.url, p.name, p.avatar, p.banner, p.followers, p.created], ['velora', 've:nightowl', 'https://www.velora.tv/NightOwl', 'Night Owl',
    'https://assets.velora.tv/a/owl.png', '', 1200, Date.UTC(2025, 0, 2)]);
  assert.equal(p.bio, 'Hello & welcome\nSecondline\nthree');
  assert.deepEqual(p.socials.map(s => s.url), ['https://x.com/nightowl', 'https://owl.example']);
  assert.deepEqual(p.live, { title: 'Late show', category: 'Just Chatting', viewers: 42, startedAt: Date.UTC(2026, 10, 20, 19, 30, 42), thumb: 'https://assets.velora.tv/thumbs/owl.jpg', mature: true, language: '' });
  assert.deepEqual([p.chat, p.badges, p.vods], [null, [], []]);
  const bare = parseVeloraProfile({ username: 'pip', streamInfo: { title: 'x', category: 'Art', sessionTags: ['18+'] } }, 've:pip');
  assert.deepEqual([bare.name, bare.bio, bare.followers, bare.socials, bare.live.category, bare.live.mature], ['pip', '', null, [], 'Art', true]);
  assert.equal(parseVeloraProfile(USER({ streamTags: null, streamInfo: { ...STREAM, sessionTags: null } })).live.mature, false);
  assert.equal(parseVeloraProfile(USER({ streamInfo: undefined, isLive: false })).live, null);
  assert.equal(parseVeloraProfile({}), null);
  assert.equal(parseVeloraProfile('x'), null);
});

test('its login token: what it says, and whether it\'s still good', () => {
  assert.equal(tokenClaims(jwt()).username, 'PixelPear');
  assert.equal(tokenClaims(jwt({ sub: '' })), null, 'no user');
  assert.equal(tokenClaims('h.!!!.s'), null);
  assert.equal(tokenClaims('plain'), null);
  assert.equal(tokenClaims(null), null);
  assert.equal(tokenFresh({ exp: 2000 }, 1000e3), true);
  assert.equal(tokenFresh({ exp: 1020 }, 1000e3), false, 'about to run out');
  assert.equal(tokenFresh({ exp: 'soon' }), false);
  assert.equal(tokenFresh(null), false);
  assert.equal(LOGIN_COOKIE, 'velora_auth_token');
});

test('whom someone follows: a page of channels, and how many pages', () => {
  assert.deepEqual(parseFollowing({ following: [{ username: 'NightOwl', displayName: 'Night Owl' }, { username: 'pip' }, { username: 'bad name' }, null], totalPages: 3 }),
    { items: [{ ch: 've:nightowl', name: 'Night Owl' }, { ch: 've:pip', name: 'pip' }], pages: 3 });
  assert.equal(parseFollowing({ following: [], totalPages: 0 }).pages, 1);
  assert.equal(parseFollowing({ following: [] }).pages, 1);
  assert.equal(parseFollowing({}), null);
  assert.equal(parseFollowing(null), null);
});

// its emote list, made up
const EMOTES = { collections: [
  { type: 'global', slug: 'velora-core', displayName: 'Velora', emotes: [{ code: 'wave', assetVariants: { static2x: 'https://assets.velora.tv/emotes/wave/56.webp' } },
    { code: 'spin', isAnimated: true, assetVariants: { animated2x: 'https://assets.velora.tv/emotes/spin/56.webp', static1x: 'https://assets.velora.tv/emotes/spin/28.webp' } },
    { code: 'bad code!', assetVariants: { static1x: 'https://assets.velora.tv/x.webp' } }, { code: 'nopic', assetVariants: {} }, { code: 'old', status: 'archived', assetVariants: { static1x: 'https://x.example/o.webp' } }, null] },
  { type: 'global', id: 'g2', emotes: [{ code: 'hi', status: 'active', assetVariants: { animated2x: 'https://assets.velora.tv/emotes/hi/56.webp' } }] },
  { type: 'global', slug: 'empty', emotes: [{ code: 'none' }] },
  { type: 'channel', ownerUsername: 'NightOwl', displayName: 'Night Owl', ownerAvatarUrl: 'https://assets.velora.tv/a/owl.png', emotes: [{ code: 'owlHoot', requiredTier: 1, assetVariants: { static1x: 'https://assets.velora.tv/emotes/hoot/28.webp' } }] },
  { type: 'channel', ownerUsername: 'someoneelse', emotes: [{ code: 'theirs', assetVariants: { static1x: 'https://assets.velora.tv/t.webp' } }] },
  { type: 'global', slug: 'noemotes' }, null] };

test('its emotes: the channel\'s own first (with its picture), then its sets; each sent as its word', () => {
  const g = veloraGroups(EMOTES, 've:nightowl');
  assert.deepEqual(g.map(x => x.id), ['velora-channel', 'velora-velora-core', 'velora-g2']);
  assert.deepEqual(g[0], { id: 'velora-channel', label: 'Night Owl', emotes: [{ name: 'owlHoot', url: 'https://assets.velora.tv/emotes/hoot/28.webp', send: 'owlHoot', subs: true }], pic: 'https://assets.velora.tv/a/owl.png' });
  assert.deepEqual(g[1].emotes.map(e => [e.name, e.url]), [['wave', 'https://assets.velora.tv/emotes/wave/56.webp'], ['spin', 'https://assets.velora.tv/emotes/spin/56.webp']]);
  assert.deepEqual([g[2].label, g[2].emotes[0].url], ['Velora', 'https://assets.velora.tv/emotes/hi/56.webp'], 'no name: its site\'s; only an animated picture');
  const bySlug = veloraGroups({ collections: [{ type: 'channel', slug: 'channel-pip', emotes: [{ code: 'pipwave', assetVariants: { static1x: 'https://assets.velora.tv/p.webp' } }] }] }, 've:pip');
  assert.deepEqual([bySlug[0].id, bySlug[0].label, bySlug[0].pic], ['velora-channel', 'Channel emotes', undefined], 'its own by its slug; no picture');
  assert.equal(veloraGroups({}, 've:pip'), null);
  assert.equal(veloraGroups(null, 've:pip'), null);
});

test('links on its pages, and requests in words', () => {
  assert.equal(fromLink('https://www.velora.tv/NightOwl'), 've:nightowl');
  assert.equal(fromLink('/embed/Pip'), 've:pip');
  assert.equal(fromLink('https://velora.tv/embed/pip/chat'), null);
  assert.equal(fromLink('https://www.velora.tv/browse'), null);
  assert.equal(fromLink('https://www.velora.tv/a/b'), null);
  assert.equal(fromLink('https://example.com/pip'), null);
  assert.equal(fromLink('http://['), null);
  const d = u => describeRequest(new URL(u));
  assert.equal(d('https://api.velora.tv/api/streams/live'), 'live channels (all of them)');
  assert.equal(d('https://api.velora.tv/api/users/pip/following'), 'follow list');
  assert.equal(d('https://api.velora.tv/api/auth/profile'), 'your login (does it still work)');
  assert.equal(d('https://api.velora.tv/api/users/follow-status/u1'), 'whether you follow them');
  assert.equal(d('https://api.velora.tv/api/chat/channels/u1/mod-actions'), 'moderator check');
  assert.equal(d('https://api.velora.tv/api/users/pip'), 'channel (live and profile)');
  assert.equal(d('https://api.velora.tv/api/other'), 'API');
  assert.equal(d('https://www.velora.tv/api/emotes'), 'emotes');
  assert.equal(d('https://www.velora.tv/pip'), 'page');
  assert.equal(d('https://example.com/'), null);
});

/* ---------- the adapter, with its API made up ---------- */
// api: { url part -> answer (or a function of the request) }
function veloraWith(api, over = {}) {
  const fetch = (url, opts) => {
    const k = Object.keys(api).find(p => url.includes(p));
    if (!k) return answer({ status: 404 });
    return typeof api[k] === 'function' ? api[k](url, opts) : api[k];
  };
  const { ctx, rec } = stubCtx('velora', { fetch, ...over });
  return { a: velora.create(ctx), rec };
}
const loginCookie = (value = jwt(), domain = '.velora.tv') => [{ name: LOGIN_COOKIE, domain, value }];

test('the adapter: its login page, signed in by its login cookie, who you are by its token, the login checked with a fresh one', async () => {
  let works = 200;
  const { a, rec } = veloraWith({ '/api/auth/profile': () => answer({ status: works, json: {} }) }, { cookies: loginCookie(encodeURIComponent(jwt())) });
  assert.equal(a.loginUrl, 'https://www.velora.tv/login');
  assert.equal(a.named, true);
  assert.equal(await a.signedIn(), true);
  assert.equal(await a.account(), 'PixelPear');
  assert.equal(rec.fetched.length, 0, 'no question to it for that');
  assert.equal(await a.loginWorks(), true);
  assert.equal(rec.fetched[0].url, 'https://api.velora.tv/api/auth/profile');
  assert.match(rec.fetched[0].opts.headers.Authorization, /^Bearer h\./);
  works = 401;
  assert.equal(await a.loginWorks(), false, 'it has signed the app out');
  works = 503;
  assert.equal(await a.loginWorks(), null, 'no answer: can\'t tell');
  assert.equal(await veloraWith({}, { cookies: loginCookie() }).a.loginWorks(), null, 'offline');
  assert.equal(await veloraWith({}, { cookies: loginCookie(jwt({ exp: 1 })) }).a.loginWorks(), null, 'run out: can\'t ask');
  assert.equal(await veloraWith({}, { cookies: loginCookie(jwt({ username: '' })) }).a.account(), true, 'no name in it');
  assert.equal(await veloraWith({}, { cookies: loginCookie('%E0%A4%A') }).a.signedIn(), false, 'not a token');
  assert.equal(await veloraWith({}, { cookies: loginCookie(jwt(), '.example.com') }).a.signedIn(), false, 'another site\'s cookie of that name');
  assert.equal(await veloraWith({}, { cookies: loginCookie('') }).a.signedIn(), false);
  const out = veloraWith({});
  assert.deepEqual([await out.a.signedIn(), await out.a.account(), await out.a.loginWorks()], [false, false, null]);
  assert.equal(a.byName('@NightOwl'), 've:nightowl');
  assert.equal(a.fromLink('https://www.velora.tv/pip'), 've:pip');
  assert.equal(a.emoteHost('assets.velora.tv'), true);
  assert.equal(a.emoteHost('example.com'), false);
});

test('a broken cookie store reads as signed out', async () => {
  const { ctx } = stubCtx('velora');
  ctx.session = () => ({ cookies: { get: () => Promise.reject(new Error('gone')) } });
  assert.equal(await velora.create(ctx).signedIn(), false);
});

test('one channel: live, offline, missing, unreadable; the tests\' stand-in API', async () => {
  const { a, rec } = veloraWith({ '/api/users/nightowl': answer({ json: USER() }), '/api/users/quiet': answer({ json: USER({ streamInfo: undefined, isLive: false }) }),
    '/api/users/broken': answer({ status: 500 }), '/api/users/junk': answer({ text: 'junk' }), '/api/users/odd': answer({ json: { nope: 1 } }) });
  assert.equal((await a.liveOne('ve:nightowl')).live, true);
  assert.equal(rec.fetched[0].url, 'https://api.velora.tv/api/users/nightowl');
  assert.equal(rec.fetched[0].opts.headers.Authorization, undefined, 'asked without your login');
  assert.equal((await a.liveOne('ve:quiet')).live, false);
  assert.deepEqual(await a.liveOne('ve:gone'), { missing: true });
  assert.equal(await a.liveOne('ve:broken'), null);
  assert.equal(await a.liveOne('ve:junk'), null);
  assert.equal(await a.liveOne('ve:odd'), null);
  assert.equal(await veloraWith({}, { fetch: () => { throw new Error('offline'); } }).a.liveOne('ve:nightowl'), null);
  const stand = veloraWith({ '127.0.0.1': answer({ json: USER() }) }, { env: { SMV_VELORA_API: 'http://127.0.0.1:9', SMV_VELORA_WWW: 'http://127.0.0.1:8' } });
  await stand.a.liveOne('ve:nightowl');
  await stand.a.emotes.pick('ve:nightowl');
  assert.deepEqual(stand.rec.fetched.map(f => f.url), ['http://127.0.0.1:9/api/users/nightowl', 'http://127.0.0.1:8/api/emotes?channel=nightowl']);
});

test('many channels: every live one in one answer, the rest offline; a list that may be cut short asks the rest one at a time', async () => {
  const streams = [{ username: 'NightOwl', title: 'Late' }];
  const { a, rec } = veloraWith({ '/api/streams/live': answer({ json: { streams } }) });
  const r = await a.liveBatch(['ve:nightowl', 've:pip']);
  assert.deepEqual(r.results.map(([ch, x]) => [ch, x.live]), [['ve:nightowl', true], ['ve:pip', false]]);
  assert.deepEqual(r.rest, []);
  assert.equal(rec.fetched.length, 1);
  const many = Array.from({ length: LIVE_LIST_MAX }, (_, i) => ({ username: 'ch' + i }));
  const full = await veloraWith({ '/api/streams/live': answer({ json: { streams: many } }) }).a.liveBatch(['ve:ch3', 've:pip']);
  assert.deepEqual([full.results.map(x => x[0]), full.rest], [['ve:ch3'], ['ve:pip']]);
  assert.deepEqual(await veloraWith({ '/api/streams/live': answer({ status: 500 }) }).a.liveBatch(['ve:pip']), { results: [], rest: ['ve:pip'] });
  assert.deepEqual(await veloraWith({ '/api/streams/live': answer({ json: {} }) }).a.liveBatch(['ve:pip']), { results: [], rest: ['ve:pip'] });
  assert.deepEqual(await veloraWith({}, { fetch: () => { throw new Error('offline'); } }).a.liveBatch(['ve:pip']), { results: [], rest: ['ve:pip'] });
});

test('a profile: whether you follow them, asked with a fresh login only', async () => {
  let follows = { isFollowing: true };
  const api = { '/follow-status/u-owl': () => answer({ json: follows }), '/api/users/nightowl': answer({ json: USER() }), '/api/users/odd': answer({ json: { nope: 1 } }), '/api/users/broken': answer({ status: 500 }) };
  const { a, rec } = veloraWith(api, { cookies: loginCookie() });
  const p = await a.profile('ve:nightowl');
  assert.deepEqual([p.name, p.following, p.loggedIn], ['Night Owl', { since: null }, true]);
  assert.equal(rec.fetched[1].url, 'https://api.velora.tv/api/users/follow-status/u-owl');
  follows = { isFollowing: false };
  assert.equal((await a.profile('ve:nightowl')).following, false);
  follows = { other: 1 };
  assert.equal((await a.profile('ve:nightowl')).following, undefined, 'not its answer');
  assert.deepEqual(await a.profile('ve:gone'), { missing: true });
  assert.equal(await a.profile('ve:broken'), null);
  assert.equal(await a.profile('ve:odd'), null);
  const failing = veloraWith({ ...api, '/follow-status/': answer({ status: 500 }) }, { cookies: loginCookie() });
  assert.equal((await failing.a.profile('ve:nightowl')).following, undefined);
  const throwing = veloraWith({ ...api, '/follow-status/': () => { throw new Error('offline'); } }, { cookies: loginCookie() });
  assert.equal((await throwing.a.profile('ve:nightowl')).following, undefined);
  const stale = veloraWith(api, { cookies: loginCookie(jwt({ exp: 1 })) });
  assert.equal((await stale.a.profile('ve:nightowl')).following, undefined);
  assert.equal(stale.rec.fetched.length, 1, 'run out: not asked');
  const out = veloraWith(api);
  assert.equal((await out.a.profile('ve:nightowl')).loggedIn, undefined);
});

test('follows: whom your login follows, a page at a time; read again in the background at most once a day', async () => {
  const pages = { 1: { following: [{ username: 'NightOwl', displayName: 'Night Owl' }], totalPages: 2 }, 2: { following: [{ username: 'pip' }, { username: 'nightowl' }], totalPages: 2 } };
  const api = { '/following': url => answer({ json: pages[new URL(url).searchParams.get('page')] }) };
  const { a, rec } = veloraWith(api, { cookies: loginCookie() });
  const r = await a.follows.import();
  assert.deepEqual(r.items, [{ ch: 've:nightowl', name: 'nightowl' }, { ch: 've:pip', name: 'pip' }]);
  assert.deepEqual(rec.fetched.map(f => f.url), ['https://api.velora.tv/api/users/PixelPear/following?limit=100&page=1', 'https://api.velora.tv/api/users/PixelPear/following?limit=100&page=2']);
  assert.deepEqual(rec.progress, ['Found 1 so far…', 'Found 2 so far…']);
  assert.deepEqual(await veloraWith(api).a.follows.import(), { error: 'login' });
  assert.deepEqual(await veloraWith({ '/following': answer({ status: 500 }) }, { cookies: loginCookie() }).a.follows.import(), { error: 'failed' });
  assert.deepEqual(await veloraWith({}, { fetch: () => { throw new Error('offline'); }, cookies: loginCookie() }).a.follows.import(), { error: 'failed' });
  const cut = veloraWith({ '/following': url => (url.endsWith('page=1') ? answer({ json: pages[1] }) : answer({ status: 500 })) }, { cookies: loginCookie() });
  assert.deepEqual((await cut.a.follows.import()).items, [{ ch: 've:nightowl', name: 'Night Owl' }], 'a later page that fails: what it found');
  // in the background
  await a.follows.tick(Date.now());
  assert.equal(rec.kept.length, 1);
  await a.follows.tick(Date.now());
  assert.equal(rec.kept.length, 1, 'not again so soon');
  a.follows.retry();
  rec.saved = { at: Date.now(), items: [] };
  await a.follows.tick(Date.now());
  assert.equal(rec.kept.length, 1, 'read today');
  const out = veloraWith(api);
  await out.a.follows.tick(Date.now());
  assert.equal(out.rec.fetched.length, 0, 'signed out: not read');
  const busy = veloraWith(api, { busy: true, cookies: loginCookie() });
  await busy.a.follows.tick(Date.now());
  assert.equal(busy.rec.fetched.length, 0, 'another import is running');
  const nothing = veloraWith({ '/following': answer({ json: { following: [] } }) }, { cookies: loginCookie() });
  await nothing.a.follows.tick(Date.now());
  assert.equal(nothing.rec.kept.length, 0, 'an empty list isn\'t kept');
  const failed = veloraWith({}, { cookies: loginCookie() });
  await failed.a.follows.tick(Date.now());
  assert.equal(failed.rec.kept.length, 0);
});

test('whether you moderate a channel: your own; its moderators\' log opens for you (a fresh login); otherwise can\'t tell', async () => {
  let status = 200;
  const api = { '/mod-actions': () => answer({ status, json: {} }), '/api/users/nightowl': answer({ json: USER() }), '/api/users/noid': answer({ json: { username: 'noid' } }) };
  const { a, rec } = veloraWith(api, { cookies: loginCookie() });
  assert.equal(await a.modCheck('ve:pixelpear'), true, 'your own channel');
  assert.equal(rec.fetched.length, 0);
  assert.equal(await a.modCheck('ve:nightowl'), true);
  assert.equal(rec.fetched[1].url, 'https://api.velora.tv/api/chat/channels/u-owl/mod-actions?limit=1');
  status = 403;
  assert.equal(await a.modCheck('ve:nightowl'), false);
  status = 500;
  assert.equal(await a.modCheck('ve:nightowl'), null);
  assert.equal(await a.modCheck('ve:noid'), null, 'no user id');
  assert.equal(await a.modCheck('ve:gone'), null);
  assert.equal(await veloraWith({ ...api, '/mod-actions': () => { throw new Error('offline'); } }, { cookies: loginCookie() }).a.modCheck('ve:nightowl'), null);
  assert.equal(await veloraWith(api, { cookies: loginCookie(jwt({ exp: 1 })) }).a.modCheck('ve:nightowl'), null, 'run out');
  assert.equal(await veloraWith(api).a.modCheck('ve:nightowl'), null, 'signed out');
});

test('emotes: its list as the picker\'s groups; the channel\'s own names, for new emotes', async () => {
  const { a, rec } = veloraWith({ '/api/emotes': answer({ json: EMOTES }) });
  const picked = await a.emotes.pick('ve:nightowl');
  assert.deepEqual([picked.groups.map(g => g.id), picked.id], [['velora-channel', 'velora-velora-core', 'velora-g2'], null]);
  assert.equal(rec.fetched[0].url, 'https://www.velora.tv/api/emotes?channel=nightowl');
  assert.deepEqual(await a.emotes.list('ve:nightowl'), { names: ['owlHoot'], id: null });
  assert.equal(await a.emotes.list('ve:pip'), null, 'no emotes of its own');
  assert.deepEqual(a.emotes.addOns, {});
  assert.deepEqual((await veloraWith({ '/api/emotes': answer({ status: 500 }) }).a.emotes.pick('ve:pip')).groups, []);
  assert.deepEqual((await veloraWith({ '/api/emotes': answer({ json: {} }) }).a.emotes.pick('ve:pip')).groups, []);
  assert.deepEqual((await veloraWith({}, { fetch: () => { throw new Error('offline'); } }).a.emotes.pick('ve:pip')).groups, []);
});
