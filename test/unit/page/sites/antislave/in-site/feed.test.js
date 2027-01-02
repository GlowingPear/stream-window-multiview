// Antislave's parts of the scripts inside its chat page (src/page/sites/antislave/in-site/feed.js): its tap (what its
// Supabase realtime connection and Kick's bring, passed on a thing at a time), its pin, the lines it already shows, its
// box signed out, ALL's mod actions as its own requests, and its cookie question answered. Its page is faked with what
// each one reads. Made-up people and messages.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');   // (import() of a Windows path needs a file:// URL)
const ROOT = path.join(__dirname, '../../../../../..');

let P;
test.before(async () => { P = await import(pathToFileURL(path.join(ROOT, 'src/page/sites/antislave/in-site/feed.js')).href); });
test.afterEach(() => { for (const k of ['location', 'fetch', 'document', 'window', 'localStorage', 'MutationObserver']) delete globalThis[k]; });

const wait = ms => new Promise(r => setTimeout(r, ms));
// its chat page: where it is, the pictures it shows (img alt -> src), and its REST answers (url part -> rows)
function page({ at = '/popout/NightOwl/chat', imgs = {}, answers = {} } = {}) {
  const asked = [];
  globalThis.location = { pathname: at };
  globalThis.window = {};
  globalThis.document = { querySelectorAll: s => (s === 'img[alt]' ? Object.entries(imgs).map(([alt, src]) => ({ getAttribute: () => alt, src })) : []) };
  globalThis.fetch = async (url, o = {}) => {
    asked.push({ url, o });
    const k = Object.keys(answers).find(p => url.includes(p));
    const a = k ? answers[k] : { status: 404, body: null };
    if (a instanceof Error) throw a;
    return { ok: (a.status || 200) < 300, status: a.status || 200, json: async () => a.body };
  };
  return asked;
}
// Supabase's realtime frames: a table's new row ([join_ref, ref, topic, event, payload]), in its newer and older forms
const change = (table, record, type = 'INSERT') => JSON.stringify([null, null, 'realtime:site-msgs-x', 'postgres_changes', { data: { table, type, record } }]);
const oldForm = (table, record) => JSON.stringify({ topic: 'realtime:x', event: 'postgres_changes', payload: { data: { table, type: 'INSERT', record } } });
const kick = (event, data) => JSON.stringify({ event: 'App\\Events\\' + event, data: JSON.stringify(data), channel: 'chatrooms.1.v2' });
const ROW = { id: 7, source: 'antislave', username: 'Wren', badges: [], color: '#63E6BE', content: 'hi [emote:clappi]', kick_id: null, sent_at: '2027-01-01T20:00:00+00:00' };
const PIN = { author: 'NightOwl', author_source: 'kick', author_badges: ['broadcaster'], author_color: '#63E6BE', content: 'welcome', pinned_at: '2026-12-25T04:50:35+00:00' };

test('its tap: each line (with its emotes\' pictures), a clear, a line taken down, Kick\'s deletions and bans; every kind counted', async () => {
  const asked = page({ imgs: { clappi: 'https://cdn.7tv.app/emote/01ABC/2x.avif', plain: 'data:x' }, answers: { channel_pin: { body: [PIN] } } });
  const pushed = [], samples = [];
  const heard = P.antislaveTap({ push: x => pushed.push(x), sample: k => samples.push(k) });
  heard(change('chat_messages', ROW));
  heard(oldForm('chat_messages', { ...ROW, id: 8, source: 'kick', username: 'Pip', kick_id: 'k8', content: 'plain' }));
  heard(change('chat_messages', { ...ROW, id: 9 }, 'UPDATE'));
  heard(change('channel_chat_clears', { target_kick: 'pip' }));
  heard(change('hidden_messages', { kick_id: 'k8' }));
  heard(change('hidden_messages', { kick_id: 'k8' }, 'DELETE'));
  heard(JSON.stringify([null, '5', 'phoenix', 'phx_reply', { status: 'ok' }]));
  heard(JSON.stringify([null, null, 'realtime:typing-x', 'broadcast', { event: 'typed', payload: {} }]));
  heard(kick('ChatMessageEvent', { id: 'k9' }));
  heard(kick('MessageDeletedEvent', { message: { id: 'k8' } }));
  heard(kick('UserBannedEvent', { user: { username: 'Pip' } }));
  heard(JSON.stringify({ event: 'App\\Events\\ChatroomClearEvent', data: '{bad' }));
  heard(JSON.stringify({ event: 7 })); heard('not json'); heard('null'); heard('[1,2]');
  assert.deepEqual(pushed.map(x => x.t), ['message', 'message', 'clear', 'hide', 'kick', 'kick']);
  assert.deepEqual(pushed[0], { t: 'message', r: ROW, emotes: { clappi: 'https://cdn.7tv.app/emote/01ABC/2x.avif' } });
  assert.deepEqual([pushed[3].id, pushed[4].ev, pushed[4].d, pushed[5].ev], ['k8', 'MessageDeletedEvent', { message: { id: 'k8' } }, 'UserBannedEvent']);
  assert.deepEqual(samples, ['chat_messages:antislave', 'chat_messages:kick', 'chat_messages:antislave', 'channel_chat_clears', 'hidden_messages', 'hidden_messages',
    'phx_reply', 'broadcast:typed', 'kick:ChatMessageEvent', 'kick:MessageDeletedEvent', 'kick:UserBannedEvent', 'kick:ChatroomClearEvent']);
  assert.deepEqual(globalThis.window.__kmvAsSources, { wren: 'antislave', pip: 'kick' }, 'where each person last spoke, for mod actions');
  await wait(600);
  assert.equal(asked.length, 1, 'its pin, asked once as it starts');
  assert.match(asked[0].url, /\/rest\/v1\/channel_pin\?.*channel=ilike\.nightowl$/);
  assert.match(asked[0].o.headers.apikey, /^eyJ/);
  assert.equal(pushed.filter(x => x.t === 'pin').length, 0, 'the pin as ALL starts is pinAgent\'s');
});

