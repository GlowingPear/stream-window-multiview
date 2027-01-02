// Beam's main-process side (src/main/sites/beam/site.js): its channel ids' addresses, links, reading its API's answers
// (a channel, many at once, their live streams, games, a profile), and the adapter with its API replaced by made-up
// answers. Runs offline. Made-up channels, in the shape its API answered (2027-01-01).
const test = require('node:test');
const assert = require('node:assert/strict');
const beam = require('../../../../../src/main/sites/beam/site');
const { slugOf, slugText, idOfSlug, fromLink, describeRequest, categoryOf, parseGames, parseBeamLive, ownViewers, parseBeamProfile, beamSocials, beamVods, quillText,
  avatarUrl, bannerUrl, multiByCh, whoFrom, modChannels, isLoginCookie } = beam;
const { stubCtx, answer } = require('../stub-ctx');

const UUID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', OLD = '9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f', PIC = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const STREAM = { id: '926862922473340928', title: 'Late show', category: null, gameId: 348187, startedAt: 1798818132677, endedAt: null, viewers: 61, ageRating: 6, sourceLang: 'en' };
const CHANNEL = { id: '519595403742547968', name: 'NightOwl', slug: 'nightowl', avatar: PIC, banner: PIC, badges: [],
  description: { ops: [{ insert: 'Hi, I\'m ' }, { insert: 'Night Owl', attributes: { bold: true } }, { insert: {} }, { insert: '.\n' }] },
  social: [{ type: 'twitch', username: 'nightowl' }, { type: 'youtube', pathname: '/@NightOwl' }, { type: 'discord', pathname: '/abc123' }, { type: 'web', address: 'https://www.owl.example/shop' },
    { type: 'gtribe_profile', username: 'gt_1' }, { type: 'web', address: 'not a link' }, null], liveStream: STREAM };
const VOD = { id: '926537719193075712', type: 'recording', channelId: CHANNEL.id, data: { id: '926537719193075712', title: 'Earlier', category: 'music', gameId: null, startedAt: 1000, endedAt: 5000, viewers: null } };

/* ---------- reading Beam's answers ---------- */
test('a channel id\'s part of its addresses and its API\'s slugs; a slug back to a channel id', () => {
  assert.deepEqual(['bm:nightowl', 'bm:' + UUID, 'bm:g:' + OLD].map(slugOf), ['nightowl', UUID, 'beamstreamgg%2F' + OLD]);
  assert.deepEqual(['bm:nightowl', 'bm:g:' + OLD].map(slugText), ['nightowl', 'beamstreamgg/' + OLD]);
  assert.deepEqual(['NightOwl', UUID.toUpperCase(), 'beamstreamgg/' + OLD, 'beamstreamgg/nope', 'night.owl', '', null].map(idOfSlug),
    ['bm:nightowl', 'bm:' + UUID, 'bm:g:' + OLD, null, null, null, null]);
});

test('links on its pages: every form of a channel, and its chat, player, profile and videos pages; its own pages aren\'t channels', () => {
  assert.equal(fromLink('https://beamstream.gg/NightOwl'), 'bm:nightowl');
  assert.equal(fromLink('/nightowl/chat'), 'bm:nightowl', 'a link on its own pages');
  assert.equal(fromLink('https://www.beamstream.gg/@nightowl/videos'), 'bm:nightowl');
  assert.equal(fromLink(`https://beamstream.gg/${UUID}/embed`), 'bm:' + UUID);
  assert.equal(fromLink(`https://beamstream.gg/beamstreamgg%2F${OLD}/profile`), 'bm:g:' + OLD);
  assert.equal(fromLink(`https://beamstream.gg/beamstreamgg/${OLD}`), 'bm:g:' + OLD);
  for (const s of ['https://beamstream.gg/', 'https://beamstream.gg/store/items', 'https://beamstream.gg/login', 'https://beamstream.gg/nightowl/settings', 'https://beamstream.gg/beamstreamgg/x',
    'https://beamstream.gg/beamstreamgg%2F%E0%A4%A', 'https://kick.com/nightowl', 'http://[bad']) assert.equal(fromLink(s), null, s);
});

