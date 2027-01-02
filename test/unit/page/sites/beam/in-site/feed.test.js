// Beam's parts of the scripts inside its chat page (src/page/sites/beam/in-site/feed.js): its tap (what its chat's
// EventSource brings, passed on an event at a time), the messages it already shows (its history), its pins, its chat's
// modes and you there, and whether it shows you signed out. Its page is faked with what each one reads. Made-up people
// and messages.
const test = require('node:test');
const assert = require('node:assert/strict');

let beamTap, beamShown, beamPins, beamModes, beamSignedOut, beamHeldDecide;
test.before(async () => { ({ beamTap, beamShown, beamPins, beamModes, beamSignedOut, beamHeldDecide } = await import('../../../../../../src/page/sites/beam/in-site/feed.js')); });
test.after(() => { delete globalThis.location; delete globalThis.fetch; delete globalThis.document; });

const ROOM = '500000000000000001';
// its chat page at path, and its API's answers (by the request's address; none: a 404)
function page(pathname, answers = {}) {
  globalThis.location = { pathname };
  const asked = [];
  globalThis.fetch = async url => {
    asked.push(url);
    const a = answers[url];
    return a === undefined ? { ok: false, status: 404, json: async () => ({ error: {} }) } : { ok: true, status: 200, json: async () => a };
  };
  return asked;
}
const msg = (id, o = {}) => ({ type: 'message', id, roomId: ROOM, senderType: 'beam', senderId: '6', senderMeta: { displayName: 'Pip', badges: [] }, content: { ops: [{ insert: 'hi' }] }, createdAtMs: +id, ...o });

test('its tap: each event by its connection\'s name, or told by its data\'s shape; every kind counted; housekeeping and relayed lines not passed on', () => {
  const pushed = [], samples = [];
  const heard = beamTap({ F: { on: true }, push: x => pushed.push(x), sample: k => samples.push(k) });
  assert.equal(heard.events, true, 'it hears an EventSource');
  const stream = `https://beamstream.gg/api/chat/api/v1/rooms/${ROOM}/stream`;
  heard(JSON.stringify(msg('1')), 'messages', stream);
  heard(JSON.stringify(msg('2', { senderType: 'twitch' })), 'messages', stream);
  heard(JSON.stringify(msg('3', { whisper: { to: 'x' } })), 'messages', stream);
  heard(JSON.stringify({ id: 'e', eventType: 'follow' }), 'events', stream);
  heard(JSON.stringify({ type: 'ban', bannedFullSenderId: 'beam:6' }), 'moderation', stream);
  heard(JSON.stringify({ type: 'poll_start', payload: {} }), 'polls', stream);
  heard(JSON.stringify({ type: 'dynamic_unpin', payload: { pinId: 'p' } }), 'dynamic_pins', stream);
  heard(JSON.stringify({ users: 3 }), 'presence', stream);
  heard(JSON.stringify({ payload: { slowModeSeconds: 3 } }), 'settings', stream);
  heard(JSON.stringify({ id: 'n1' }), 'init', 'https://beamstream.gg/api/main/api/v1/sse/connect');   // (its notifications': not the chat's)
  heard('not json', 'messages', stream);
  heard('"text"', 'messages', stream);
  assert.deepEqual(samples, ['messages:beam', 'messages:relay', 'messages:whisper', 'events:follow', 'moderation:ban', 'polls:poll_start', 'dynamic_pins:dynamic_unpin', 'presence', 'settings']);
  assert.deepEqual(pushed.map(x => x.t + ':' + (x.d.id || x.d.type || '')), ['messages:1', 'events:e', 'moderation:ban', 'dynamic_pins:dynamic_unpin', 'settings:']);
});

test('its tap without the event\'s name (as feedAgent hands over only the text): the kind from the data\'s shape', () => {
  const pushed = [], samples = [];
  const heard = beamTap({ push: x => pushed.push(x.t), sample: k => samples.push(k) });
  const shapes = [msg('1'), { id: 'e', eventType: 'raid' }, { senderFullSenderId: 'kick:1' }, { messageId: '1', reason: null }, { messageId: '1', audience: 'public' },
    { messageId: '1', deletedBy: {} }, { source: '*', historyVisibleFromId: '9' }, { type: 'mute', mutedFullSenderId: 'beam:1' }, { type: 'x', bannedFullSenderId: 'beam:1' },
    { type: 'unban' }, { type: 'dynamic_pin', payload: {} }, { type: 'poll_end' }, { type: 'message_held', pendingCount: 1 }, { connectionId: 'c' }, { cosmetics: {} },
    { payload: { restrictions: {} } }, { payload: { slowModeSeconds: 0 } }, { messageId: '1' }, { something: 1 }];
  shapes.forEach(d => heard(JSON.stringify(d), 'message'));
  heard(JSON.stringify({ type: 5 }));
  assert.deepEqual(samples, ['messages:beam', 'events:raid', 'bulk_deletion', 'deletions', 'deletions', 'deletions', 'clear', 'moderation:mute', 'moderation:x', 'moderation:unban',
    'dynamic_pins:dynamic_pin', 'polls:poll_end', 'held:message_held', 'init', 'init', 'room_settings', 'room_settings']);
  assert.deepEqual(pushed, ['messages', 'events', 'bulk_deletion', 'deletions', 'deletions', 'deletions', 'clear', 'moderation', 'moderation', 'moderation', 'dynamic_pins', 'room_settings', 'room_settings']);
});

