// Velora's parts of the scripts inside its chat page (src/page/sites/velora/in-site/feed.js): its tap (its chat's
// Socket.IO frames, passed on a thing at a time with its emotes' pictures), the lines it already shows, whether it
// shows you signed out, ALL's mod actions, and its cookie question answered. Its page is faked with what each one
// reads. Made-up people and messages.
const test = require('node:test');
const assert = require('node:assert/strict');

let veloraTap, veloraShown, veloraSignedOut, veloraModAction, veloraConsent;
test.before(async () => { ({ veloraTap, veloraShown, veloraSignedOut, veloraModAction, veloraConsent } = await import('../../../../../../src/page/sites/velora/in-site/feed.js')); });

const WAVE = 'https://assets.velora.tv/emotes/wave/56.webp', SPIN = 'https://assets.velora.tv/emotes/spin/56.webp';
const tick = () => new Promise(r => setTimeout(r, 0));
// its chat page, for a channel, and its emote list's answer
function page(search = '?panels=chat&channel=NightOwl', emotes = { collections: [{ emotes: [{ code: 'Wave', assetVariants: { static2x: WAVE } },
  { code: 'spin', isAnimated: true, assetVariants: { animated2x: SPIN } }, { code: 'bad', assetVariants: { static1x: 'http://x' } }, { assetVariants: {} }, null] }, {}] }) {
  globalThis.location = { search, pathname: '/dashboard/stream/popout' };
  const asked = [];
  globalThis.fetch = async (url, opts) => { asked.push([url, opts]); return { json: async () => emotes }; };
  return asked;
}
const frame = (ev, d, ns = '/chat,') => `42${ns}${JSON.stringify([ev, d])}`;

test('its tap: its chat\'s messages with their emotes, deletions, timeouts, bans, the chat cleared and celebrations; every kind counted', async () => {
  const asked = page();
  const pushed = [], samples = [];
  const heard = veloraTap({ push: x => pushed.push(x), sample: (k, x) => samples.push([k, typeof x]) });
  assert.deepEqual(asked, [['/api/emotes?channel=NightOwl', { credentials: 'include' }]]);
  await tick(); await tick();
  heard(frame('newMessage', { id: 'm1', username: 'Pip', text: 'hi :wave: SPIN! nope', metadata: { big: 1 }, render: {}, nested: { a: { b: { c: { d: 1 } } } }, long: 'x'.repeat(3000) }));
  heard(frame('chat-message', { id: 'm2', message: 'wave' }));
  heard(frame('systemMessage', { id: 'm3', content: 'Pip just became a Friend!', card: { type: 'subscription-celebration', payload: {} } }));
  heard(frame('newMessage', { id: 'm4', variant: 'raid-announcement' }));
  heard(frame('newMessage', { id: 'm5', metadata: { variant: 'announcement' } }));
  heard(frame('newMessage', { text: 'no id' }));
  heard(frame('moderationNotice', { text: 'Slow mode is on' }));
  heard(frame('moderationNotice', { id: 'n1', text: 'A note' }));
  heard(frame('messageDeleted', { messageId: 11 }));
  heard(frame('messageDeleted', {}));
  heard(frame('messageModerated', { messageId: 12, action: 'delete' }));
  heard(frame('messageModerated', { messageId: 13, action: 'pin' }));
  heard(frame('userTimedOut', { userId: 'u1', username: 'Pip', durationSeconds: 60, moderatorUsername: 'Wren' }));
  heard(frame('userBanned', { userId: 'u2', bannedBy: 'Wren' }));
  heard(frame('userTimedOut', { userId: 'u3', timedOutBy: 'Wren' }));
  heard(frame('userBanned', {}));
  heard(frame('chatCleared', { clearedBy: 'Wren' }));
  heard(frame('chatCleared', null));
  heard(frame('voltsCelebration', { id: 'c1', amount: 5, variants: [1] }));
  heard(frame('viewer_count_update', { count: 3 }));
  heard('42' + JSON.stringify(['pollUpdate', {}]));            // (the default namespace)
  heard('4212' + JSON.stringify(['commandResult', {}]));       // (an answer to a question it asked)
  heard(frame('dashboard:update', {}, '/dashboard,'));          // (your own dashboard's, left alone)
  heard('42/chat,[bad json'); heard('42/chat,{"no":1}'); heard('42/chat,[1]'); heard('3'); heard('0{"sid":"x"}');
  assert.deepEqual(pushed[0], { t: 'message', m: { id: 'm1', username: 'Pip', text: 'hi :wave: SPIN! nope', nested: { a: { b: { c: null } } }, long: 'x'.repeat(2000) },
    emotes: { wave: WAVE, SPIN } });
  assert.deepEqual(pushed[1].emotes, { wave: WAVE });
  assert.deepEqual([pushed[2].m.id, pushed[2].emotes], ['m3', {}]);
  assert.deepEqual(pushed.slice(3, 5).map(x => x.m.id), ['m4', 'm5']);
  assert.match(pushed[5].m.id, /^mod-\d+$/);
  assert.deepEqual(pushed[5].m.isSystem, true);
  assert.deepEqual(pushed[6], { t: 'message', m: { id: 'n1', text: 'A note', isSystem: true }, emotes: {} });
  assert.deepEqual(pushed.slice(7), [{ t: 'delete', id: '11' }, { t: 'delete', id: '12' },
    { t: 'timeout', userId: 'u1', login: 'Pip', secs: 60, by: 'Wren' }, { t: 'ban', userId: 'u2', login: '', secs: 0, by: 'Wren' }, { t: 'timeout', userId: 'u3', login: '', secs: 0, by: 'Wren' },
    { t: 'clearall', by: 'Wren' }, { t: 'clearall', by: '' }, { t: 'celebration', kind: 'voltsCelebration', d: { id: 'c1', amount: 5 } }]);
  assert.deepEqual(samples.map(s => s[0]), ['newMessage', 'chat-message', 'systemMessage:subscription-celebration', 'newMessage:raid-announcement', 'newMessage:announcement',
    'newMessage', 'moderationNotice', 'moderationNotice', 'messageDeleted', 'messageDeleted', 'messageModerated', 'messageModerated', 'userTimedOut', 'userBanned', 'userTimedOut',
    'userBanned', 'chatCleared', 'chatCleared', 'voltsCelebration', 'viewer_count_update', 'pollUpdate', 'commandResult']);
  assert.equal(samples[0][1], 'string', 'its frame, as it came');
});

