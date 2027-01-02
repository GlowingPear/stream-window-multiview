// Antislave's main-process side (src/main/sites/antislave/site.js): reading its REST answers (who's live, profiles,
// follows), its public key in its script, its login in its page's storage, links, and the adapter with the site
// replaced by made-up answers and a made-up hidden window. Runs offline. Made-up channels and people.
const test = require('node:test');
const assert = require('node:assert/strict');
const antislave = require('../../../../../src/main/sites/antislave/site');
const { parseLiveRow, parseAntislaveProfile, sessionFrom, followsFrom, byUsername, anonKeyIn, mainScriptIn, fromLink, describeRequest, ANON_KEY } = antislave;
const { stubCtx, answer } = require('../stub-ctx');

// a live_now row and a profiles row, as its API gives them (read 2027-01-01)
const LIVE = { username: 'NightOwl', title: 'Late show', category: 'IRL', viewers: null, chatters: 9, started_at: '2026-12-31T15:01:19.367+00:00', source: 'antislave',
  kick_slug: 'nightowl', twitch_login: 'NightOwl', avatar_url: 'https://api.antislave.com/storage/v1/object/public/profile-media/a.webp' };
const PROFILE = { id: '55072294-ea0c-40c5-ac48-af7a000d18e6', username: 'NightOwl', bio: 'Late shows', avatar_url: 'https://api.antislave.com/storage/a.webp',
  banner_url: 'https://api.antislave.com/storage/b.webp', verified: true, socials: { x: 'NightOwlLive', tiktok: 'nightowl', discord: '', youtube: 'nightowl', instagram: null },
  kick_slug: 'nightowl', twitch_login: 'NightOwl', created_at: '2026-10-16T04:19:00+00:00', creator_since: '2026-08-19T20:14:39+00:00', is_staff: false };
// its stored login, as its page keeps it (localStorage "sb-api-auth-token")
const STORED = (o = {}) => JSON.stringify({ access_token: 'acc', token_type: 'bearer', expires_in: 3600, refresh_token: 'ref', expires_at: Math.floor(Date.now() / 1000) + 3000,
  user: { id: 'u-1', user_metadata: { username: 'pip_owl' } }, ...o });
const jwt = payload => `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.abcdefghijklmnopqrstuvwxyz0123`;

/* ---------- reading its answers ---------- */
test('a live_now row: its live info; a stream it relays from Kick or Twitch says so', () => {
  const r = parseLiveRow(LIVE, 'as:nightowl');
  assert.deepEqual({ ...r, checked: 0 }, { live: true, title: 'Late show', viewers: null, category: 'IRL', startedAt: Date.parse('2026-12-31T15:01:19.367Z'), name: 'NightOwl', checked: 0 });
  assert.equal(parseLiveRow({ ...LIVE, viewers: 12, source: 'kick' }, 'as:nightowl').relay, 'kick');
  assert.equal(parseLiveRow({ ...LIVE, viewers: 12 }, 'as:nightowl').viewers, 12);
  const bare = parseLiveRow({}, 'as:nightowl');
  assert.deepEqual([bare.title, bare.category, bare.name, bare.startedAt], ['', '', 'nightowl', null]);
});

test('rows by their name (only the exact name: ilike reads _ as any letter)', () => {
  const m = byUsername([{ username: 'Pip_Owl' }, { username: 'PipXOwl' }, null, { username: 7 }]);
  assert.deepEqual([...m.keys()], ['pip_owl', 'pipxowl']);
  assert.equal(byUsername(null).size, 0);
});