test('requests to it in words (Settings › Developer)', () => {
  const d = s => describeRequest(new URL(s));
  assert.equal(d('https://kick.com/api/v2/channels/x'), null);
  assert.equal(d('https://games.beamstream.gg/digest?id=1'), 'games\' names');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channels/multi-live-streams'), 'many channels\' live streams');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channels/multi-followers'), 'follower counts');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channels/multi'), 'many channels at once');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channel/5/videos'), 'past broadcasts');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channel/5/viewers-breakdown'), 'who\'s watching, by site');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channel/nightowl'), 'a channel (its live stream)');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/channel'), 'your own channel (your name)');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/auth/user'), 'whether you\'re signed in');
  assert.equal(d('https://beamstream.gg/api/main/api/v1/followed-channel-ids'), 'the channels you follow');
  assert.equal(d('https://beamstream.gg/api/chat/api/v1/moderators/me'), 'the chats you moderate');
  assert.equal(d('https://beamstream.gg/api/chat/api/v1/rooms/5'), 'a chat\'s settings');
  assert.equal(d('https://beamstream.gg/nightowl/embed'), 'page');
});

test('a channel\'s answer: live (its game\'s name, or its category), offline, not one', () => {
  const live = parseBeamLive(CHANNEL, 'bm:nightowl', { 348187: 'Owl Simulator' });
  assert.deepEqual({ ...live, checked: 0 }, { live: true, title: 'Late show', viewers: 61, category: 'Owl Simulator', startedAt: 1798818132677, name: 'NightOwl', checked: 0 });
  const off = parseBeamLive({ ...CHANNEL, liveStream: null }, 'bm:nightowl');
  assert.deepEqual([off.live, off.title, off.viewers, off.category, off.startedAt], [false, '', null, '', null]);
  assert.equal(parseBeamLive({ id: '1' }, 'bm:g:' + OLD).name, OLD, 'no name anywhere: its id\'s');
  assert.equal(parseBeamLive({}, 'bm:nightowl'), null);
  assert.equal(parseBeamLive(null, 'bm:nightowl'), null);
  assert.deepEqual([categoryOf({ category: 'just_chatting' }), categoryOf({ gameId: 5 }, {}), categoryOf({ gameId: 5, category: 'music' }, {}), categoryOf({})], ['Just chatting', '', 'Music', '']);
  assert.deepEqual(parseGames({ 1: { id: 1, name: 'Thief II' }, 2: { id: 2 }, x: null }), { 1: 'Thief II' });
  assert.deepEqual(parseGames(null), {});
});

test('who\'s watching, by site: Beam\'s own (internal and beam), not those on the other sites it streams to', () => {
  assert.equal(ownViewers({ internal: 1, velora: 1, kick: 145, twitch: 6 }), 1);
  assert.equal(ownViewers({ sources: { internal: 3, beam: 2, kick: 9 } }), 5, 'under sources');
  assert.equal(ownViewers({ kick: 40 }), 0, 'nobody on Beam itself');
  assert.equal(ownViewers({}), 0);
  assert.equal(ownViewers({ internal: 'x' }), 0);
  for (const d of [null, undefined, 'x', 5, []]) assert.equal(ownViewers(d), null, String(d));
});

