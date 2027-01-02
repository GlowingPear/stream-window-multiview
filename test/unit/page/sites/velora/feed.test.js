// Velora's chat data as ALL's messages (src/page/sites/velora/feed.js; what a message is: src/page/chat/feed-parse.js).
// Made up, in the shape its tap hands them over (src/page/sites/velora/in-site/feed.js), from its connection's events
// and its chat's rows (read from its chat 2027-01-01).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');   // (import() of a Windows path needs a file:// URL)
const ROOT = path.join(__dirname, '../../../../..');
const load = async () => {
  globalThis.SmvSites = require(path.join(ROOT, 'src/shared/sites.js'));
  const { veloraFeed: feed } = await import(pathToFileURL(path.join(ROOT, 'src/page/sites/velora/feed.js')).href);
  const { feedParse } = await import(pathToFileURL(path.join(ROOT, 'src/page/chat/feed-parse.js')).href);
  return { ...feed, feedParse };
};
const T = '2027-01-01T20:00:00.000Z', AT = Date.UTC(2027, 0, 1, 20);
const msg = (m = {}, extra = {}) => ({ t: 'message', m: { id: 'm1', userId: 'u1', username: 'PipTheOwl', displayName: 'Pip', text: 'hi', timestamp: T, ...m }, emotes: {}, ...extra });
const WAVE = 'https://assets.velora.tv/emotes/wave/56.webp';
const ROLE = name => `https://www.velora.tv/velora-badges/${name}.png?v=20260922`;

test('a message: its sender, their colour, roles and badges, its emotes as pictures, and what it replies to', async () => {
  const { parse } = await load();
  const m = parse(msg({ text: 'hi wave, (wave) nope', accentColor: '#417eeb', role: 'moderator', replyTo: { messageId: 'm0', username: 'Wren', snippet: 'first' } }, { emotes: { wave: WAVE } }));
  assert.deepEqual(m, { site: 'velora', kind: 'message', id: 'm1', t: AT, sender: 'Pip', login: 'piptheowl', color: '#417eeb', userId: 'u1', badges: ['mod'],
    pics: [{ url: ROLE('ModeratorModBadge'), title: 'Moderator' }],
    parts: [{ text: 'hi ' }, { emote: WAVE, name: 'wave' }, { text: ', (' }, { emote: WAVE, name: 'wave' }, { text: ') nope' }],
    reply: { id: 'm0', sender: 'Wren', login: 'wren', body: 'first' } });
  const bare = parse(msg({ displayName: '', text: undefined, message: 'by message', accentColor: 'blue', timestamp: 'never', replyTo: { id: 'm9', text: 'its words' } }));
  assert.deepEqual([bare.sender, bare.color, bare.t > 0, bare.parts, bare.pics, bare.reply], ['PipTheOwl', '', true, [{ text: 'by message' }], undefined,
    { id: 'm9', sender: '', login: '', body: 'its words' }]);
  assert.equal(parse(msg({ text: undefined, content: 'as content' })).parts[0].text, 'as content');
  assert.equal(parse(msg({ replyTo: {} })).reply, undefined, 'a reply to nothing');
  assert.equal(parse(msg({ username: '', displayName: 'Only Name' })).login, 'only name');
  assert.equal(parse(msg({ id: '' })), null);
  assert.equal(parse({ t: 'message' }), null);
  assert.equal(parse(msg({}, { t: 'nonsense' })), null);
  assert.equal(parse(null), null);
  assert.equal(parse('text'), null);
  assert.equal(parse({ t: 'shown', m: { id: 'r1', text: 'from its row', createdAt: T } }).t, AT, 'a row already shown, by when it was made');
});

