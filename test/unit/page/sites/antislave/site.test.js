// Antislave's module (src/page/sites/antislave/site.js): its channel ids, reading its links, its player's and chat's
// addresses, the stream window trimmed to its player, and how its chat is read and sent in. Made-up channels.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');   // (import() of a Windows path needs a file:// URL)
const ROOT = path.join(__dirname, '../../../../..');

let antislave;
test.before(async () => {
  globalThis.SmvSites = require(path.join(ROOT, 'src/shared/sites.js'));   // (the page loads it before its modules)
  ({ antislave } = await import(pathToFileURL(path.join(ROOT, 'src/page/sites/antislave/site.js')).href));
});
// a link as platforms.js hands it over: host without www. or m., and the path's parts
const link = s => { const u = new URL(s); return [u.hostname.replace(/^(www|m)\./, ''), u.pathname.split('/').filter(Boolean), u]; };
const from = s => antislave.fromUrl(...link(s));

test('its entry in the list both sides share: its name, letter, prefix and storage', () => {
  assert.deepEqual([antislave.name, antislave.letter, antislave.prefix, antislave.partition], ['Antislave', 'A', 'as:', 'persist:antislave']);
});

test('channel ids, names and labels', () => {
  assert.equal(antislave.idFor('NightOwl'), 'as:nightowl');
  assert.equal(antislave.idFor('@Pixel_Pear'), 'as:pixel_pear');
  assert.deepEqual([antislave.handle('as:nightowl'), antislave.label('as:nightowl'), antislave.idText('as:nightowl')], ['nightowl', 'nightowl', 'nightowl']);
  assert.deepEqual(antislave.fromText('as:NightOwl'), { channel: 'as:nightowl', only: null });
  assert.deepEqual(antislave.fromText('antislave: @pixel_pear'), { channel: 'as:pixel_pear', only: null });
  assert.equal(antislave.fromText('as:a b'), undefined);
  assert.equal(antislave.fromText('nightowl'), undefined, 'a bare name is Kick\'s');
  assert.equal(antislave.namedBySite, null, 'its names are its ids in other capitals');
});

test('reading a channel from a link: its channel pages, its chat, its overlay chat; its own pages are no channel', () => {
  assert.deepEqual(from('https://www.antislave.com/NightOwl'), { channel: 'as:nightowl', only: null });
  assert.deepEqual(from('https://antislave.com/nightowl/videos'), { channel: 'as:nightowl', only: null });
  assert.deepEqual(from('https://www.antislave.com/popout/Pixel_Pear/chat'), { channel: 'as:pixel_pear', only: null });
  assert.deepEqual(from('https://www.antislave.com/overlay/chat/nightowl'), { channel: 'as:nightowl', only: null });
  for (const s of ['https://www.antislave.com/', 'https://www.antislave.com/browse', 'https://www.antislave.com/Following', 'https://www.antislave.com/popout/songs',
    'https://www.antislave.com/overlay/stream/' + 'a'.repeat(64), 'https://www.antislave.com/a-b', 'https://www.antislave.com/popout/night/chat/x'])
    assert.equal(from(s), null, s);
  assert.equal(from('https://kick.com/nightowl'), undefined, 'another site\'s');
  assert.equal(from('https://notantislave.com/nightowl'), undefined);
});

test('its addresses: the channel page for the stream (no intro), its chat page, the channel page to open', () => {
  assert.equal(antislave.streamUrl('as:nightowl'), 'https://www.antislave.com/nightowl?nointro');
  assert.equal(antislave.chatUrl('as:nightowl'), 'https://www.antislave.com/popout/nightowl/chat');
  assert.equal(antislave.pageUrl('as:nightowl', 'stream'), 'https://www.antislave.com/nightowl');
  assert.equal(antislave.pageUrl('as:nightowl', 'chat'), 'https://www.antislave.com/popout/nightowl/chat');
  assert.equal(antislave.profileUrl('as:nightowl'), 'https://www.antislave.com/nightowl');
  assert.equal(antislave.modUrl('as:nightowl'), null);
  assert.equal(antislave.offlineChat, true, 'its chat is open offline');
});