test('a profile: name, pictures, words, links, followers, live stream, its chat\'s modes and past broadcasts', () => {
  const p = parseBeamProfile(CHANNEL, 'bm:nightowl', { followers: 209, games: { 348187: 'Owl Simulator' }, vods: [VOD, { data: { startedAt: 1 } }, null],
    room: { restrictions: { followerOnly: true, followerMinDuration: 10, subscriberOnly: false, slowModeSeconds: 0, emoteOnlyUnichat: true } } });
  assert.deepEqual([p.platform, p.url, p.name, p.avatar, p.banner, p.bio, p.followers, p.verified], ['beam', 'https://beamstream.gg/nightowl', 'NightOwl',
    `https://content.beamstream.gg/avatars/${PIC}-large.jpeg`, `https://content.beamstream.gg/covers/${PIC}-desktop.jpeg`, 'Hi, I\'m Night Owl.', 209, false]);
  assert.deepEqual(p.socials, [{ site: 'Twitch', label: 'nightowl', url: 'https://twitch.tv/nightowl' }, { site: 'YouTube', label: '@NightOwl', url: 'https://youtube.com/@NightOwl' },
    { site: 'Discord', label: 'abc123', url: 'https://discord.gg/abc123' }, { site: 'owl.example', label: 'owl.example', url: 'https://www.owl.example/shop' }]);
  assert.deepEqual(p.live, { title: 'Late show', category: 'Owl Simulator', viewers: 61, startedAt: 1798818132677, thumb: '', mature: false, language: 'en' });
  assert.deepEqual(p.chat, { followersOnly: true, followMinutes: 10, subsOnly: false, emoteOnly: true, slowSeconds: null });
  assert.deepEqual(p.vods, [{ id: '926537719193075712', start: 1000, end: 5000, title: 'Earlier', category: 'Music', views: null }]);
  const bare = parseBeamProfile({ id: '2', slug: UUID, avatar: null, banner: 'x', description: 'plain', badges: [{ type: 'verified' }], liveStream: { ...STREAM, ageRating: 18 } }, 'bm:' + UUID);
  assert.deepEqual([bare.name, bare.avatar, bare.banner, bare.bio, bare.followers, bare.verified, bare.chat, bare.live.mature, bare.socials, bare.vods], [UUID, '', '', 'plain', null, true, null, true, [], []]);
  assert.equal(parseBeamProfile({ id: '2', room: null, liveStream: null }, 'bm:x', { room: { restrictions: { followerOnly: false } } }).chat.followMinutes, null);
  assert.equal(parseBeamProfile(null, 'bm:x'), null);
  assert.deepEqual([beamSocials(null), beamVods(null), quillText(null), quillText({ ops: 'x' }), avatarUrl('nope'), bannerUrl(null)], [[], [], '', '', '', '']);
});

test('many channels\' answer by their slugs, who you are, the chats you moderate, its login\'s cookie', () => {
  assert.deepEqual([...multiByCh([{ id: '1', slug: 'NightOwl' }, { id: '2', slug: 'beamstreamgg/' + OLD }, { slug: 'x' }, { id: '4', slug: 'bad slug' }, null])],
    [['bm:nightowl', { id: '1', slug: 'NightOwl' }], ['bm:g:' + OLD, { id: '2', slug: 'beamstreamgg/' + OLD }]]);
  assert.equal(multiByCh(null).size, 0);
  assert.deepEqual(whoFrom({ userId: 1, channelId: 2, token: 'x' }), { userId: '1', channelId: '2' });
  assert.deepEqual(whoFrom({ userId: 1 }), { userId: '1', channelId: '' });
  assert.equal(whoFrom({}), null);
  assert.deepEqual(modChannels({ channels: [{ channelId: '5' }, {}, null] }), ['5']);
  assert.deepEqual(modChannels(null), []);
  assert.equal(isLoginCookie({ name: 'session', domain: '.beamstream.gg', value: 'x', httpOnly: true }), true);
  assert.equal(isLoginCookie({ name: 'session', domain: 'beamstream.gg', value: 'x', httpOnly: false }), false, 'its pages\' scripts can read it: not the login');
  assert.equal(isLoginCookie({ name: '__cf_bm', domain: '.beamstream.gg', value: 'x', httpOnly: true }), false, 'Cloudflare\'s');
  assert.equal(isLoginCookie({ name: 'session', domain: 'kick.com', value: 'x', httpOnly: true }), false);
  assert.equal(isLoginCookie({ name: 'session', domain: 'beamstream.gg', value: '', httpOnly: true }), false);
  assert.equal(isLoginCookie(null), false);
});