test('its badges as its chat shows them: a staff badge, the broadcaster\'s or a moderator\'s, the sub badge, and the rest turning (its tip naming them all)', async () => {
  const { veloraBadges, veloraPics } = await load();
  assert.deepEqual(veloraPics({ badges: [{ id: 'moderator', url: '/velora-badges/mod.svg', label: 'Moderator' }, { id: 'og', url: 'https://assets.velora.tv/b/og.webp' }, { id: 'x', url: 'javascript:1' }, null] }),
    { pics: [{ url: 'https://www.velora.tv/velora-badges/mod.svg', title: 'Moderator' }, { url: 'https://assets.velora.tv/b/og.webp', title: 'og' }] });
  assert.deepEqual(veloraPics({ role: 'owner', isModerator: true, isVip: true, isSubscriber: true, subscriptionBadge: { staticAssetUrl: 'https://assets.velora.tv/s/1.webp' },
    badgeDetails: [{ staticAssetUrl: 'https://assets.velora.tv/b/late.webp', slug: 'late', priority: 9 }, { staticAssetUrl: 'https://assets.velora.tv/b/early.webp', label: 'Early', priority: 1 }, { slug: 'none' }, null] }).pics,
  [{ url: ROLE('StreamerBroadcasterBadge'), title: 'Broadcaster' }, { url: 'https://assets.velora.tv/s/1.webp', title: 'Subscriber' },
    { turn: [{ url: 'https://assets.velora.tv/b/early.webp', title: 'Early' }, { url: 'https://assets.velora.tv/b/late.webp', title: 'late' }, { url: ROLE('VIPBadge'), title: 'VIP' }],
      title: 'Early · late · VIP' }], 'its roles in its own pictures; the rest turn, the tip naming them all');
  assert.deepEqual(veloraPics({ userRoles: ['broadcaster'] }).pics, [{ url: ROLE('StreamerBroadcasterBadge'), title: 'Broadcaster' }]);
  assert.deepEqual(veloraPics({ badges: ['subscriber'], badgeDetails: [{ staticAssetUrl: 'https://assets.velora.tv/b/a.webp', priority: 'x' }, { staticAssetUrl: 'https://assets.velora.tv/b/b.webp' }] }).pics,
    [{ set: 'subscriber', v: '1', title: 'Subscriber' }, { turn: [{ url: 'https://assets.velora.tv/b/a.webp', title: '' }, { url: 'https://assets.velora.tv/b/b.webp', title: '' }], title: 'Badge · Badge' }],
    'a sub badge without a picture: ALL\'s own');
  assert.deepEqual(veloraPics({ isSubscriber: true, subscriptionBadge: { staticAssetUrl: 'https://assets.velora.tv/s/2.webp', label: 'Tier 2' } }).pics, [{ url: 'https://assets.velora.tv/s/2.webp', title: 'Tier 2' }]);
  assert.deepEqual(veloraPics({}), {}, 'none: ALL draws its own');
  assert.deepEqual(veloraPics({ badgeDetails: Array.from({ length: 9 }, (_, i) => ({ staticAssetUrl: `https://assets.velora.tv/b/${i}.webp`, label: 'B' + i })) }).pics,
    [{ turn: [0, 1, 2, 3, 4].map(i => ({ url: `https://assets.velora.tv/b/${i}.webp`, title: 'B' + i })), title: 'B0 · B1 · B2 · B3 · B4' }], 'five at most, turning');
  // a moderator with three event badges of the same priority (as its connection sent them, 2027-01-02): they turn in
  // order of their names, as its chat's do
  const ev = (slug, label) => ({ slug, label, staticAssetUrl: `https://assets.velora.tv/badges/catalog/${slug}/static.png`, category: 'event', source: 'event', priority: 50 });
  assert.deepEqual(veloraPics({ role: 'moderator', userRoles: ['moderator', 'follower'], isModerator: true, badges: ['moderator', 'new-year-2027', 'first-orbit', 'pride-month-2026'],
    badgeDetails: [ev('new-year-2027', 'New Year 2027'), ev('first-orbit', 'First Orbit'), ev('pride-month-2026', 'Pride Month 2026')] }).pics,
  [{ url: ROLE('ModeratorModBadge'), title: 'Moderator' }, { turn: [ev('first-orbit', 'First Orbit'), ev('new-year-2027', 'New Year 2027'), ev('pride-month-2026', 'Pride Month 2026')]
    .map(b => ({ url: b.staticAssetUrl, title: b.label })), title: 'First Orbit · New Year 2027 · Pride Month 2026' }]);
  assert.deepEqual(veloraPics({ badges: [{ id: 'team-owls', url: 'https://assets.velora.tv/t.webp', label: 'Owls' }, { id: 'og', url: 'https://assets.velora.tv/og.webp', label: 'OG' },
    { id: 'staff', url: '/velora-badges/staff.png', label: 'Staff', priority: 4 }] }).pics,
  [{ url: 'https://www.velora.tv/velora-badges/staff.png', title: 'Staff' }, { turn: [{ url: 'https://assets.velora.tv/og.webp', title: 'OG' }, { url: 'https://assets.velora.tv/t.webp', title: 'Owls' }],
    title: 'OG · Owls' }], 'a row\'s: a team\'s badge after the others');
  assert.deepEqual(veloraPics({ badges: [{ id: 'og', url: 'https://assets.velora.tv/og.webp', label: 'OG' }] }).pics, [{ url: 'https://assets.velora.tv/og.webp', title: 'OG' }], 'one: no turn');
  assert.deepEqual(veloraBadges({ channelRole: 'broadcaster', isModerator: true }), ['host'], 'the broadcaster isn\'t also a mod');
  assert.deepEqual(veloraBadges({ isModerator: true, isVip: true, isSubscriber: true }).sort(), ['mod', 'sub', 'vip']);
  assert.deepEqual(veloraBadges({ badges: [{ slug: 'admin' }] }), ['staff']);
});