test('a profile: name, pictures, bio, followers (user_card), its socials and its Kick and Twitch', () => {
  const p = parseAntislaveProfile(PROFILE, { followers: 17 }, 'as:nightowl');
  assert.deepEqual([p.platform, p.url, p.name, p.avatar, p.banner, p.bio, p.followers, p.verified, p.created, p.badges],
    ['antislave', 'https://www.antislave.com/nightowl', 'NightOwl', PROFILE.avatar_url, PROFILE.banner_url, 'Late shows', 17, true, Date.parse('2026-08-19T20:14:39Z'), []]);
  assert.deepEqual(p.socials.map(s => s.url), ['https://x.com/NightOwlLive', 'https://youtube.com/@nightowl', 'https://tiktok.com/@nightowl', 'https://kick.com/nightowl', 'https://twitch.tv/NightOwl']);
  const bare = parseAntislaveProfile({ username: 'Pip', avatar_url: 'http://x', is_staff: true, socials: null }, null, 'as:pip');
  assert.deepEqual([bare.followers, bare.avatar, bare.banner, bare.bio, bare.socials, bare.badges, bare.created], [null, '', '', '', [], ['staff'], null]);
  assert.equal(parseAntislaveProfile(null, null, 'as:pip'), null);
  assert.equal(parseAntislaveProfile({ username: 7 }, null, 'as:pip'), null);
});

test('its stored login: your user, your name, its token and when it runs out; anything else isn\'t one', () => {
  const s = sessionFrom(STORED());
  assert.deepEqual([s.userId, s.name, s.token], ['u-1', 'pip_owl', 'acc']);
  assert.ok(s.expiresAt > Date.now());
  assert.equal(sessionFrom(STORED({ user: { id: 'u-1', user_metadata: { username: 'no way!' } } })).name, '');
  assert.equal(sessionFrom(STORED({ user: { id: 'u-1' } })).name, '');
  assert.equal(sessionFrom(STORED({ access_token: null, expires_at: null })).token, '');
  assert.equal(sessionFrom(STORED({ refresh_token: '' })), null, 'no way to renew it');
  assert.equal(sessionFrom(STORED({ user: {} })), null);
  assert.equal(sessionFrom(JSON.parse(STORED())).userId, 'u-1', '(already read)');
  for (const x of [null, '', '{bad', 'null', '"text"']) assert.equal(sessionFrom(x), null, String(x));
});

test('the channels you follow (my_following) as Import follows\' items', () => {
  assert.deepEqual(followsFrom([{ username: 'NightOwl', live_now: true }, { username: 'bad name' }, null, { username: 'pip_owl' }]),
    [{ ch: 'as:nightowl', name: 'NightOwl' }, { ch: 'as:pip_owl', name: 'pip_owl' }]);
  assert.deepEqual(followsFrom(null), []);
});

test('its public key in its script (the anon one), and its script on its home page', () => {
  const anon = jwt({ role: 'anon', iss: 'supabase' }), service = jwt({ role: 'service_role' });
  assert.equal(anonKeyIn(`x={apikey:\`${service}\`};y=\`${anon}\``), anon, 'only the anon key');
  assert.equal(anonKeyIn(`eyJhbGciOiJIUzI1NiJ9.eyJ${'!'.repeat(12)}.x`), '');
  assert.equal(anonKeyIn('eyJhbGciOiJIUzI1NiIsInR5.eyJub3QganNvbiBhdCBhbGw.abcdefghijklmnopqrstuvwxyz'), '', 'not JSON inside');
  assert.equal(anonKeyIn(null), '');
  assert.equal(JSON.parse(Buffer.from(ANON_KEY.split('.')[1], 'base64url').toString()).role, 'anon', 'the one kept here');
  assert.equal(mainScriptIn('<script type="module" crossorigin src="/assets/index-BC8tAI-D.js"></script>'), '/assets/index-BC8tAI-D.js');
  assert.equal(mainScriptIn('<html>none</html>'), '');
  assert.equal(mainScriptIn(null), '');
});

