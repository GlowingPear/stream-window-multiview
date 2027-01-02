// Beam's chat data as ALL's messages (src/page/sites/beam/feed.js; what a message is: src/page/chat/feed-parse.js).
// Made up, in the shape its tap hands them over (src/page/sites/beam/in-site/feed.js), from its chat connection's events
// and its history (read from its chat 2027-01-01).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');   // (import() of a Windows path needs a file:// URL)
const ROOT = path.join(__dirname, '../../../../..');
const load = async () => {
  globalThis.SmvSites = require(path.join(ROOT, 'src/shared/sites.js'));
  const { beamFeed: feed } = await import(pathToFileURL(path.join(ROOT, 'src/page/sites/beam/feed.js')).href);
  const { feedParse } = await import(pathToFileURL(path.join(ROOT, 'src/page/chat/feed-parse.js')).href);
  return { ...feed, feedParse };
};
const T = Date.UTC(2027, 0, 1, 20, 0, 0);
// a message as Beam's connection (and history) brings it
const msg = (o = {}) => ({ id: '926933347438100480', roomId: '500000000000000001', senderType: 'beam', senderId: '600000000000000002',
  senderMeta: { displayName: 'PipTheOwl', avatarUrl: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', profileUrl: '/piptheowl', badges: [{ type: 'moderator' }, { type: 'subscriber' }] },
  content: { ops: [{ insert: 'hi ' }, { insert: { type: 'emote', id: 'e1', name: 'owlWave', url: 'https://content.beamstream.gg/emotes/e1.webp', source: 'beam' } }, { insert: ' there' }] },
  replyToId: null, createdAtMs: T, ...o });
const ev = (eventType, metadata = {}, o = {}) => ({ id: 'ev-' + eventType, roomId: '500000000000000001', eventType, eventSource: 'beam', actorId: '700000000000000003',
  actorMeta: { displayName: 'Wren', profileUrl: '/wren' }, metadata, createdAtMs: T, ...o });

test('a message: its sender (by their address\'s name), their badges, its emotes and stickers as pictures, mentions and links as words', async () => {
  const { parse } = await load();
  assert.deepEqual(parse({ t: 'messages', d: msg() }), { site: 'beam', kind: 'message', id: '926933347438100480', t: T, sender: 'PipTheOwl', login: 'piptheowl', color: '',
    userId: 'beam:600000000000000002', badges: ['mod', 'sub'], parts: [{ text: 'hi ' }, { emote: 'https://content.beamstream.gg/emotes/e1.webp', name: 'owlWave' }, { text: ' there' }] });
  const m = parse({ t: 'messages', d: msg({ senderMeta: { displayName: 'Night Owl', color: '#e80808', badges: [{ type: 'owner' }, null], isBot: true },
    content: { ops: [{ insert: { type: 'mention', name: 'wren' } }, { insert: ' see ' }, { insert: 'https://example.com', attributes: { href: 'https://example.com' } },
      { insert: { type: 'sticker', name: 'Hoot', url: 'https://content.beamstream.gg/stickers/s.webp' } }, { insert: { type: 'emote', name: 'bad', url: 'http://x' } },
      { insert: { type: 'gif', text: ' [gif]' } }, { insert: 7 }, null] } }) });
  assert.deepEqual([m.login, m.color, m.badges, m.bot], ['night owl', '#e80808', ['host'], true], 'no address of its own: their name');
  assert.deepEqual(m.parts, [{ text: '@wren see https://example.com' }, { emote: 'https://content.beamstream.gg/stickers/s.webp', name: 'Hoot' }, { text: 'bad [gif]' }]);
  assert.deepEqual(parse({ t: 'messages', d: msg({ content: null, senderMeta: undefined, senderId: '', createdAtMs: 0 }) }).parts, []);
  assert.equal(parse({ t: 'messages', d: msg({ whisper: { to: 'x' } }) }), null, 'a whisper is private');
  assert.equal(parse({ t: 'messages', d: msg({ id: '' }) }), null);
  assert.equal(parse({ t: 'messages', d: null }), null);
});

test('a message or news relayed from the streamer\'s chat on another site: left out (ALL reads only Beam\'s own)', async () => {
  const { parse } = await load();
  ['kick', 'twitch', 'youtube', 'velora', 'vpzone'].forEach(senderType => {
    assert.equal(parse({ t: 'messages', d: msg({ senderType, senderId: '2944451', senderMeta: { displayName: 'Nightowl', badges: [] } }) }), null, senderType);
    assert.equal(parse({ t: 'shown', d: { ...msg({ senderType }), type: 'message' } }), null, senderType + ' in its history');
    assert.equal(parse({ t: 'events', d: ev('follow', {}, { eventSource: senderType }) }), null, senderType + '\'s news');
  });
  assert.equal(parse({ t: 'dynamic_pins', d: { type: 'dynamic_pin', payload: { id: 'p', messageId: '1', message: msg({ senderType: 'kick' }) } } }), null, 'a relayed line pinned');
  const own = parse({ t: 'messages', d: msg() });
  assert.deepEqual([own.kind, 'relay' in own], ['message', false], 'Beam\'s own');
  assert.equal(parse({ t: 'messages', d: msg({ senderType: undefined }) }).kind, 'message', 'no senderType: Beam\'s own');
  assert.equal(parse({ t: 'events', d: ev('follow') }).kind, 'event', 'its own news');
  assert.equal(parse({ t: 'events', d: ev('follow', {}, { eventSource: undefined }) }).kind, 'event');
});

test('a reply: the message it answers, as its preview says', async () => {
  const { parse } = await load();
  const m = parse({ t: 'messages', d: msg({ replyToId: '9', replyToPreview: { senderType: 'beam', senderMeta: { displayName: 'Wren', profileUrl: '/wren_w' }, content: { ops: [{ insert: 'first!' }] } } }) });
  assert.deepEqual(m.reply, { id: '9', sender: 'Wren', login: 'wren_w', body: 'first!' });
  const bare = parse({ t: 'messages', d: msg({ replyToId: '9', replyToPreview: { displayName: 'Wren', text: 'yo' } }) });
  assert.deepEqual(bare.reply, { id: '9', sender: 'Wren', login: '', body: 'yo' });
  assert.equal('reply' in parse({ t: 'messages', d: msg({ replyToId: '9' }) }), false, 'without its preview');
});

test('its news: follows, subs, gifted subs, embers and tips, raids and hosts, rewards, milestones; who\'s watching left out', async () => {
  const { parse } = await load();
  const e = (type, md, o) => parse({ t: 'events', d: ev(type, md, o) });
  const f = e('follow');
  assert.deepEqual(f, { site: 'beam', kind: 'event', event: 'follow', id: 'ev-follow', t: T, sender: 'Wren', login: 'wren', color: '', userId: 'beam:700000000000000003',
    badges: [], parts: [], summary: [{ strong: 'Wren' }, { text: ' followed' }], text: 'Wren followed' });
  assert.deepEqual([e('subscribe', { tier: 1, cumulativeMonths: 7 }).text, e('subscribe', { tier: 1, cumulativeMonths: 7 }).support], ['Wren subscribed · Tier 1 · 7 months', { kind: 'sub', who: 'Wren', n: 7 }]);
  assert.equal(e('subscribe', { level: { name: 'Gold' } }).text, 'Wren subscribed · Gold');
  assert.deepEqual(e('subscribe', {}).support, { kind: 'sub', who: 'Wren', n: 1 });
  const one = e('gift_subscription', { giftCount: 1, recipients: [{ displayName: 'Pip' }] });
  assert.deepEqual([one.text, one.support], ['Wren gifted a sub to Pip', { kind: 'gift', who: 'Wren', n: 1, to: 'Pip' }]);
  const many = e('gift_subscription', { giftCount: 5, recipients: [] });
  assert.deepEqual([many.text, many.support], ['Wren gifted 5 subs', { kind: 'gifts', who: 'Wren', n: 5 }]);
  assert.equal(e('gift_subscription', {}).text, 'Wren gifted 1 sub');
  assert.equal(e('ember_tip', { amount: 1500 }).text, 'Wren sent 1,500 embers');
  assert.equal(e('ember_tip', { amount: 1 }).text, 'Wren sent 1 ember');
  assert.equal(e('tip', { amount: 5, currency: 'USD' }).text, 'Wren tipped 5 USD');
  assert.equal(e('tip', { amount: 5 }).text, 'Wren tipped 5');
  const raid = e('raid', { raiderCount: 42, from: { name: 'OwlCrew', profileUrl: 'https://beamstream.gg/owlcrew' } });
  assert.deepEqual([raid.text, raid.sender, raid.login, raid.support], ['OwlCrew raided with 42 viewers', 'OwlCrew', 'owlcrew', { kind: 'raid', who: 'OwlCrew', n: 42 }]);
  assert.deepEqual(e('raid', {}, { actorMeta: null }).support, { kind: 'raid', who: 'Someone', n: 1 });
  assert.equal(e('host', { from: { name: 'OwlCrew' } }).text, 'OwlCrew hosted the channel');
  assert.equal(e('host', {}).text, 'Wren hosted the channel');
  assert.equal(e('point_redemption', { rewardName: 'Hydrate' }).text, 'Wren redeemed Hydrate');
  assert.equal(e('point_redemption', {}).text, 'Wren redeemed a reward');
  assert.equal(e('milestone', { value: 100, unit: 'followers' }).text, 'Wren reached 100 followers');
  assert.equal(e('milestone', {}).text, 'Wren reached 0');
  assert.equal(e('watch_milestone', { hoursWatched: 10 }).text, 'Wren watched 10 hours');
  assert.equal(e('started_watching', { names: ['Pip'] }), null);
  assert.equal(e('follow', {}, { actorId: null, metadata: null, createdAtMs: 0 }).userId, '');
  assert.equal(parse({ t: 'events', d: { id: 'x' } }), null);
  assert.equal(parse({ t: 'events', d: null }), null);
});

test('what its chat already shows (its history): its messages and its news', async () => {
  const { parse } = await load();
  assert.equal(parse({ t: 'shown', d: { type: 'message', ...msg() } }).kind, 'message');
  assert.equal(parse({ t: 'shown', d: { type: 'event', ...ev('follow') } }).text, 'Wren followed');
  assert.equal(parse({ t: 'shown' }), null);
});

test('moderation: a message deleted, all of someone\'s, a ban and a timeout (their messages go), the chat cleared', async () => {
  const { parse } = await load();
  const now = Date.now();
  const del = parse({ t: 'deletions', d: { messageId: 926933347438100480n.toString(), reason: null, audience: 'public' } });
  assert.deepEqual([del.kind, del.target], ['delete', '926933347438100480']);
  assert.ok(del.t >= now);
  assert.equal(parse({ t: 'deletions', d: {} }), null);
  assert.deepEqual([parse({ t: 'bulk_deletion', d: { senderFullSenderId: 'twitch:123' } }).kind, parse({ t: 'bulk_deletion', d: { senderFullSenderId: 'twitch:123' } }).userId], ['clear', 'twitch:123']);
  assert.equal(parse({ t: 'bulk_deletion', d: {} }), null);
  assert.equal(parse({ t: 'clear', d: { source: '*', historyVisibleFromId: '1' } }).kind, 'clearall');
  assert.equal(parse({ t: 'clear', d: { source: 'twitch', historyVisibleFromId: '1' } }), null, 'only what came from one site: its lines stay');
  const ban = parse({ t: 'moderation', d: { type: 'ban', bannedFullSenderId: 'beam:6', deletedMessageIds: ['1'] } });
  assert.deepEqual([ban.kind, ban.userId, ban.until], ['clear', 'beam:6', 0]);
  const mute = parse({ t: 'moderation', d: { type: 'mute', mutedFullSenderId: 'beam:6', expiresAt: '2027-01-01T20:10:00.000Z' } });
  assert.deepEqual([mute.kind, mute.userId, mute.until], ['clear', 'beam:6', Date.UTC(2027, 0, 1, 20, 10)]);
  assert.equal(parse({ t: 'moderation', d: { type: 'mute', mutedFullSenderId: 'beam:6' } }).until, 0);
  assert.equal(parse({ t: 'moderation', d: { type: 'ban' } }), null);
  assert.equal(parse({ t: 'moderation', d: { type: 'mute' } }), null);
  assert.equal(parse({ t: 'moderation', d: { type: 'vip_add' } }), null);
});

test('the chat\'s modes, pins and the rest', async () => {
  const { parse, beamRoomModes } = await load();
  const s = parse({ t: 'settings', d: { payload: { restrictions: { followerOnly: true, followerMinDuration: 10, subscriberOnly: false, slowModeSeconds: 5, emoteOnlyUnichat: true, verifiedEmailRequired: true } } } });
  assert.deepEqual([s.kind, s.modes], ['modes', { slow: 5, followers: 10, subs: false, emotes: true, verified: true }]);
  assert.deepEqual(parse({ t: 'room_settings', d: { payload: { slowModeSeconds: 0, followerOnly: false } } }).modes, { slow: 0, followers: null, subs: false, emotes: false, verified: false });
  assert.equal(parse({ t: 'settings', d: {} }), null);
  assert.deepEqual(beamRoomModes({ followerOnly: true }), { slow: 0, followers: 0, subs: false, emotes: false, verified: false });
  assert.equal(beamRoomModes('x'), null);
  const pin = parse({ t: 'dynamic_pins', d: { type: 'dynamic_pin', payload: { id: 'p1', messageId: msg().id, message: msg(), expiresAtMs: null } } });
  assert.deepEqual([pin.kind, pin.id, pin.msg.sender], ['pin', msg().id, 'PipTheOwl']);
  assert.equal(parse({ t: 'dynamic_pins', d: { type: 'dynamic_pin', payload: { id: 'p1', messageId: '5' } } }), null, 'a pin without its message');
  assert.equal(parse({ t: 'dynamic_pins', d: { type: 'dynamic_pin' } }), null);
  assert.equal(parse({ t: 'dynamic_pins', d: { type: 'dynamic_unpin', payload: { pinId: 'p1' } } }).kind, 'unpin');
  assert.equal(parse({ t: 'presence', d: {} }), null);
  assert.equal(parse({ t: 'messages' }), null);
  assert.equal(parse(null), null);
  assert.equal(parse('text'), null);
});

test('a message held for its moderators: a held card while it waits (with the reason it gives); approved or rejected, by its id; a new hold\'s count: nothing', async () => {
  const { parse } = await load();
  const held = { id: 'h1', roomId: '500000000000000001', senderId: '600000000000000002', senderMeta: { displayName: 'PipTheOwl', profileUrl: '/piptheowl', badges: [{ type: 'subscriber' }] },
    content: { ops: [{ insert: 'buy followers at ' }, { insert: 'example.com' }] }, holdReason: 'Contains a link', status: 'pending', createdAtMs: T, senderShadowbanned: false };
  const h = parse({ t: 'held_item', d: held });
  assert.deepEqual([h.site, h.kind, h.id, h.status, h.why, h.by, h.t], ['beam', 'held', 'h1', 'PENDING', 'Contains a link', '', T]);
  assert.deepEqual([h.msg.sender, h.msg.login, h.msg.badges, h.msg.parts, h.msg.userId], ['PipTheOwl', 'piptheowl', ['sub'], [{ text: 'buy followers at example.com' }], 'beam:600000000000000002']);
  assert.equal(parse({ t: 'held_item', d: { ...held, holdReason: 7 } }).why, '');
  assert.equal(parse({ t: 'held_item', d: { ...held, status: undefined } }).status, 'PENDING');
  for (const d of [{ ...held, status: 'approved' }, { ...held, id: '' }, null, 'x']) assert.equal(parse({ t: 'held_item', d }), null, JSON.stringify(d));
  const ok = parse({ t: 'held', d: { type: 'message_approved', heldMessageId: 'h1', pendingCount: 0 } });
  assert.deepEqual([ok.kind, ok.id, ok.status, ok.msg], ['held', 'h1', 'ALLOWED', null]);
  assert.equal(parse({ t: 'held', d: { type: 'message_rejected', heldMessageId: 'h1' } }).status, 'DENIED');
  assert.equal(parse({ t: 'held', d: { type: 'message_held', pendingCount: 2 } }), null, 'its count only: the tap asks for the list');
  assert.equal(parse({ t: 'held', d: { type: 'message_approved' } }), null);
});

test('what ALL reads and leaves out of it, by its tap\'s kinds (Settings › Developer › Chat events)', async () => {
  const { feedParse, known, ignored, ignoredMore } = await load();
  assert.equal(known['messages:beam'], 'a message');
  assert.ok(!known['messages:relay'] && ignored['messages:relay'] && known['events:raid'] && known['moderation:mute'] && known['dynamic_pins:dynamic_pin']);
  assert.ok(ignored['events:started_watching'] && ignored.presence && ignored['messages:whisper']);
  assert.ok(known['held:message_held'] && known['held:message_approved'] && known['held:message_rejected'] && !ignored.held, 'its held messages: read');
  assert.equal(ignoredMore('moderation:vip_add'), 'a moderator change (VIPs and the like)');
  assert.equal(ignoredMore('polls:poll_start'), 'a poll (Beam’s own panel)');
  assert.equal(ignoredMore('polls'), 'a poll (Beam’s own panel)');
  assert.equal(ignoredMore('something'), '');
  assert.equal(feedParse.ignoredWhy('beam', 'polls:poll_end'), 'a poll (Beam’s own panel)');
  assert.deepEqual(feedParse.parseFeed({ s: 'beam', raw: [{ t: 'messages', d: msg() }, { t: 'nope' }] }).map(m => m.id), [msg().id]);
  assert.equal(Object.keys(known).some(k => ignored[k]), false, 'none both');
});