test('its emotes in a message\'s words: punctuation around them stays words', async () => {
  const { veloraParts } = await load();
  assert.deepEqual(veloraParts(':wave: wave!', { wave: WAVE }), [{ text: ':' }, { emote: WAVE, name: 'wave' }, { text: ': ' }, { emote: WAVE, name: 'wave' }, { text: '!' }]);
  assert.deepEqual(veloraParts('wave'), [{ text: 'wave' }], 'no emotes given');
  assert.deepEqual(veloraParts(null), []);
});

test('its cards: a sub, gifted subs, Volts, a channel points reward, a clip; one it hasn\'t: left out', async () => {
  const { parse, cardEvent } = await load();
  const card = (type, payload, m = {}) => parse(msg({ username: 'velorabot', displayName: 'Velora', accentColor: '#ffffff', role: 'admin', text: '', card: { type, payload }, ...m }, { emotes: { wave: WAVE } }));
  const sub = card('subscription-celebration', { subscriber: { displayName: 'Wren' }, months: 3, message: 'love it wave' });
  assert.deepEqual([sub.kind, sub.event, sub.sender, sub.login, sub.text, sub.color, sub.badges, sub.userId, sub.pics], ['event', 'sub', 'Wren', 'wren', 'Wren subscribed · 3 months', '', [], '', undefined],
    'not its bot\'s look');
  assert.deepEqual(sub.parts, [{ text: 'love it ' }, { emote: WAVE, name: 'wave' }]);
  assert.deepEqual(sub.support, { kind: 'sub', who: 'Wren', n: 3 });
  assert.deepEqual([card('subscription-celebration', { username: 'wren' }).text, card('subscription-celebration', {}).sender], ['wren subscribed', 'Someone']);
  const gift = card('gift-celebration', { gifter: { username: 'pip' }, giftCount: 5, recipients: [{ username: 'a' }] });
  assert.deepEqual([gift.event, gift.text, gift.support], ['gifts', 'pip gifted 5 subs', { kind: 'gifts', who: 'pip', n: 5 }]);
  const one = card('gift-celebration', { displayName: 'Pip', quantity: 1, recipients: [{ displayName: 'Wren' }, null] });
  assert.deepEqual([one.text, one.support], ['Pip gifted 1 sub to Wren', { kind: 'gift', who: 'Pip', n: 1, to: 'Wren' }]);
  assert.equal(card('gift-celebration', { recipients: 'nobody' }).text, 'Someone gifted 1 sub');
  assert.equal(card('volts-celebration', { sender: { displayName: 'Pip' }, amount: 1500 }).text, 'Pip sent 1,500 Volts');
  assert.equal(card('volts-celebration', { username: 'pip' }).text, 'pip sent Volts');
  assert.equal(card('volts-celebration', { displayName: 'Pip', itemName: 'Hydrate', cost: 1 }).text, 'Pip redeemed Hydrate · 1 Volt');
  assert.equal(card('volts-celebration', { displayName: 'Pip', itemName: 'Hydrate' }).text, 'Pip redeemed Hydrate');
  assert.equal(card('volts-celebration', {}).support, undefined, 'its own currency: no support kind');
  const said = card('points-celebration', { displayName: 'Pip', username: 'PipTheOwl', itemName: 'Pick a song', itemColor: '#22aa44', message: 'this one' });
  assert.deepEqual([said.kind, said.sender, said.login, said.redeem, said.parts], ['message', 'Pip', 'piptheowl', { title: 'Pick a song', color: '#22aa44' }, [{ text: 'this one' }]]);
  assert.deepEqual(card('points-celebration', { displayName: 'Pip', message: 'x', itemColor: 'green' }).redeem, { title: 'a reward', color: '' });
  const quiet = card('points-celebration', { username: 'pip', message: '  ' });
  assert.deepEqual([quiet.kind, quiet.event, quiet.text], ['event', 'redeem', 'pip redeemed a reward']);
  const clip = parse(msg({ accentColor: '#417eeb', role: 'vip', card: { type: 'clip', payload: { title: 'Big play' } } }));
  assert.deepEqual([clip.event, clip.text, clip.color, clip.pics.length], ['clip', 'Pip clipped Big play', '#417eeb', 1], 'a clip\'s maker\'s look');
  assert.equal(parse(msg({ card: { type: 'clip', payload: { createdBy: { username: 'wren' } } } })).text, 'wren clipped a clip');
  assert.equal(parse(msg({ card: { type: 'clip' } })).text, 'Pip clipped a clip');
  assert.equal(card('raid-prep', {}), null);
  assert.equal(parse(msg({ card: { payload: {} } })).kind, 'message', 'a card without a type: the message');
  assert.equal(parse(msg({ card: 'no' })).kind, 'message');
  assert.equal(cardEvent({ sender: '' }, 'subscription-celebration').text, 'Someone subscribed', 'no payload');
});