test('links on its pages, and requests in words', () => {
  assert.equal(fromLink('https://www.antislave.com/NightOwl'), 'as:nightowl');
  assert.equal(fromLink('/pip_owl'), 'as:pip_owl');
  assert.equal(fromLink('/popout/NightOwl/chat'), 'as:nightowl');
  for (const s of ['/', '/browse', '/nightowl/videos', '/a-b', 'https://kick.com/nightowl', 'http://[']) assert.equal(fromLink(s), null, s);
  const d = s => describeRequest(new URL(s));
  assert.equal(d('https://api.antislave.com/rest/v1/live_now?select=x'), 'who\'s live');
  assert.equal(d('https://api.antislave.com/rest/v1/rpc/user_card'), 'a profile\'s followers');
  assert.equal(d('https://api.antislave.com/rest/v1/profiles?id=eq.1'), 'profiles');
  assert.equal(d('https://api.antislave.com/rest/v1/my_following'), 'follows');
  assert.equal(d('https://api.antislave.com/auth/v1/user'), 'your login');
  assert.equal(d('https://www.antislave.com/assets/index-BC8tAI-D.js'), 'its script (its public key)');
  assert.equal(d('https://api.antislave.com/rest/v1/rpc/chat_history'), 'API rpc/chat_history');
  assert.equal(d('https://www.antislave.com/'), 'page');
  assert.equal(d('https://kick.com/'), null);
});

/* ---------- the adapter, with its API made up ---------- */
// api: { url part -> answer (or a function of (url, opts)) }; the first that matches
function antislaveWith(api, over = {}) {
  const get = (url, opts) => { const k = Object.keys(api).find(p => url.includes(p)); const a = k ? api[k] : answer({ status: 404 }); return typeof a === 'function' ? a(url, opts) : a; };
  const { ctx, rec } = stubCtx('antislave', { fetch: get, ...over });
  return { a: antislave.create(ctx), rec };
}

test('one channel: live (its row); offline (its profile, in its own capitals); missing; no answer', async () => {
  const { a, rec } = antislaveWith({ 'live_now?select=': url => answer({ json: /ilike\.nightowl$/.test(url) ? [LIVE] : [] }),
    'profiles?select=username&username=ilike.quiet': answer({ json: [{ username: 'Quiet_One' }, { username: 'QuietXOne' }] }),
    'profiles?select=username&username=ilike.gone': answer({ json: [] }) });
  const r = await a.liveOne('as:nightowl');
  assert.deepEqual([r.live, r.title, r.name], [true, 'Late show', 'NightOwl']);
  assert.match(rec.fetched[0].url, /^https:\/\/api\.antislave\.com\/rest\/v1\/live_now\?select=username,title,.*&username=ilike\.nightowl$/);
  assert.equal(rec.fetched[0].opts.headers.apikey, ANON_KEY);
  const q = await antislaveWith({ live_now: answer({ json: [] }), 'ilike.quiet_one': answer({ json: [{ username: 'Quiet_One' }, { username: 'QuietXOne' }] }) }).a.liveOne('as:quiet_one');
  assert.deepEqual([q.live, q.name, q.viewers], [false, 'Quiet_One', null]);
  assert.deepEqual(await antislaveWith({ live_now: answer({ json: [{ username: 'GoneXOne' }] }), profiles: answer({ json: [] }) }).a.liveOne('as:gone_one'), { missing: true });
  assert.equal(await antislaveWith({ live_now: answer({ json: [] }), profiles: answer({ status: 500 }) }).a.liveOne('as:quiet'), null, 'no answer isn\'t missing');
  assert.equal(await antislaveWith({}, { fetch: () => { throw new Error('offline'); } }).a.liveOne('as:quiet'), null);
  assert.deepEqual(await a.liveOne('as:a-b'), { missing: true }, 'not a name it has');
});