test('its tap: an emote its page hasn\'t drawn yet is asked again a moment later', async () => {
  page();
  const pushed = [];
  const heard = P.antislaveTap({ push: x => pushed.push(x), sample: () => {} });
  heard(change('chat_messages', ROW));
  assert.equal(pushed.length, 0);
  globalThis.document.querySelectorAll = () => [{ getAttribute: () => 'clappi', src: 'https://www.antislave.com/assets/clappi.png' }];
  await wait(650);   // (and its pin asked as it started)
  assert.deepEqual(pushed[0].emotes, { clappi: 'https://www.antislave.com/assets/clappi.png' });
});

test('its tap: a change to the pins asks again (once), and only a change is passed on', async () => {
  let rows = [PIN];
  const asked = page();
  globalThis.fetch = async url => { asked.push({ url }); return { json: async () => rows }; };
  const pushed = [];
  const heard = P.antislaveTap({ push: x => pushed.push(x), sample: () => {} });
  await wait(600);
  heard(change('pinned_messages', {})); heard(change('pinned_messages', {}));
  await wait(600);
  assert.equal(asked.length, 2, 'asked once for both');
  assert.equal(pushed.length, 0, 'the same pin');
  rows = [{ ...PIN, content: 'new one', pinned_at: '2027-01-01T00:00:00+00:00' }];
  heard(change('pinned_messages', {}));
  await wait(600);
  rows = [];
  heard(change('pinned_messages', {}));
  await wait(600);
  assert.deepEqual(pushed.map(x => x.t), ['pin', 'unpin']);
  assert.equal(pushed[0].p.content, 'new one');
  globalThis.fetch = async () => { throw new Error('offline'); };
  heard(change('pinned_messages', {}));
  await wait(600);
  assert.equal(pushed.length, 2, 'no answer: nothing');
});

test('its tap off its chat page: no pin to ask about', async () => {
  const asked = page({ at: '/somewhere' });
  P.antislaveTap({ push: () => {}, sample: () => {} });
  await wait(600);
  assert.equal(asked.length, 0);
});

test('its pin as ALL starts, and none', async () => {
  const asked = page({ answers: { channel_pin: { body: [PIN] } } });
  assert.deepEqual(await P.antislavePins('NightOwl'), [{ t: 'pin', p: PIN }]);
  assert.match(asked[0].url, /channel=ilike\.nightowl$/);
  page({ answers: { channel_pin: { body: [] } } });
  assert.equal(await P.antislavePins('nightowl'), null);
  assert.equal(await P.antislavePins(''), null);
});

test('the lines it already shows: its chat_history, with its emotes\' pictures', async () => {
  const asked = page({ imgs: { clappi: 'https://cdn.7tv.app/emote/01ABC/2x.avif' }, answers: { chat_history: { body: [ROW, { ...ROW, id: 8, content: 'x' }, { id: null }, null] } } });
  const r = await P.antislaveShown({ name: 'NightOwl' });
  assert.deepEqual(r.map(x => [x.t, x.r.id, x.emotes]), [['message', 7, { clappi: 'https://cdn.7tv.app/emote/01ABC/2x.avif' }], ['message', 8, {}]]);
  assert.deepEqual([asked[0].o.method, JSON.parse(asked[0].o.body)], ['POST', { p_channel: 'nightowl', p_limit: 100 }]);
  page({ answers: { chat_history: { status: 500 } } });
  assert.deepEqual(await P.antislaveShown({ name: 'nightowl' }), []);
  page({ answers: { chat_history: { body: { not: 'rows' } } } });
  assert.deepEqual(await P.antislaveShown({ name: 'nightowl' }), []);
  assert.deepEqual(await P.antislaveShown({ name: '' }), []);
});