test('its tap without a channel to ask about, and with an emote list it can\'t read', async () => {
  const asked = page('');
  const pushed = [];
  const heard = veloraTap({ push: x => pushed.push(x), sample: () => {} });
  heard(frame('newMessage', { id: 'm1', text: 'wave' }));
  assert.deepEqual([asked.length, pushed[0].emotes], [0, {}]);
  page('?channel=pip', null);
  veloraTap({ push: () => {}, sample: () => {} });
  globalThis.fetch = async () => { throw new Error('offline'); };
  veloraTap({ push: () => {}, sample: () => {} });
  await tick(); await tick();
});

// its chat's rows, each with the message it was drawn from and its pictures
const row = (message, imgs = []) => ({ message, querySelectorAll: () => imgs });
test('the lines it already shows, in the tap\'s shape, with its emotes\' pictures; it waits for them', async () => {
  const circular = {}; circular.self = circular;
  const rows = [row({ id: 'r1', text: 'hi wave', onClick() {}, sharedChat: {}, card: { type: 'clip', payload: { title: 'x' } } },
    [{ src: WAVE, alt: ':wave:' }, { src: 'https://assets.velora.tv/badges/b.webp', alt: 'badge' }, { src: SPIN, alt: '' }, {}]),
  row(null), row({ id: 'r2', text: 'odd', card: circular })];
  let calls = 0;
  globalThis.document = { querySelectorAll: s => { assert.equal(s, '[data-chat-font-scope] > div > *'); return ++calls < 3 ? [] : rows; } };
  const got = await veloraShown({ wait: 2000, propsOf: (el, k) => (assert.equal(k, 'message'), el.message) });
  assert.deepEqual(got, [{ t: 'shown', m: { id: 'r1', text: 'hi wave', card: { type: 'clip', payload: { title: 'x' } } }, emotes: { wave: WAVE } },
    { t: 'shown', m: { id: 'r2', text: 'odd', card: null }, emotes: {} }]);
  globalThis.document = { querySelectorAll: () => [] };
  assert.deepEqual(await veloraShown({ wait: 0, propsOf: () => null }), [], 'none');
});