/* ---------- the adapter, with Beam's API made up ---------- */
const LOGIN = { name: 'sid', domain: '.beamstream.gg', value: 'x', httpOnly: true };
// answers by the request's address (the first key it contains; a POST's body as the key's JSON after ' '); none: 404
function route(answers) {
  return (url, opts = {}) => {
    const key = Object.keys(answers).find(k => { const [u, body] = k.split(' '); return (url.endsWith(u) || url.includes(u + '?')) && (!body || (opts.body === body)); });
    if (!key) return answer({ status: 404, json: { error: {} } });
    const a = answers[key];
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a(url, opts) : a;
  };
}
function beamWith(answers, over = {}) {
  const { ctx, rec } = stubCtx('beam', { pageFetch: route(answers), loginFetch: route(answers), ...over });
  return { a: beam.create(ctx), rec };
}

test('one channel: live (its game\'s name asked once), offline, missing, unreadable', async () => {
  const { a, rec } = beamWith({ '/channel/nightowl': answer({ json: CHANNEL }), '/digest?id=348187': answer({ json: { 348187: { id: 348187, name: 'Owl Simulator' } } }),
    [`/channel/${CHANNEL.id}/viewers-breakdown`]: answer({ json: { internal: 4, kick: 50, twitch: 7 } }),
    [`/channel/beamstreamgg%2F${OLD}`]: answer({ json: { ...CHANNEL, name: 'Older', liveStream: null } }), '/channel/broken': answer({ status: 500 }) });
  const r = await a.liveOne('bm:nightowl');
  assert.deepEqual([r.live, r.category, r.name, r.viewers], [true, 'Owl Simulator', 'NightOwl', 4], 'Beam\'s own viewers, not its stream\'s 61 on every site');
  assert.equal(rec.fetched[0].url, 'https://beamstream.gg/api/main/api/v1/channel/nightowl');
  await a.liveOne('bm:nightowl');
  assert.equal(rec.fetched.filter(f => f.url.includes('digest')).length, 1, 'a game\'s name is kept');
  assert.deepEqual([(await a.liveOne('bm:g:' + OLD)).live, (await a.liveOne('bm:g:' + OLD)).name], [false, 'Older']);
  assert.deepEqual(await a.liveOne('bm:gone'), { missing: true });
  assert.equal(await a.liveOne('bm:broken'), null);
  assert.equal(await beamWith({}, { pageFetch: () => { throw new Error('offline'); } }).a.liveOne('bm:nightowl'), null);
  const noGames = beamWith({ '/channel/nightowl': answer({ json: CHANNEL }), '/digest': new Error('offline') });
  assert.deepEqual([(await noGames.a.liveOne('bm:nightowl')).category, (await noGames.a.liveOne('bm:nightowl')).viewers], ['', null], 'its game\'s name and who\'s watching unread: none');
  assert.equal(noGames.rec.fetched.filter(f => f.url.includes('viewers-breakdown')).length, 2);
});