test('the messages its chat already shows: its history (the same request its chat makes), oldest first, whispers left out', async () => {
  const asked = page('/NightOwl/chat', {
    '/api/main/api/v1/channel/NightOwl': { id: ROOM },
    [`/api/chat/api/v1/rooms/${ROOM}/history?limit=50`]: { items: [msg('30'), msg('10'), msg('20', { whisper: {} }), null, { type: 'event', id: 'e', createdAtMs: 15 }, { id: 'nots' }] }
  });
  const raw = await beamShown({ wait: 0 });
  assert.deepEqual(raw.map(r => [r.t, r.d.id]), [['shown', 'nots'], ['shown', '10'], ['shown', 'e'], ['shown', '30']]);
  assert.deepEqual(asked, ['/api/main/api/v1/channel/NightOwl', `/api/chat/api/v1/rooms/${ROOM}/history?limit=50`]);
  page('/beamstreamgg%2F9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f/obs-chat', { '/api/main/api/v1/channel/beamstreamgg%2F9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f': { id: ROOM },
    [`/api/chat/api/v1/rooms/${ROOM}/history?limit=50`]: {} });
  assert.deepEqual(await beamShown({}), [], 'an older channel\'s address; a history without items');
  page('/NightOwl/chat', { '/api/main/api/v1/channel/NightOwl': {} });
  assert.deepEqual(await beamShown({}), [], 'no channel');
  page('/NightOwl/embed');
  assert.deepEqual(await beamShown({}), [], 'not its chat page');
});

test('its pins as the chat opens: the newest, as its live pin event brings one', async () => {
  page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': { id: ROOM }, [`/api/chat/api/v1/rooms/${ROOM}/pins`]: { pins: [{ id: 'p0' }, { id: 'p1', message: msg('1') }] } });
  assert.deepEqual(await beamPins(), [{ t: 'dynamic_pins', d: { type: 'dynamic_pin', payload: { id: 'p1', message: msg('1') } } }]);
  page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': { id: ROOM }, [`/api/chat/api/v1/rooms/${ROOM}/pins`]: {} });
  assert.deepEqual(await beamPins(), []);
  page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': null });
  assert.equal(await beamPins(), null);
  page('/');
  assert.equal(await beamPins(), null);
});

test('the chat\'s modes and you there: signed in (your standing), signed out, no channel', async () => {
  const room = { restrictions: { followerOnly: true, followerMinDuration: 30, subscriberOnly: true, slowModeSeconds: 10, emoteOnlyBeam: true, verifiedEmailRequired: false } };
  const modes = { slow: 10, followers: 30, subs: true, emotes: true, verified: false };
  page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': { id: ROOM }, [`/api/chat/api/v1/rooms/${ROOM}`]: room,
    '/api/main/api/v1/auth/user': { userId: '1', channelId: '2' }, [`/api/chat/api/v1/rooms/${ROOM}/me`]: { isOwner: false, isModerator: true, isVip: false, isSubscriber: true } });
  assert.deepEqual(await beamModes({}), { modes, me: { signedIn: true, follower: false, followedAt: 0, sub: true, mod: true, vip: false, host: false, banned: false } });
  page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': { id: ROOM }, '/api/main/api/v1/auth/user': { userId: '1' } });
  assert.deepEqual(await beamModes({}), { modes: { slow: 0, followers: null, subs: false, emotes: false, verified: false },
    me: { signedIn: true, follower: false, followedAt: 0, sub: false, mod: false, vip: false, host: false, banned: false } }, 'its room and your standing unread');
  page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': { id: ROOM }, [`/api/chat/api/v1/rooms/${ROOM}`]: room });
  assert.deepEqual(await beamModes({}), { modes, me: { signedIn: false } }, 'its /auth/user: 401 signed out');
  page('/nightowl/chat', {});
  assert.equal(await beamModes({}), null);
  page('/nightowl');
  assert.equal(await beamModes({}), null);
});

test('whether its chat shows you signed out: its box (signed in), a way to log in or join (signed out), neither yet', () => {
  const el = (shown, o = {}) => ({ offsetParent: shown ? {} : null, getAttribute: k => (o.attrs || {})[k] || null, innerText: o.text || '' });
  const doc = (box, others = []) => { globalThis.document = { querySelector: () => box, querySelectorAll: () => others }; };
  doc(el(true));
  assert.equal(beamSignedOut(), false);
  doc(null, [el(true, { attrs: { href: '/login' } })]);
  assert.equal(beamSignedOut(), true);
  doc(el(false), [el(true, { text: 'Log in to chat' })]);
  assert.equal(beamSignedOut(), true);
  doc(null, [el(true, { text: 'Join' })]);
  assert.equal(beamSignedOut(), true);
  doc(null, [el(false, { attrs: { href: '/login' } }), el(true, { text: 'Emotes' })]);
  assert.equal(beamSignedOut(), null, 'its page still loading');
});