test('a refused key: its key read again from its script (once an hour), and asked again with it', async () => {
  const NEW = jwt({ role: 'anon', n: 2 });
  let asked = 0;
  const { a, rec } = antislaveWith({ live_now: (url, o) => { asked++; return o.headers.apikey === NEW ? answer({ json: [LIVE] }) : answer({ status: 401 }); } },
    { pageFetch: url => (url.endsWith('/') ? answer({ text: '<script src="/assets/index-AbC123.js"></script>' }) : answer({ text: `k=\`${NEW}\`` })) });
  assert.equal((await a.liveOne('as:nightowl')).live, true);
  assert.deepEqual(rec.fetched.filter(f => f.page).map(f => f.url), ['https://www.antislave.com/', 'https://www.antislave.com/assets/index-AbC123.js']);
  assert.equal(asked, 2);
  // the same key again: no use asking twice; and not again within the hour
  const same = antislaveWith({ live_now: answer({ status: 401 }) }, { pageFetch: url => (url.endsWith('/') ? answer({ text: '/assets/index-x.js' }) : answer({ text: ANON_KEY })) });
  assert.equal(await same.a.liveOne('as:nightowl'), null);
  assert.equal(await same.a.liveOne('as:nightowl'), null);
  assert.equal(same.rec.fetched.filter(f => f.page).length, 2, 'once an hour');
  const noScript = antislaveWith({ live_now: answer({ status: 401 }) }, { pageFetch: () => answer({ text: 'no script' }) });
  assert.equal(await noScript.a.liveOne('as:nightowl'), null);
  const noKey = antislaveWith({ live_now: answer({ status: 401 }) }, { pageFetch: url => (url.endsWith('/') ? answer({ text: '/assets/index-x.js' }) : answer({ status: 404 })) });
  assert.equal(await noKey.a.liveOne('as:nightowl'), null);
  const down = antislaveWith({ live_now: answer({ status: 401 }) }, { pageFetch: () => { throw new Error('offline'); } });
  assert.equal(await down.a.liveOne('as:nightowl'), null);
  const stand = antislaveWith({ live_now: answer({ json: [] }), profiles: answer({ json: [] }) }, { env: { SMV_ANTISLAVE_API: 'http://127.0.0.1:9' } });
  await stand.a.liveOne('as:nightowl');
  assert.match(stand.rec.fetched[0].url, /^http:\/\/127\.0\.0\.1:9\/rest\/v1\/live_now/, 'the tests\' stand-in');
});

test('many channels at once: live, offline and missing from one question to each table; unreadable ones one at a time', async () => {
  const { a, rec } = antislaveWith({ live_now: answer({ json: [LIVE] }), profiles: answer({ json: [{ username: 'NightOwl' }, { username: 'Quiet' }] }) });
  const r = await a.liveBatch(['as:nightowl', 'as:quiet', 'as:gone', 'as:a-b']);
  assert.deepEqual(r.results.map(([ch, x]) => [ch, x.live, x.missing, x.name]), [['as:nightowl', true, undefined, 'NightOwl'], ['as:quiet', false, undefined, 'Quiet'], ['as:gone', undefined, true, undefined]]);
  assert.deepEqual(r.rest, ['as:a-b']);
  assert.match(rec.fetched[0].url, /&or=\(username\.ilike\.nightowl%2Cusername\.ilike\.quiet%2Cusername\.ilike\.gone\)$/);
  assert.equal(rec.fetched.length, 2);
  const many = antislaveWith({ live_now: answer({ json: [] }), profiles: answer({ json: [] }) });
  await many.a.liveBatch(Array.from({ length: 85 }, (_, i) => 'as:c' + i));
  assert.equal(many.rec.fetched.length, 6, '40 a question');
  assert.deepEqual((await antislaveWith({ live_now: answer({ status: 500 }) }).a.liveBatch(['as:nightowl'])).rest, ['as:nightowl']);
  assert.deepEqual((await antislaveWith({ live_now: answer({ json: [] }), profiles: answer({ status: 500 }) }).a.liveBatch(['as:nightowl'])).rest, ['as:nightowl']);
  assert.deepEqual((await antislaveWith({}, { fetch: () => { throw new Error('offline'); } }).a.liveBatch(['as:nightowl'])).rest, ['as:nightowl']);
});