test('a raid: going out (ALL\'s line for it) and coming in (support); an announcement; its notices', async () => {
  const { parse } = await load();
  const out = parse(msg({ variant: 'raid-announcement', raidAnnouncement: { username: 'Wren', displayName: 'Wren W', viewerCount: 12, isOutgoing: true } }));
  assert.deepEqual(out, { site: 'velora', kind: 'raid', state: 'go', id: 'rd-ve:wren-m1', t: AT, to: 've:wren', toName: 'Wren W', viewers: 12, at: 0 });
  const inn = parse(msg({ metadata: { variant: 'raid-announcement', raid: { sourceUsername: 'wren', viewers: 1 } } }));
  assert.deepEqual([inn.event, inn.sender, inn.login, inn.text, inn.support], ['raid', 'wren', 'wren', 'wren raided with 1 viewer', { kind: 'raid', who: 'wren', n: 1 }]);
  assert.deepEqual(parse(msg({ metadata: { variant: 'raid-announcement', raidAnnouncement: { username: 'x' } } })).support, { kind: 'raid', who: 'x', n: 1 });
  assert.equal(parse(msg({ variant: 'raid-announcement', raidAnnouncement: { username: 'bad name' } })), null);
  assert.equal(parse(msg({ variant: 'raid-announcement' })).kind, 'message', 'no raid in it');
  assert.equal(parse(msg({ variant: 'announcement', announcement: { tone: 'Green' } })).announce, 'green');
  assert.equal(parse(msg({ variant: 'announcement', announcement: { tone: 'gold' } })).announce, 'primary');
  assert.equal(parse(msg({ variant: 'announcement' })).announce, 'primary');
  const note = parse(msg({ isSystem: true, text: 'Wren just became a Friend!' }));
  assert.deepEqual([note.kind, note.event, note.text], ['event', 'notice', 'Wren just became a Friend!']);
  assert.equal(parse(msg({ isSystem: true, text: '' })), null);
});