test('signed out: its box says "Sign in to chat"; another word there is signed in; no box, can\'t tell', () => {
  const box = ph => { globalThis.document = { querySelector: () => (ph === undefined ? null : { getAttribute: () => ph }) }; return P.antislaveSignedOut(); };
  assert.equal(box('Sign in to chat'), true);
  assert.equal(box('Message NightOwl\'s chat'), false);
  assert.equal(box(null), false);
  assert.equal(box(undefined), null);
});

test('ALL\'s mod actions: its chat-moderate (where they spoke), hide_message for a Kick line, with your login', async () => {
  const calls = [];
  const login = tok => { globalThis.localStorage = { getItem: () => (tok === undefined ? null : JSON.stringify({ access_token: tok })) }; };
  const answer = (status, body) => { globalThis.fetch = async (url, o) => { calls.push({ url, o, body: JSON.parse(o.body) }); return { ok: status < 300, status, json: async () => body }; }; };
  page(); login('tok'); answer(200, { ok: true });
  globalThis.window.__kmvAsSources = { pip: 'kick' };
  assert.equal(await P.antislaveModAction('timeout', { name: 'Pip', secs: 90 }), 'done');
  assert.deepEqual(calls[0].body, { channel: 'nightowl', target: 'Pip', action: 'timeout', minutes: 2, source: 'kick', reason: null });
  assert.equal(calls[0].url, 'https://api.antislave.com/functions/v1/chat-moderate');
  assert.equal(calls[0].o.headers.Authorization, 'Bearer tok');
  assert.equal(await P.antislaveModAction('ban', { name: '@Wren' }), 'done');
  assert.deepEqual([calls[1].body.target, calls[1].body.minutes, calls[1].body.source], ['Wren', null, 'antislave'], 'someone not heard yet: said here');
  assert.equal(await P.antislaveModAction('timeout', { name: 'Wren' }), 'done');
  assert.equal(calls[2].body.minutes, 10, 'no length: 10 minutes');
  assert.equal(await P.antislaveModAction('delete', { id: '01a2d2ec-282c-7890-8526-c4b112939f27' }), 'done');
  assert.deepEqual([calls[3].url, calls[3].body], ['https://api.antislave.com/rest/v1/rpc/hide_message', { p_channel: 'nightowl', p_kick_id: '01a2d2ec-282c-7890-8526-c4b112939f27' }]);
  assert.equal(await P.antislaveModAction('delete', { id: '8897673' }), 'no-button', 'its own line: not one at a time');
  assert.equal(await P.antislaveModAction('pin', { id: 'x' }), 'no-button');
  assert.equal(await P.antislaveModAction('raid', { id: 'x' }), 'no-button');
  answer(200, { ok: false, error: 'not a moderator' });
  assert.equal(await P.antislaveModAction('ban', { name: 'Wren' }), 'failed');
  assert.equal(await P.antislaveModAction('delete', { id: '01a2d2ec-282c-7890-8526-c4b112939f27' }), 'failed');
  answer(500, null);
  assert.equal(await P.antislaveModAction('ban', { name: 'Wren' }), 'failed');
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await P.antislaveModAction('ban', { name: 'Wren' }), 'failed');
  login(undefined);
  assert.equal(await P.antislaveModAction('ban', { name: 'Wren' }), 'failed', 'signed out');
  globalThis.localStorage = { getItem: () => '{bad' };
  assert.equal(await P.antislaveModAction('ban', { name: 'Wren' }), 'failed');
  page({ at: '/elsewhere' }); login('tok');
  assert.equal(await P.antislaveModAction('ban', { name: 'Wren' }), 'failed', 'not its chat page');
});

test('its cookie question: Decline pressed as it shows, once', () => {
  let watcher, clicked = 0;
  const buttons = [{ innerText: 'Accept', click: () => { clicked += 10; } }];
  globalThis.window = {};
  globalThis.document = { documentElement: {}, querySelectorAll: () => buttons };
  globalThis.MutationObserver = class { constructor(fn){ watcher = fn; this.off = false; } observe(){} disconnect(){ this.off = true; } };
  assert.equal(P.antislaveConsent(), true);
  assert.equal(clicked, 0, 'not there yet');
  buttons.push({ innerText: ' Decline ', click: () => { clicked++; } });
  watcher();
  assert.equal(clicked, 1);
  assert.equal(P.antislaveConsent(), true, 'once a page');
});