test('a profile: its row, with its followers from user_card; missing; no answer', async () => {
  const { a, rec } = antislaveWith({ 'profiles?select=id': answer({ json: [PROFILE] }), user_card: answer({ json: [{ followers: 17 }] }) });
  const p = await a.profile('as:nightowl');
  assert.deepEqual([p.name, p.followers], ['NightOwl', 17]);
  const card = rec.fetched.find(f => f.url.includes('user_card'));
  assert.deepEqual([card.opts.method, JSON.parse(card.opts.body)], ['POST', { p_username: 'nightowl' }]);
  assert.equal((await antislaveWith({ 'profiles?select=id': answer({ json: [PROFILE] }), user_card: answer({ status: 500 }) }).a.profile('as:nightowl')).followers, null);
  assert.equal((await antislaveWith({ 'profiles?select=id': answer({ json: [PROFILE] }), user_card: () => { throw new Error('offline'); } }).a.profile('as:nightowl')).followers, null);
  assert.deepEqual(await antislaveWith({ profiles: answer({ json: [] }) }).a.profile('as:nightowl'), { missing: true });
  assert.equal(await antislaveWith({ profiles: answer({ status: 503 }) }).a.profile('as:nightowl'), null);
  assert.equal(await antislaveWith({}, { fetch: () => { throw new Error('offline'); } }).a.profile('as:nightowl'), null);
  assert.deepEqual(await a.profile('as:a-b'), { missing: true });
});

/* ---------- your login, in its page's storage (a made-up hidden window) ---------- */
// storage: what its page's localStorage holds at each read (a list: one a read, the last kept), or an Error; load: whether its pages load
function fakeWindow({ storage = [null], load = () => true } = {}) {
  const made = [];
  class Win {
    constructor(opts) { this.opts = opts; this.urls = []; this.gone = false; this.reads = 0; made.push(this); const w = this;
      this.webContents = { setAudioMuted: m => { w.muted = m; }, executeJavaScript: async () => {
        const v = storage[Math.min(w.reads++, storage.length - 1)];
        if (v instanceof Error) throw v;
        return v;
      } }; }
    loadURL(u) { this.urls.push(u); return load(u) ? Promise.resolve() : Promise.reject(new Error('no')); }
    isDestroyed() { return this.gone; }
    destroy() { this.gone = true; }
  }
  return { Win, made };
}
const signedInWith = (storage, api = {}, over = {}) => {
  const f = fakeWindow({ storage, ...(over.win || {}) });
  return { ...antislaveWith(api, { BrowserWindow: f.Win, ...over }), made: f.made };
};

test('signed in: its login in its page\'s storage, read from its robots.txt in its own storage; your name from your profile', async () => {
  const { a, rec, made } = signedInWith([STORED()], { 'profiles?select=username&id=eq.u-1': answer({ json: [{ username: 'Pip_Owl' }] }) });
  assert.equal(await a.signedIn(), true);
  assert.equal(made[0].urls[0], 'https://www.antislave.com/robots.txt');
  assert.deepEqual([made[0].opts.show, made[0].opts.webPreferences.partition, made[0].muted, made[0].gone], [false, 'persist:antislave', true, true]);
  assert.equal(await a.account(), 'Pip_Owl');
  assert.equal(made.length, 1, 'kept for a moment: one window for both');
  assert.equal(rec.fetched[0].url, 'https://api.antislave.com/rest/v1/profiles?select=username&id=eq.u-1');
  assert.equal(a.named, true);
  assert.equal(a.loginUrl, 'https://www.antislave.com/');
  a.loggedOut();
  await a.signedIn();
  assert.equal(made.length, 2, 'logged out: read again');
  const noName = signedInWith([STORED()], { profiles: answer({ json: [] }) });
  assert.equal(await noName.a.account(), 'pip_owl', 'its login\'s own name');
  assert.equal(await signedInWith([STORED({ user: { id: 'u-1' } })], { profiles: answer({ status: 500 }) }).a.account(), true, 'signed in, no name');
  assert.equal(await signedInWith([STORED()], {}, { fetch: () => { throw new Error('offline'); } }).a.account(), 'pip_owl');
});

