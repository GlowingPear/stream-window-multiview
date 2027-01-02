// Antislave's chat data as ALL's messages (src/page/sites/antislave/feed.js; what a message is: src/page/chat/feed-parse.js).
// Made up, in the shape its tap hands them over (src/page/sites/antislave/in-site/feed.js), from its chat_messages rows
// and Kick's events (read from its chat 2027-01-01).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');   // (import() of a Windows path needs a file:// URL)
const ROOT = path.join(__dirname, '../../../../..');
const load = async () => {
  globalThis.SmvSites = require(path.join(ROOT, 'src/shared/sites.js'));
  const { antislaveFeed: feed } = await import(pathToFileURL(path.join(ROOT, 'src/page/sites/antislave/feed.js')).href);
  const { feedParse } = await import(pathToFileURL(path.join(ROOT, 'src/page/chat/feed-parse.js')).href);
  return { ...feed, feedParse };
};
// a chat_messages row, as its realtime connection and its chat_history give it
const row = (o = {}) => ({ id: 8897673, source: 'antislave', username: 'PipTheOwl', badges: ['moderator', 'og'], color: '#63E6BE', content: 'hi there',
  kick_id: null, sent_at: '2027-01-01T20:23:41.5+00:00', emotes: null, reply: null, ...o });

test('its own line: the sender, their colour and badges, its row\'s number as its id', async () => {
  const { parse } = await load();
  assert.deepEqual(parse({ t: 'message', r: row(), emotes: {} }), { site: 'antislave', kind: 'message', id: '8897673', t: Date.UTC(2027, 0, 1, 20, 23, 41, 500),
    sender: 'PipTheOwl', login: 'piptheowl', color: '#63E6BE', userId: '', badges: ['mod', 'og'], parts: [{ text: 'hi there' }] });
  assert.equal(parse({ t: 'shown', r: row({ color: 'teal', sent_at: 'x' }) }).color, '', 'only a colour as #rrggbb');
  assert.ok(parse({ t: 'shown', r: row({ sent_at: 'x' }) }).t > 0, 'no time: now');
  assert.deepEqual(parse({ t: 'message', r: row({ badges: ['broadcaster', 'vip', 'subscriber', 'founder', 'verified', 'nope'] }) }).badges, ['host', 'vip', 'sub', 'verified']);
  assert.deepEqual(parse({ t: 'message', r: row({ badges: null }) }).badges, []);
  assert.equal(parse({ t: 'message', r: row({ username: '' }) }), null);
  assert.equal(parse({ t: 'message', r: null }), null);
  assert.equal(parse({ t: 'message', r: row({ id: null }) }), null);
  assert.equal(parse({ t: 'nonsense' }), null);
  assert.equal(parse(null), null);
});

test('a relayed line says where it was said; a Kick line goes by its Kick id (Kick\'s deletions find it)', async () => {
  const { parse } = await load();
  const k = parse({ t: 'message', r: row({ source: 'kick', kick_id: '01a2d2ec-282c-7890-8526-c4b112939f27' }) });
  assert.deepEqual([k.id, k.relay], ['01a2d2ec-282c-7890-8526-c4b112939f27', 'kick']);
  assert.equal(parse({ t: 'message', r: row({ source: 'twitch' }) }).relay, 'twitch');
  assert.equal(parse({ t: 'message', r: row({ source: 'x' }) }).relay, 'x');
  assert.equal('relay' in parse({ t: 'message', r: row() }), false, 'its own line: none');
  assert.equal('relay' in parse({ t: 'message', r: row({ source: 'elsewhere' }) }), false);
});