test('whether its chat shows you signed out: its sign-in page, its box, or neither yet', () => {
  let box = null;
  globalThis.document = { querySelector: s => (assert.equal(s, '[aria-label="Chat message input"]'), box) };
  globalThis.location = { pathname: '/login', search: '?redirect=x' };
  assert.equal(veloraSignedOut(), true);
  globalThis.location = { pathname: '/dashboard/stream/popout', search: '' };
  assert.equal(veloraSignedOut(), null);
  box = {};
  assert.equal(veloraSignedOut(), false);
});

/* ---------- ALL's mod actions ---------- */
// its chat page for a mod action: its rows (each with its message in React's props), its box and its send button
function modPage({ rows = [], box = null, send = null, users = { ok: true, json: async () => ({ id: 'u-owl' }) }, moderate = { ok: true, status: 200 }, token = 'tok' } = {}) {
  globalThis.location = { search: '?channel=nightowl', pathname: '/dashboard/stream/popout' };
  const asked = [];
  globalThis.fetch = async (url, opts) => { asked.push([url, opts]); if (/\/moderate$/.test(url)) return moderate; if (users instanceof Error) throw users; return users; };
  globalThis.localStorage = { getItem: k => (k === 'auth_token' ? token : null) };
  globalThis.MouseEvent = class { constructor(type) { this.type = type; } };
  const typed = [];
  globalThis.document = {
    querySelectorAll: () => rows,
    querySelector: s => (s === '[aria-label="Chat message input"]' ? box : s === 'button[aria-label="Send message"]' ? send : null),
    execCommand: (cmd, ui, value) => { typed.push([cmd, value]); if (cmd === 'insertText' && box) box.innerText = value; }
  };
  return { asked, typed };
}
// a row drawn from a message (its React fiber, the message a level or two up), with its buttons
function chatRow(id, buttons = [], depth = 1) {
  const pressed = [], events = [];
  let fiber = { memoizedProps: { message: { id } } };
  for (let i = 1; i < depth; i++) fiber = { memoizedProps: i === 1 ? null : {}, return: fiber };
  const el = { __reactFiber$abc: fiber, dispatchEvent: e => events.push(e.type),
    querySelectorAll: () => buttons.map(([attr, value]) => ({ getAttribute: a => (a === attr ? value : null), click: () => pressed.push(value) })) };
  return { el, pressed, events };
}
// (its waits made short)
const fast = () => { const real = globalThis.setTimeout; globalThis.setTimeout = fn => real(fn, 0); return () => { globalThis.setTimeout = real; }; };

test('deleting a message: its chat\'s own request, with the login its page keeps', async () => {
  const restore = fast();
  try {
    const { asked } = modPage();
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'done');
    assert.equal(asked[0][0], 'https://api.velora.tv/api/users/nightowl');
    assert.equal(asked[1][0], 'https://api.velora.tv/api/chat/channels/u-owl/moderate');
    assert.deepEqual([asked[1][1].method, asked[1][1].headers.Authorization, JSON.parse(asked[1][1].body)], ['POST', 'Bearer tok', { messageId: 'm1', action: 'delete' }]);
    modPage({ moderate: { ok: false, status: 404 } });
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'no-line', 'it\'s gone');
    // its request refused (its login had run out): the message's own Delete
    const r = chatRow('m1', [['title', 'Reply'], ['title', ' Delete ']], 3);
    modPage({ moderate: { ok: false, status: 401 }, rows: [r.el, chatRow('m2').el, { dispatchEvent() {} }] });
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'done');
    assert.deepEqual([r.pressed, r.events], [[' Delete '], ['mouseover', 'mouseenter']]);
    modPage({ token: null });
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'no-line', 'no login kept, and no line');
    modPage({ users: { ok: false } });
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'no-line');
    modPage({ users: { ok: true, json: async () => ({}) } });
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'no-line');
    modPage({ users: new Error('offline') });
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'failed');
    modPage();
    globalThis.location = { search: '', pathname: '/' };
    assert.equal(await veloraModAction('delete', { id: 'm1' }), 'failed', 'not its chat page');
  } finally { restore(); }
});