test('signed out, and can\'t tell (no page, no answer, no window)', async () => {
  const out = signedInWith([null]);
  assert.equal(await out.a.signedIn(), false);
  assert.equal(await out.a.account(), false);
  assert.equal(await signedInWith([new Error('crashed')]).a.signedIn(), false, 'no answer: not signed in');
  assert.equal(await signedInWith([STORED()], {}, { win: { load: () => false } }).a.signedIn(), false, 'its page didn\'t load');
  assert.equal(await antislaveWith({}).a.signedIn(), false, 'no window to read it in');
  const thrown = antislaveWith({}, { BrowserWindow: class { constructor() { throw new Error('no'); } } });
  assert.equal(await thrown.a.signedIn(), false, 'no window to be had');
});

test('its login window: read from the page in it (and then read afresh); its home page\'s "Log In" pressed once it\'s there', async () => {
  const { a, made } = signedInWith([null, null]);
  assert.equal(await a.signedIn(), false, 'opened signed out (kept for a moment)');
  const page = v => ({ executeJavaScript: async js => { assert.match(js, /localStorage\.getItem\("sb-api-auth-token"\)/); if (v instanceof Error) throw v; return v; } });
  assert.equal(await a.signedInIn(page(null)), false);
  assert.equal(await a.signedInIn(page(new Error('gone'))), false, 'no answer: not yet');
  assert.equal(await a.signedInIn(page('not json')), false);
  assert.equal(made.length, 1, 'no window of its own for that');
  assert.equal(await a.signedInIn(page(STORED())), true);
  await a.signedIn();
  assert.equal(made.length, 2, 'signed in there: what was kept is read again');
  // loginStart, run in a page with (and without) its button
  const run = (btn, steps) => { const clicks = []; let tickFn = null; const doc = { querySelector: () => (btn ? { click: () => clicks.push(1) } : null) };
    new Function('document', 'setInterval', 'clearInterval', a.loginStart)(doc, fn => { tickFn = fn; return 1; }, () => { tickFn = null; });
    for (let i = 0; i < steps && tickFn; i++) tickFn();
    return { clicks: clicks.length, stopped: !tickFn }; };
  assert.deepEqual(run(true, 5), { clicks: 1, stopped: true }, 'pressed once');
  assert.deepEqual(run(false, 100), { clicks: 0, stopped: true }, 'never there: it gives up');
});

test('an access token that has run out: its own page renews it as it loads; its login gone there: signed out', async () => {
  const old = STORED({ expires_at: Math.floor(Date.now() / 1000) - 10 });
  const renewed = signedInWith([old, old, STORED({ access_token: 'new' })], { 'auth/v1/user': answer({ json: { id: 'u-1' } }) });
  assert.equal(await renewed.a.loginWorks(), true);
  assert.deepEqual(renewed.made[0].urls, ['https://www.antislave.com/robots.txt', 'https://www.antislave.com/privacy?nointro']);
  assert.equal(renewed.rec.fetched[0].opts.headers.Authorization, 'Bearer new');
  const gone = signedInWith([old, null]);
  assert.equal(await gone.a.signedIn(), false);
  const slow = signedInWith([old]);
  assert.equal(await slow.a.signedIn(), true, 'not renewed in time: still its login');
  assert.equal(await slow.a.loginWorks(), null, '... which can\'t be asked');
  const noPage = signedInWith([old], {}, { win: { load: u => !/privacy/.test(u) } });
  assert.equal(await noPage.a.signedIn(), true);
});