test('its AutoMod\'s holds, signed in: its automod_pending (with your login) as the tap starts and every 20 s, each new one passed on, one gone from it since as gone; refused: not asked again', async () => {
  let rows = [{ id: 41, author: 'Pip', content: 'a' }, { id: 42, author: 'Wren', content: 'b' }, null];
  const asked = page({ answers: { channel_pin: { body: [] }, automod_pending: { body: null } } });
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'tok' }) };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => (url.includes('automod_pending') ? (asked.push({ url, o }), { ok: true, status: 200, json: async () => rows }) : realFetch(url, o));
  const realEvery = globalThis.setInterval; let every = null, ms = 0;
  globalThis.setInterval = (fn, t) => { every = fn; ms = t; return 0; };
  const pushed = [];
  let heard;
  try { heard = P.antislaveTap({ push: x => pushed.push(x), sample: () => {} }); } finally { globalThis.setInterval = realEvery; }
  await wait(5);
  const q = asked.find(a => a.url.includes('automod_pending'));
  assert.equal(q.url, 'https://api.antislave.com/rest/v1/rpc/automod_pending');
  assert.deepEqual([JSON.parse(q.o.body), q.o.headers.Authorization, ms], [{ p_channel: 'nightowl' }, 'Bearer tok', 20000]);
  assert.deepEqual(pushed.map(x => x.t + ':' + (x.r ? x.r.id : x.id)), ['held_item:41', 'held_item:42']);
  rows = [{ id: 42, author: 'Wren', content: 'b' }, { id: 43, author: 'Owl', content: 'c' }];
  await every(); 
  assert.deepEqual(pushed.slice(2).map(x => x.t + ':' + (x.r ? x.r.id : x.id)), ['held_item:43', 'held_gone:41'], 'only what changed');
  rows = { message: 'not a moderator' };
  globalThis.fetch = async url => (url.includes('automod_pending') ? { ok: false, status: 403, json: async () => rows } : realFetch(url));
  await every();
  assert.equal(pushed.length, 4, 'refused: nothing');
  heard.stopHeld();
  await wait(600);   // (its pin, asked as it starts)
  // signed out: not asked
  const asked2 = page({ answers: { channel_pin: { body: [] } } });
  globalThis.localStorage = { getItem: () => null };
  globalThis.setInterval = () => 0;
  try { P.antislaveTap({ push: () => assert.fail('nothing'), sample: () => {} }); } finally { globalThis.setInterval = realEvery; }
  await wait(600);
  assert.equal(asked2.some(a => a.url.includes('automod_pending')), false);
  // an answer it can't read, or none: left for the next time
  page({ answers: { channel_pin: { body: [] }, automod_pending: new Error('offline') } });
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'tok' }) };
  globalThis.setInterval = () => 0;
  try { P.antislaveTap({ push: () => assert.fail('nothing'), sample: () => {} }); } finally { globalThis.setInterval = realEvery; }
  await wait(600);
});

test('one of its AutoMod\'s holds allowed or denied, as its moderators\' view does it (automod_decide, with your login); handled already; refused; signed out', async () => {
  const asked = page({ answers: { automod_decide: { body: { ok: true } } } });
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'tok' }) };
  assert.equal(await P.antislaveHeldDecide('allow', 'held-41'), 'done');
  assert.deepEqual([asked[0].url, asked[0].o.headers.Authorization, JSON.parse(asked[0].o.body)], ['https://api.antislave.com/rest/v1/rpc/automod_decide', 'Bearer tok', { p_id: 41, p_allow: true }]);
  assert.equal(await P.antislaveHeldDecide('deny', 'held-3f2a'), 'done');
  assert.deepEqual(JSON.parse(asked[1].o.body), { p_id: '3f2a', p_allow: false }, 'an id that isn\'t a number: as it is');
  page({ answers: { automod_decide: { body: { ok: false, reason: 'already decided' } } } });
  globalThis.localStorage = { getItem: () => JSON.stringify({ access_token: 'tok' }) };
  assert.equal(await P.antislaveHeldDecide('allow', 'held-41'), 'gone');
  page({ answers: { automod_decide: { body: { ok: false, reason: 'not a moderator' } } } });
  assert.equal(await P.antislaveHeldDecide('allow', 'held-41'), 'failed');
  page({ answers: { automod_decide: { status: 500, body: null } } });
  assert.equal(await P.antislaveHeldDecide('allow', 'held-41'), 'failed');
  page({ answers: { automod_decide: new Error('offline') } });
  assert.equal(await P.antislaveHeldDecide('allow', 'held-41'), 'failed');
  assert.equal(await P.antislaveHeldDecide('ban', 'held-41'), 'failed');
  assert.equal(await P.antislaveHeldDecide('allow', ''), 'failed');
  globalThis.localStorage = { getItem: () => null };
  assert.equal(await P.antislaveHeldDecide('allow', 'held-41'), 'failed', 'signed out');
});