test('emotes: Kick\'s by their number, its own by the page\'s pictures (else their name), a relayed Twitch line\'s by its list', async () => {
  const { parse, antislaveParts } = await load();
  assert.deepEqual(parse({ t: 'message', r: row({ source: 'kick', content: 'we want some [emote:37234:Prayge] now' }) }).parts,
    [{ text: 'we want some ' }, { emote: 'https://files.kick.com/emotes/37234/fullsize', name: 'Prayge' }, { text: ' now' }]);
  assert.deepEqual(parse({ t: 'message', r: row({ content: 'gg [emote:clappi] [emote:nothere]!' }), emotes: { clappi: 'https://cdn.7tv.app/emote/01ABC/2x.avif' } }).parts,
    [{ text: 'gg ' }, { emote: 'https://cdn.7tv.app/emote/01ABC/2x.avif', name: 'clappi' }, { text: ' nothere!' }]);
  assert.deepEqual(parse({ t: 'message', r: row({ content: '[emote:bad]' }), emotes: { bad: 'javascript:alert(1)' } }).parts, [{ text: 'bad' }], 'only https pictures');
  assert.deepEqual(parse({ t: 'message', r: row({ source: 'twitch', content: 'See you owlClap owlClap! owlClap', emotes: { owlClap: 'emotesv2_95a0904b', bad: 'x y' } }) }).parts,
    [{ text: 'See you ' }, { emote: 'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_95a0904b/default/dark/2.0', name: 'owlClap' }, { text: ' owlClap! ' }, { emote: 'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_95a0904b/default/dark/2.0', name: 'owlClap' }], 'whole words only, as Twitch\'s');
  assert.deepEqual(parse({ t: 'message', r: row({ content: 'owlClap', emotes: { owlClap: '1' } }) }).parts, [{ text: 'owlClap' }], 'its own line: no Twitch list');
  assert.deepEqual(antislaveParts('', {}), []);
  assert.deepEqual(antislaveParts(null), []);
});

test('a reply: who it answers and their words', async () => {
  const { parse } = await load();
  const m = parse({ t: 'message', r: row({ source: 'kick', kick_id: 'k1', reply: { id: 'k0', to: '@NightOwl', text: 'first!' } }) });
  assert.deepEqual(m.reply, { id: 'k0', sender: 'NightOwl', login: 'nightowl', body: 'first!' });
  assert.deepEqual(parse({ t: 'message', r: row({ reply: { to: 'Wren' } }) }).reply, { id: '', sender: 'Wren', login: 'wren', body: '' });
  assert.equal('reply' in parse({ t: 'message', r: row({ reply: { text: 'no one' } }) }), false);
});

test('its pin, one taken down, lines taken down, someone\'s cleared, the whole chat cleared', async () => {
  const { parse } = await load();
  const pin = parse({ t: 'pin', p: { author: 'NightOwl', author_source: 'kick', author_badges: ['broadcaster'], author_color: '#63E6BE', content: '!so pixelpear', pinned_at: '2026-12-25T04:50:35+00:00' } });
  assert.deepEqual([pin.kind, pin.id, pin.msg.sender, pin.msg.badges, pin.msg.relay, pin.msg.parts], ['pin', 'pin-2026-12-25T04:50:35+00:00', 'NightOwl', ['host'], 'kick', [{ text: '!so pixelpear' }]]);
  assert.equal(parse({ t: 'pin', p: { author: 'NightOwl', content: 'mine' } }).msg.relay, undefined, 'said here');
  assert.equal(parse({ t: 'pin', p: { content: 'no one' } }), null);
  assert.equal(parse({ t: 'pin', p: { author: 'x' } }), null);
  assert.equal(parse({ t: 'unpin' }).kind, 'unpin');
  assert.deepEqual(parse({ t: 'hide', id: 'k1' }).target, 'k1');
  assert.equal(parse({ t: 'hide' }), null);
  const c = parse({ t: 'clear', r: { target_kick: 'Pip_The_Owl', cleared_at: '2027-01-01T20:00:00+00:00' } });
  assert.deepEqual([c.kind, c.login, c.t], ['clear', 'pip_the_owl', Date.UTC(2027, 0, 1, 20)]);
  assert.equal(parse({ t: 'clear', r: { target_handle: 'Wren' } }).login, 'wren');
  assert.equal(parse({ t: 'clear', r: { cleared_at: 'x' } }).kind, 'clearall');
  assert.equal(parse({ t: 'clear' }), null);
});