test('whether the login still works: its auth\'s answer with its token', async () => {
  assert.equal(await signedInWith([STORED()], { 'auth/v1/user': answer({ status: 401 }) }).a.loginWorks(), false);
  assert.equal(await signedInWith([STORED()], { 'auth/v1/user': answer({ status: 403 }) }).a.loginWorks(), false);
  assert.equal(await signedInWith([STORED()], { 'auth/v1/user': answer({ status: 503 }) }).a.loginWorks(), null);
  assert.equal(await signedInWith([STORED()], {}, { fetch: () => { throw new Error('offline'); } }).a.loginWorks(), null);
  assert.equal(await signedInWith([null]).a.loginWorks(), null, 'signed out: not asked');
  assert.equal(await signedInWith([STORED({ access_token: '' })]).a.loginWorks(), null);
});

test('follows: its my_following with your login, 100 at a time; signed out; read again in the background at most once a day', async () => {
  const page = (from, n) => Array.from({ length: n }, (_, i) => ({ username: `owl_${String(from + i).padStart(3, '0')}` }));
  const { a, rec } = signedInWith([STORED()], { my_following: url => answer({ json: /username=gt\./.test(url) ? page(100, 3) : page(0, 100) }) });
  const r = await a.follows.import();
  assert.equal(r.items.length, 103);
  assert.deepEqual(r.items[0], { ch: 'as:owl_000', name: 'owl_000' });
  const asks = rec.fetched.filter(f => f.url.includes('my_following'));
  assert.equal(asks[0].opts.headers.Authorization, 'Bearer acc');
  assert.match(asks[1].url, /&username=gt\.owl_099$/);
  assert.deepEqual(rec.progress.slice(-1), ['Found 103 so far…']);
  assert.deepEqual(await signedInWith([null]).a.follows.import(), { error: 'login' });
  assert.deepEqual(await antislaveWith({}).a.follows.import(), { error: 'failed' }, 'can\'t tell');
  assert.deepEqual(await signedInWith([STORED()], { my_following: answer({ status: 401 }) }).a.follows.import(), { error: 'login' });
  assert.deepEqual(await signedInWith([STORED()], { my_following: answer({ status: 500 }) }).a.follows.import(), { items: [] });
  assert.deepEqual(await signedInWith([STORED()], {}, { fetch: () => { throw new Error('offline'); } }).a.follows.import(), { error: 'failed' });
  let n = 0;
  const half = signedInWith([STORED()], { my_following: () => { if (n++) throw new Error('offline'); return answer({ json: page(0, 100) }); } });
  assert.equal((await half.a.follows.import()).items.length, 100, 'what it read before the connection went');
  // the background read
  const bg = signedInWith([STORED()], { my_following: answer({ json: page(0, 2) }) });
  await bg.a.follows.tick(Date.now());
  assert.equal(bg.rec.kept.length, 1);
  await bg.a.follows.tick(Date.now());
  assert.equal(bg.rec.kept.length, 1, 'not again so soon');
  bg.a.follows.retry();
  bg.rec.saved = { at: Date.now(), items: [] };
  await bg.a.follows.tick(Date.now());
  assert.equal(bg.rec.kept.length, 1, 'read today');
  const out = signedInWith([null]);
  await out.a.follows.tick(Date.now());
  assert.equal(out.rec.kept.length, 0, 'signed out: not read');
  const busy = signedInWith([STORED()], {}, { busy: true });
  await busy.a.follows.tick(Date.now());
  assert.equal(busy.made.length, 0, 'another import is running: not even asked');
  const none = signedInWith([STORED()], { my_following: answer({ json: [] }) });
  await none.a.follows.tick(Date.now());
  assert.equal(none.rec.kept.length, 0, 'an empty list isn\'t kept');
});

test('names, links and emote pictures', () => {
  const { a } = antislaveWith({});
  assert.equal(a.byName('@NightOwl'), 'as:nightowl');
  assert.equal(a.fromLink('https://www.antislave.com/pip_owl'), 'as:pip_owl');
  assert.deepEqual(['files.kick.com', 'cdn.7tv.app', 'www.antislave.com', 'example.com'].map(a.emoteHost), [true, true, true, false]);
});