test('pinning a message: its own "Pin message"; a line too deep in its page isn\'t one', async () => {
  const restore = fast();
  try {
    const r = chatRow('m1', [['aria-label', 'Pin message']]);
    modPage({ rows: [r.el] });
    assert.equal(await veloraModAction('pin', { id: 'm1' }), 'done');
    assert.deepEqual(r.pressed, ['Pin message']);
    modPage({ rows: [chatRow('m1', [['title', 'Delete']]).el] });
    assert.equal(await veloraModAction('pin', { id: 'm1' }), 'no-button');
    modPage({ rows: [chatRow('m1', [], 7).el] });
    assert.equal(await veloraModAction('pin', { id: 'm1' }), 'no-line');
    modPage();
    assert.equal(await veloraModAction('unban', { id: 'm1' }), 'no-button', 'one it hasn\'t');
  } finally { restore(); }
});

test('timeouts and bans: its commands, typed in its box and sent with its button', async () => {
  const restore = fast();
  try {
    const box = { innerText: '', focus() { this.focused = true; } };
    let clicks = 0;
    const send = { disabled: true, click() { clicks++; box.innerText = ''; } };
    const { typed } = modPage({ box, send });
    const going = veloraModAction('timeout', { name: 'Pip', secs: 59.6 });
    setTimeout(() => { send.disabled = false; }, 0);
    assert.equal(await going, 'done');
    assert.deepEqual(typed, [['selectAll', undefined], ['insertText', '/timeout Pip 60']]);
    assert.deepEqual([box.focused, clicks], [true, 1]);
    const t2 = modPage({ box, send });
    assert.equal(await veloraModAction('timeout', { name: 'Pip' }), 'done');
    assert.equal(t2.typed[1][1], '/timeout Pip 600', 'no length: ten minutes');
    const t3 = modPage({ box, send });
    assert.equal(await veloraModAction('ban', { name: 'Pip', secs: 5 }), 'done');
    assert.equal(t3.typed[1][1], '/ban Pip');
    modPage({ box });
    assert.equal(await veloraModAction('ban', { name: 'Pip' }), 'failed', 'no send button');
    modPage({ box, send: { disabled: true, click() {} } });
    assert.equal(await veloraModAction('ban', { name: 'Pip' }), 'failed', 'its button stays off');
    modPage({ box, send: { disabled: false, click() {} } });
    assert.equal(await veloraModAction('ban', { name: 'Pip' }), 'failed', 'its box kept the command: not sent');
    modPage({ send });
    assert.equal(await veloraModAction('ban', { name: 'Pip' }), 'failed', 'no box');
    modPage({ box, send });
    assert.equal(await veloraModAction('ban', {}), 'failed', 'no name');
  } finally { restore(); }
});

test('its cookie question: "No tracking", pressed as it shows; once a page; it stops watching after a minute', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let card = null, disconnected = 0, watch;
  const pressed = [];
  globalThis.window = {};
  globalThis.MutationObserver = class { constructor(fn) { watch = fn; } observe(el, o) { this.on = [el, o]; } disconnect() { disconnected++; } };
  globalThis.document = { documentElement: {}, querySelector: s => (assert.equal(s, '[role="dialog"][aria-label="Cookie preferences"]'), card) };
  const button = (words, key = 'innerText') => ({ [key]: words, click: () => pressed.push(words) });
  assert.equal(veloraConsent(), true);
  assert.equal(disconnected, 0, 'not there yet');
  card = { querySelectorAll: () => [button('Allow'), button(' No tracking ', 'textContent'), button('No tracking')] };
  watch();
  assert.deepEqual([pressed, disconnected], [[' No tracking '], 1]);
  card = { querySelectorAll: () => [button('Allow')] };
  watch();
  assert.equal(pressed.length, 1);
  t.mock.timers.tick(60000);
  assert.equal(disconnected, 2);
  assert.equal(veloraConsent(), true, 'already answering');
  assert.equal(globalThis.window.__kmvConsent, true);
});