test('the stream window: its page trimmed to the player (and its offline card), nudged to fit, its intro marked seen', () => {
  assert.match(antislave.playerCss, /\.w-player \.live-player/);
  assert.match(antislave.playerCss, /container-type: normal/, 'what would hold a fixed player inside its part');
  assert.match(antislave.playerCss, /\.w-offair/);
  const store = {}, events = [], timers = [];
  new Function('localStorage', 'window', 'setTimeout', 'Event', antislave.playerFitJs)(
    { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, { dispatchEvent: e => events.push(e.type) }, (fn, t) => { timers.push(t); fn(); }, class { constructor(t){ this.type = t; } });
  assert.ok(store.as_intro_seen);
  assert.deepEqual([events.length, timers], [5, [0, 300, 1000, 2500, 5000]]);
  const broken = () => new Function('localStorage', 'window', 'setTimeout', 'Event', antislave.playerFitJs)({ getItem: () => { throw new Error('no storage'); } }, { dispatchEvent(){} }, () => {}, class {});
  assert.doesNotThrow(broken, 'no storage: still fits');
});

test('its chat: the streamer by name, names in their colour, its box and send button, its cookie question, its emotes', () => {
  assert.equal(antislave.isHost('as:nightowl', 'NightOwl'), true);
  assert.equal(antislave.isHost('as:nightowl', '@nightowl'), true);
  assert.equal(antislave.isHost('as:nightowl', 'pip'), false);
  assert.equal(antislave.isHost('as:nightowl', ''), false);
  assert.deepEqual(antislave.nameStyle({ color: '#63E6BE' }), { color: '#63E6BE' });
  assert.equal(antislave.nameStyle({ color: 'teal' }), null);
  const says = new RegExp(antislave.chatBox.says, 'i');
  assert.ok(says.test('Message NightOwl\'s chat') && says.test('Message NightOwl\'s Kick chat') && says.test('Send a message'));
  assert.ok(!says.test('Sign in to chat') && !says.test('Followers only. Follow to chat'), 'its words saying why you can\'t chat stay');
  assert.deepEqual([antislave.chatBox.box, antislave.send.button, antislave.send.waitEnabled], ['.chat-field .cbx', '.chat-bottom .cb-send', true]);
  assert.match(antislave.cookieJs, /^\(function antislaveConsent\(\)\{/);
  assert.ok(antislave.me.valid.test('Night_Owl') && !antislave.me.valid.test('night owl'));
  assert.equal(antislave.inSite.modAction.name, 'antislaveModAction');
  assert.deepEqual(antislave.chatScroll, { list: '.chat-scroll', resume: null });
  assert.equal(antislave.quality, null, 'its hls.js is out of reach');
  const e = antislave.inSite.emote;
  const img = (cls, inChat = true) => ({ classList: { contains: c => c === cls }, closest: () => (inChat ? {} : null) });
  assert.deepEqual(e.find(img('cht-emote'), new URL('https://files.kick.com/emotes/1/fullsize')), { big: 'https://files.kick.com/emotes/1/fullsize' });
  assert.deepEqual(e.find(img(''), new URL('https://cdn.7tv.app/emote/01H/2x.avif')), { big: 'https://cdn.7tv.app/emote/01H/2x.avif' });
  assert.equal(e.find(img(''), new URL('https://example.com/x.png')), null);
  assert.equal(e.find(img('cht-emote', false), new URL('https://files.kick.com/emotes/1/fullsize')), null, 'only in its chat\'s lines');
  assert.ok(new RegExp(e.pics).test('https://files.kick.com/emotes/1/fullsize'));
});

test('a raid: its page sends you on to the raided channel\'s page; another page isn\'t one', () => {
  const at = s => antislave.raidTarget('stream', new URL(s));
  assert.equal(at('https://www.antislave.com/PixelPear'), 'as:pixelpear');
  assert.equal(at('https://www.antislave.com/popout/pixelpear/chat'), 'as:pixelpear');
  assert.equal(at('https://www.antislave.com/browse'), null);
  assert.equal(at('https://example.com/pixelpear'), null);
});