test('deletions, timeouts, bans, the chat cleared, and celebrations on their own (one id with their message\'s card)', async () => {
  const { parse } = await load();
  assert.deepEqual({ ...parse({ t: 'delete', id: 'm1' }), t: 0 }, { site: 'velora', kind: 'delete', target: 'm1', t: 0 });
  assert.equal(parse({ t: 'delete' }), null);
  const to = parse({ t: 'timeout', userId: 'u1', login: 'Pip', secs: 60, by: 'Wren' });
  assert.deepEqual([to.kind, to.userId, to.login, to.by, to.until - to.t], ['clear', 'u1', 'pip', 'Wren', 60000]);
  const quick = parse({ t: 'timeout', userId: 'u1' });
  assert.deepEqual([quick.until - quick.t, quick.login, quick.by], [1000, undefined, undefined]);
  assert.equal(parse({ t: 'ban', userId: 'u1' }).until, 0);
  assert.equal(parse({ t: 'ban' }), null);
  assert.deepEqual([parse({ t: 'clearall', by: 'Wren' }).by, parse({ t: 'clearall' }).by], ['Wren', undefined]);
  const s = parse({ t: 'celebration', kind: 'subscriptionCelebration', d: { id: 'c1', displayName: 'Wren', months: 2 } });
  assert.deepEqual([s.id, s.text], ['card_subscription-celebration_c1', 'Wren subscribed · 2 months']);
  assert.equal(parse({ t: 'celebration', kind: 'subscriptionCelebration', d: { subscriber: { username: 'pip' } } }).sender, 'pip');
  assert.equal(parse({ t: 'celebration', kind: 'giftCelebration', d: { username: 'pip', giftCount: 2 } }).text, 'pip gifted 2 subs');
  assert.equal(parse({ t: 'celebration', kind: 'giftCelebration', d: { gifter: { displayName: 'Wren' } } }).sender, 'Wren');
  assert.match(parse({ t: 'celebration', kind: 'voltsCelebration', d: { displayName: 'Pip', amount: 5 } }).id, /^volts-celebration-\d+$/);
  assert.equal(parse({ t: 'celebration', kind: 'pointsCelebration' }).text, 'Someone redeemed a reward');
  assert.equal(parse({ t: 'celebration', kind: 'nope', d: {} }), null);
});

test('what it knows and leaves out, in Settings › Developer\'s words', async () => {
  const { known, ignored, ignoredMore, kindOf, feedParse } = await load();
  assert.ok(Object.keys(known).every(k => !(k in ignored)), 'each kind is one or the other');
  assert.equal(ignoredMore(), '');
  assert.equal(kindOf, null);
  assert.equal(feedParse.ignoredWhy('velora', 'viewer_count_update'), 'the viewer count');
  assert.deepEqual(feedParse.parseFeed({ s: 'velora', raw: [{ t: 'delete', id: '1' }, { t: '??' }] }).map(m => m.kind), ['delete']);
});