test('many channels at once: their channels by slug, then their live streams by number; one it didn\'t answer for is asked on its own', async () => {
  const many = Array.from({ length: 101 }, (_, i) => 'bm:owl' + i);
  const multi = (url, opts) => answer({ json: JSON.parse(opts.body).slugs.filter(s => s !== 'gone').map((s, i) => ({ id: String(1000 + i), name: s.toUpperCase(), slug: s })) });
  const streams = (url, opts) => answer({ json: Object.fromEntries(JSON.parse(opts.body).ids.map(id => [id, id === '1000' ? { ...STREAM, gameId: null, category: 'music' } : null])) });
  const { a, rec } = beamWith({ '/channels/multi': multi, '/channels/multi-live-streams': streams, '/channel/1000/viewers-breakdown': answer({ json: { internal: 2, kick: 59 } }) });
  const r = await a.liveBatch(['bm:nightowl', 'bm:g:' + OLD, 'bm:gone']);
  assert.deepEqual(r.results.map(([ch, x]) => [ch, x.live, x.category, x.name, x.viewers]), [['bm:nightowl', true, 'Music', 'NIGHTOWL', 2], ['bm:g:' + OLD, false, '', ('beamstreamgg/' + OLD).toUpperCase(), null]]);
  assert.deepEqual(rec.fetched.filter(f => f.url.includes('viewers-breakdown')).map(f => f.url), ['https://beamstream.gg/api/main/api/v1/channel/1000/viewers-breakdown'], 'only the live one\'s');
  assert.deepEqual(r.rest, ['bm:gone']);
  assert.deepEqual(JSON.parse(rec.fetched[0].opts.body), { slugs: ['nightowl', 'beamstreamgg/' + OLD, 'gone'] });
  assert.equal(rec.fetched[0].opts.method, 'POST');
  const allLive = (url, opts) => answer({ json: Object.fromEntries(JSON.parse(opts.body).ids.map(id => [id, { ...STREAM, gameId: null }])) });
  let at = 0, most = 0;
  const slow = () => { at++; most = Math.max(most, at); return new Promise(r => setTimeout(() => { at--; r(answer({ json: { internal: 1 } })); }, 1)); };
  const { a: busy } = beamWith({ '/channels/multi': multi, '/channels/multi-live-streams': allLive, '/viewers-breakdown': slow });
  const big = await busy.liveBatch(many);
  assert.deepEqual([big.results.length, big.rest.length, big.results.every(([, x]) => x.live && x.viewers === 1)], [101, 0, true], 'a hundred a question');
  assert.equal(most, 6, 'who\'s watching asked six at a time');
  const { a: partial } = beamWith({ '/channels/multi': multi, '/channels/multi-live-streams': answer({ json: {} }) });
  assert.deepEqual((await partial.liveBatch(['bm:nightowl'])).rest, ['bm:nightowl'], 'its live streams\' answer without it');
  const { a: down } = beamWith({ '/channels/multi': answer({ status: 500 }) });
  assert.deepEqual(await down.liveBatch(['bm:nightowl']), { results: [], rest: ['bm:nightowl'] });
  const { a: none } = beamWith({ '/channels/multi': answer({ json: [] }) });
  assert.deepEqual(await none.liveBatch(['bm:nightowl']), { results: [], rest: ['bm:nightowl'] }, 'none found: no second question');
});