test('Kick\'s own news about its relayed lines: one deleted, a ban or timeout, the chat cleared', async () => {
  const { parse } = await load();
  assert.deepEqual(parse({ t: 'kick', ev: 'MessageDeletedEvent', d: { message: { id: 'k1' } } }).target, 'k1');
  assert.equal(parse({ t: 'kick', ev: 'MessageDeletedEvent', d: {} }), null);
  const ban = parse({ t: 'kick', ev: 'UserBannedEvent', d: { user: { username: 'Pip_The_Owl', slug: 'pip-the-owl' }, permanent: true } });
  assert.deepEqual([ban.kind, ban.login, ban.until], ['clear', 'pip_the_owl', 0]);
  const to = parse({ t: 'kick', ev: 'UserBannedEvent', d: { user: { slug: 'wren' }, duration: 10 } });
  assert.ok(to.until > Date.now() + 9 * 60000, 'a timeout runs out');
  assert.ok(parse({ t: 'kick', ev: 'UserBannedEvent', d: { user: { slug: 'wren' }, permanent: false } }).until > 0);
  assert.equal(parse({ t: 'kick', ev: 'UserBannedEvent', d: { user: {} } }), null);
  assert.equal(parse({ t: 'kick', ev: 'ChatroomClearEvent' }).kind, 'clearall');
  assert.equal(parse({ t: 'kick', ev: 'ChatMessageEvent', d: {} }), null);
});

test('its kinds of events: the ones ALL reads, the ones it leaves out, Kick\'s own', async () => {
  const { known, ignored, ignoredMore, feedParse } = await load();
  assert.ok(known['chat_messages:antislave'] && known['chat_messages:kick'] && known.channel_chat_clears);
  assert.ok(ignored.phx_reply && ignored.presence_state);
  assert.match(ignoredMore('kick:ChatMessageEvent'), /Kick/);
  assert.equal(ignoredMore('something_new'), '');
  assert.deepEqual(feedParse.parseFeed({ s: 'antislave', raw: [{ t: 'message', r: row() }, { t: 'nonsense' }] }).map(m => m.id), ['8897673']);
});

test('its AutoMod\'s holds: a held card by its own id (held-<id>), with the reason its moderators\' view gives; one gone from the list: handled', async () => {
  const { parse } = await load();
  const hold = { id: 41, author: 'PipTheOwl', author_avatar: null, content: 'rude words [emote:clappi]', reason: 'harassment', score: 0.93, created_at: '2027-01-01T20:00:00+00:00' };
  const h = parse({ t: 'held_item', r: hold });
  assert.deepEqual([h.site, h.kind, h.id, h.status, h.why, h.by, h.t], ['antislave', 'held', 'held-41', 'PENDING', 'Harassment', '', Date.parse(hold.created_at)]);
  assert.deepEqual([h.msg.id, h.msg.sender, h.msg.login, h.msg.parts, 'relay' in h.msg], ['held-41', 'PipTheOwl', 'pipthewol'.replace('wol', 'owl'), [{ text: 'rude words clappi' }], false]);
  assert.equal(parse({ t: 'held_item', r: { ...hold, reason: 'held' } }).why, '', 'held for no reason it names');
  assert.equal(parse({ t: 'held_item', r: { ...hold, reason: 'spam-links' } }).why, 'spam-links', 'a reason it adds later: as it says it');
  assert.equal(parse({ t: 'held_item', r: { ...hold, reason: null } }).why, '');
  for (const r of [{ ...hold, id: null }, { ...hold, author: '' }, null]) assert.equal(parse({ t: 'held_item', r }), null);
  const gone = parse({ t: 'held_gone', id: '41' });
  assert.deepEqual([gone.kind, gone.id, gone.status, gone.msg], ['held', 'held-41', 'HANDLED', null]);
  assert.equal(parse({ t: 'held_gone', id: '' }), null);
  assert.equal(parse({ t: 'held_gone' }), null);
});