const tick = () => new Promise(r => setTimeout(r, 5));
const HELD = id => ({ id, roomId: ROOM, senderId: '6', senderMeta: { displayName: 'Pip', profileUrl: '/pip', badges: [] }, content: { ops: [{ insert: 'held words' }] },
  holdReason: 'Links', status: 'pending', createdAtMs: 1000 });
test('its held messages, for moderators: its held list asked as the connection opens and at each new hold (one question at a time), each passed on; one handled passed on as its event', async () => {
  const stream = `https://beamstream.gg/api/chat/api/v1/rooms/${ROOM}/stream`, list = `/api/chat/api/v1/rooms/${ROOM}/held?status=pending`;
  const asked = page('/nightowl/chat', { [list]: { messages: [HELD('h1'), null, { id: '' }] } });
  const pushed = [], samples = [];
  const heard = beamTap({ push: x => pushed.push(x), sample: k => samples.push(k) });
  heard(JSON.stringify({ connectionId: 'c' }), 'init', stream);
  await tick();
  assert.deepEqual(asked, [list], 'its room from the connection\'s address: no question for its channel');
  assert.deepEqual(pushed, [{ t: 'held_item', d: HELD('h1') }]);
  heard(JSON.stringify({ type: 'message_held', pendingCount: 2 }), 'held', stream);
  heard(JSON.stringify({ type: 'message_held', pendingCount: 3 }), 'held', stream);
  heard(JSON.stringify({ type: 'message_held', pendingCount: 4 }), 'held', stream);
  await tick(); await tick();
  assert.equal(asked.length, 3, 'a hold while it asks: asked once more after, not once each');
  heard(JSON.stringify({ type: 'message_approved', heldMessageId: 'h1', pendingCount: 0 }), 'held', stream);
  heard(JSON.stringify({ type: 'message_rejected', heldMessageId: 'h2', pendingCount: 0 }), 'held', stream);
  assert.deepEqual(pushed.filter(x => x.t === 'held').map(x => x.d.type), ['message_approved', 'message_rejected']);
  assert.ok(!pushed.some(x => x.t === 'held' && x.d.type === 'message_held'), 'a new hold\'s own news (its count): not passed on');
  assert.deepEqual([...new Set(samples)], ['init', 'held:message_held', 'held:message_approved', 'held:message_rejected']);
  // no address (feedAgent hands over only the text): its channel's number; not a moderator: nothing
  const asked2 = page('/nightowl/chat', { '/api/main/api/v1/channel/nightowl': { id: ROOM } });
  const p2 = [];
  const h2 = beamTap({ push: x => p2.push(x), sample: () => {} });
  h2(JSON.stringify({ connectionId: 'c' }));
  await tick();
  assert.deepEqual(asked2, ['/api/main/api/v1/channel/nightowl', list]);
  assert.deepEqual(p2, [], 'refused (not a moderator): nothing');
  page('/nightowl/settings');
  const h3 = beamTap({ push: () => assert.fail('nothing'), sample: () => {} });
  h3(JSON.stringify({ connectionId: 'c' }));
  globalThis.fetch = async () => { throw new Error('offline'); };
  globalThis.location = { pathname: '/nightowl/chat' };
  h3(JSON.stringify({ connectionId: 'c' }));
  await tick();
});

test('a held message approved or rejected, as its moderators\' list does it (never banning its sender); already handled; refused', async () => {
  const sent = [];
  const answer = status => { globalThis.location = { pathname: '/nightowl/chat' };
    globalThis.fetch = async (url, o = {}) => { sent.push({ url, o }); return url.includes('/channel/') ? { ok: true, status: 200, json: async () => ({ id: ROOM }) } : { ok: status < 300, status, json: async () => ({}) }; }; };
  answer(200);
  assert.equal(await beamHeldDecide('allow', 'h1'), 'done');
  assert.deepEqual([sent[1].url, sent[1].o.method, JSON.parse(sent[1].o.body)], [`/api/chat/api/v1/rooms/${ROOM}/held/h1/resolve`, 'POST', { action: 'approve', acknowledgedShadowban: false }]);
  assert.equal(await beamHeldDecide('deny', 'h1'), 'done');
  assert.deepEqual(JSON.parse(sent[3].o.body), { action: 'reject', banUser: false });
  answer(409); assert.equal(await beamHeldDecide('allow', 'h1'), 'gone', 'another moderator got there first');
  answer(500); assert.equal(await beamHeldDecide('deny', 'h1'), 'failed');
  assert.equal(await beamHeldDecide('ban', 'h1'), 'failed');
  assert.equal(await beamHeldDecide('allow', ''), 'failed');
  globalThis.location = { pathname: '/nightowl/settings' };
  assert.equal(await beamHeldDecide('allow', 'h1'), 'failed', 'not its chat page');
  globalThis.location = { pathname: '/nightowl/chat' };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
  assert.equal(await beamHeldDecide('allow', 'h1'), 'failed', 'no channel');
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await beamHeldDecide('allow', 'h1'), 'failed');
});