test('the adapter: its login page, signed in by its login cookie, who you are (your own channel\'s name), the login checked', async () => {
  let user = answer({ json: { userId: '1', channelId: '2', token: 't' } });
  const { a, rec } = beamWith({ '/auth/user': () => user, '/api/main/api/v1/channel': answer({ json: { id: '2', slug: 'PipTheOwl' } }) }, { cookies: [LOGIN] });
  assert.equal(a.loginUrl, 'https://beamstream.gg/login');
  assert.equal(a.named, true);
  assert.equal(await a.signedIn(), true);
  assert.equal(rec.fetched.length, 0, 'no question to Beam for that');
  assert.equal(await a.account(), 'piptheowl');
  assert.equal(rec.fetched.every(f => f.login), true, 'with your login');
  assert.equal(await a.loginWorks(), true);
  user = answer({ status: 401, json: { error: { code: 'LOGIN_REQUIRED' } } });
  assert.equal(await a.loginWorks(), false, 'Beam has signed the app out');
  assert.equal(await a.account(), false);
  user = answer({ status: 503 });
  assert.equal(await a.loginWorks(), null, 'no answer: can\'t tell');
  assert.equal(await a.account(), 'piptheowl', 'its login unchecked: its own channel still says who');
  user = new Error('offline');
  assert.equal(await a.loginWorks(), null);
  const uuid = beamWith({ '/auth/user': answer({ json: { userId: '1' } }), '/api/main/api/v1/channel': answer({ json: { slug: UUID } }) }, { cookies: [LOGIN] });
  assert.equal(await uuid.a.account(), true, 'a channel without a name: signed in, no name');
  const named = beamWith({ '/auth/user': answer({ json: { userId: '1' } }), '/api/main/api/v1/channel': answer({ json: { slug: UUID, name: 'Pip_TheOwl' } }) }, { cookies: [LOGIN] });
  assert.equal(await named.a.account(), 'Pip_TheOwl', 'an address that\'s a long id: the name it shows');
  for (const name of [UUID, 'two words', '<b>x</b>', 'x'.repeat(41)]) {
    const odd = beamWith({ '/auth/user': answer({ json: { userId: '1' } }), '/api/main/api/v1/channel': answer({ json: { slug: UUID, name } }) }, { cookies: [LOGIN] });
    assert.equal(await odd.a.account(), true, `not a name: ${name}`);
  }
  const broken = beamWith({ '/auth/user': answer({ json: { userId: '1' } }), '/api/main/api/v1/channel': new Error('offline') }, { cookies: [LOGIN] });
  assert.equal(await broken.a.account(), true);
  assert.equal(await beamWith({}, { cookies: [{ ...LOGIN, httpOnly: false }] }).a.account(), false, 'signed out');
  const { ctx } = stubCtx('beam');
  ctx.session = () => ({ cookies: { get: async () => { throw new Error('no storage'); } } });
  assert.equal(await beam.create(ctx).signedIn(), false);
});

test('whether you can moderate a channel: yours, one Beam says you moderate; signed out or unread: can\'t tell', async () => {
  const answers = { '/auth/user': answer({ json: { userId: '1', channelId: '519595403742547968' } }), '/channel/nightowl': answer({ json: CHANNEL }),
    '/channel/pip': answer({ json: { ...CHANNEL, id: '77' } }), '/channel/wren': answer({ json: { ...CHANNEL, id: '88' } }), '/moderators/me': answer({ json: { channels: [{ channelId: '77' }] } }) };
  const { a } = beamWith(answers, { cookies: [LOGIN] });
  assert.deepEqual([await a.modCheck('bm:nightowl'), await a.modCheck('bm:pip'), await a.modCheck('bm:wren'), await a.modCheck('bm:gone')], [true, true, false, null]);
  assert.equal(await beamWith(answers).a.modCheck('bm:pip'), null, 'signed out');
  assert.equal(await beamWith({ ...answers, '/auth/user': answer({ status: 401 }) }, { cookies: [LOGIN] }).a.modCheck('bm:pip'), null);
  assert.equal(await beamWith({ ...answers, '/moderators/me': answer({ status: 500 }) }, { cookies: [LOGIN] }).a.modCheck('bm:pip'), null);
  assert.equal(await beamWith({ ...answers, '/moderators/me': new Error('offline') }, { cookies: [LOGIN] }).a.modCheck('bm:pip'), null);
});

test('Import follows: the channels you follow by number (your login), then their names; signed out; unreadable', async () => {
  const ids = Array.from({ length: 150 }, (_, i) => String(i + 1));
  const multi = (url, opts) => answer({ json: JSON.parse(opts.body).ids.map(id => ({ id, name: 'Owl ' + id, slug: 'owl' + id })) });
  const { a, rec } = beamWith({ '/followed-channel-ids': answer({ json: ids }), '/channels/multi': multi }, { cookies: [LOGIN] });
  const r = await a.follows.import();
  assert.equal(r.items.length, 150);
  assert.deepEqual(r.items[0], { ch: 'bm:owl1', name: 'Owl 1' });
  assert.deepEqual(rec.progress, ['Found 100 so far…', 'Found 150 so far…']);
  assert.deepEqual(await beamWith({}).a.follows.import(), { error: 'login' }, 'signed out');
  assert.deepEqual(await beamWith({ '/followed-channel-ids': answer({ status: 401 }) }, { cookies: [LOGIN] }).a.follows.import(), { error: 'login' });
  assert.equal(await beamWith({ '/followed-channel-ids': answer({ status: 500 }) }, { cookies: [LOGIN] }).a.follows.import(), null);
  assert.equal(await beamWith({ '/followed-channel-ids': new Error('offline') }, { cookies: [LOGIN] }).a.follows.import(), null);
  assert.deepEqual(await beamWith({ '/followed-channel-ids': answer({ json: [] }) }, { cookies: [LOGIN] }).a.follows.import(), { items: [] }, 'follows nobody');
  let n = 0;
  const half = beamWith({ '/followed-channel-ids': answer({ json: ids }), '/channels/multi': (u, o) => (n++ ? answer({ status: 500 }) : multi(u, o)) }, { cookies: [LOGIN] });
  assert.equal((await half.a.follows.import()).items.length, 100, 'what it read before Beam stopped answering');
  assert.equal(await beamWith({ '/followed-channel-ids': answer({ json: ids }), '/channels/multi': new Error('offline') }, { cookies: [LOGIN] }).a.follows.import(), null);
});

test('follows in the background: read again at most once a day while signed in, and who\'s live among them', async () => {
  const multi = (url, opts) => { const b = JSON.parse(opts.body); return answer({ json: (b.ids || b.slugs).map(x => ({ id: /^\d+$/.test(x) ? x : '1', name: 'Owl', slug: /^\d+$/.test(x) ? 'owl' + x : x })) }); };
  const streams = answer({ json: { 1: { ...STREAM, gameId: null } } });
  const answers = { '/followed-channel-ids': answer({ json: ['1'] }), '/channels/multi-live-streams': streams, '/channels/multi': multi };
  const { a, rec } = beamWith(answers, { cookies: [LOGIN] });
  await a.follows.tick(Date.now());
  assert.equal(rec.kept.length, 1);
  assert.deepEqual(rec.kept[0], [{ ch: 'bm:owl1', name: 'Owl' }]);
  assert.equal(rec.ran, 1);
  await a.follows.tick(Date.now());
  assert.equal(rec.ran, 1, 'not kept yet (the stand-in doesn\'t keep it): tried again only after 6 hours');
  const saved = { at: Date.now(), items: [{ ch: 'bm:owl1', name: 'Owl' }] };
  const kept = beamWith(answers, { cookies: [LOGIN], saved });
  await kept.a.follows.tick(Date.now());
  assert.equal(kept.rec.kept.length, 0, 'read today already');
  assert.deepEqual([...kept.a.follows.live().keys()], ['bm:owl1'], 'who\'s live among them');
  assert.equal(kept.rec.changed, 1);
  await kept.a.follows.tick(Date.now() + 1000);
  assert.equal(kept.rec.fetched.filter(f => f.url.includes('multi-live-streams')).length, 1, 'asked again only every 2 minutes');
  kept.a.follows.clearLive();
  assert.equal(kept.a.follows.live().size, 0);
  const out = beamWith(answers, { saved });
  await out.a.follows.tick(Date.now());
  assert.equal(out.rec.fetched.length, 0, 'signed out: nothing asked');
  // signed out after it had some live: they go
  const { ctx, rec: r2 } = stubCtx('beam', { pageFetch: route(answers), loginFetch: route(answers), cookies: [LOGIN], saved });
  const b = beam.create(ctx);
  await b.follows.tick(Date.now());
  r2.cookies.length = 0;
  await b.follows.tick(Date.now() + 200e3);
  assert.equal(b.follows.live().size, 0);
  assert.equal(r2.changed, 2);
  const busy = beamWith(answers, { cookies: [LOGIN], busy: true });
  await busy.a.follows.tick(Date.now());
  assert.equal(busy.rec.ran, undefined, 'another read running');
  busy.a.follows.retry();
  const down = beamWith({ ...answers, '/channels/multi-live-streams': answer({ status: 500 }), '/followed-channel-ids': answer({ status: 500 }) }, { cookies: [LOGIN], saved });
  await down.a.follows.tick(Date.now());
  assert.equal(down.a.follows.live().size, 0);
});

test('a profile: its channel, followers, chat and past broadcasts; missing; unreadable; the tests\' stand-in API', async () => {
  const id = CHANNEL.id;
  const { a } = beamWith({ '/channel/nightowl': answer({ json: CHANNEL }), '/channels/multi-followers': answer({ json: { [id]: 209 } }),
    [`/rooms/${id}`]: answer({ json: { restrictions: { slowModeSeconds: 30 } } }), [`/channel/${id}/videos`]: answer({ json: [VOD] }),
    '/digest': answer({ json: { 348187: { id: 348187, name: 'Owl Simulator' } } }), [`/channel/${id}/viewers-breakdown`]: answer({ json: { internal: 8, twitch: 3 } }) });
  const p = await a.profile('bm:nightowl');
  assert.deepEqual([p.followers, p.chat.slowSeconds, p.vods.length, p.live.category, p.live.viewers], [209, 30, 1, 'Owl Simulator', 8]);
  assert.equal('following' in p, false, 'signed out: whether you follow them not asked');
  const follows = ids => ({ '/channel/nightowl': answer({ json: CHANNEL }), '/followed-channel-ids': ids });
  const yes = await beamWith(follows(answer({ json: ['5', id] })), { cookies: [LOGIN] }).a.profile('bm:nightowl');
  assert.deepEqual([yes.following, yes.loggedIn], [{ since: null }, true], 'you follow them');
  const no = await beamWith(follows(answer({ json: ['5'] })), { cookies: [LOGIN] }).a.profile('bm:nightowl');
  assert.deepEqual([no.following, no.loggedIn], [false, true]);
  const out = await beamWith(follows(answer({ status: 401 })), { cookies: [LOGIN] }).a.profile('bm:nightowl');
  assert.deepEqual([out.following, out.loggedIn], [undefined, false], 'Beam has signed the app out');
  for (const a2 of [answer({ status: 500 }), new Error('offline')]) {
    const x = await beamWith(follows(a2), { cookies: [LOGIN] }).a.profile('bm:nightowl');
    assert.deepEqual([x.following, x.loggedIn], [undefined, undefined], 'unread: can\'t tell');
  }
  const thin = await beamWith({ '/channel/nightowl': answer({ json: { ...CHANNEL, liveStream: null } }), '/channels/multi-followers': new Error('offline') }).a.profile('bm:nightowl');
  assert.deepEqual([thin.followers, thin.chat, thin.vods, thin.live], [null, null, [], null], 'its other answers missing');
  assert.deepEqual(await a.profile('bm:gone'), { missing: true });
  assert.equal(await beamWith({ '/channel/broken': answer({ status: 500 }) }).a.profile('bm:broken'), null);
  assert.equal(await beamWith({}, { pageFetch: () => { throw new Error('offline'); } }).a.profile('bm:nightowl'), null);
  const stand = beamWith({ '127.0.0.1:9/api/main/api/v1/channel/nightowl': answer({ json: { ...CHANNEL, liveStream: null } }) }, { env: { SMV_BEAM_API: 'http://127.0.0.1:9' } });
  await stand.a.liveOne('bm:nightowl');
  assert.equal(stand.rec.fetched[0].url, 'http://127.0.0.1:9/api/main/api/v1/channel/nightowl');
  assert.equal(a.byName('@NightOwl'), 'bm:nightowl');
  assert.equal(a.fromLink('https://beamstream.gg/nightowl'), 'bm:nightowl');
  assert.deepEqual(['content.beamstream.gg', 'img-proxy.beamstream.gg', 'beamstream.gg'].map(a.emoteHost), [true, true, false]);
});
