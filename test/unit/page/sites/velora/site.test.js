// Velora's module (src/page/sites/velora/site.js): its channel ids, reading its links, its stream's and chat's
// addresses, raids, and how its chat is read and sent in. Made-up channels.
const test = require('node:test');
const assert = require('node:assert/strict');

let velora;
test.before(async () => {
  globalThis.SmvSites = require('../../../../../src/shared/sites.js');   // (the page loads it before its modules)
  ({ velora } = await import('../../../../../src/page/sites/velora/site.js'));
});
// a link as platforms.js hands it over: host without www. or m., and the path's parts
const link = s => { const u = new URL(s); return [u.hostname.replace(/^(www|m)\./, ''), u.pathname.split('/').filter(Boolean), u]; };
const from = s => velora.fromUrl(...link(s));

test('its entry in the list both sides share: its prefix and storage', () => {
  assert.deepEqual([velora.id, velora.prefix, velora.partition], ['velora', 've:', 'persist:velora']);
});

test('channel ids, names and labels', () => {
  assert.equal(velora.idFor('NightOwl'), 've:nightowl');
  assert.equal(velora.idFor('@night.owl'), 've:night.owl');
  assert.deepEqual([velora.handle('ve:nightowl'), velora.label('ve:nightowl')], ['nightowl', 'nightowl']);
  assert.deepEqual(velora.fromText('ve:NightOwl'), { channel: 've:nightowl', only: null });
  assert.deepEqual(velora.fromText('velora: @pip-x'), { channel: 've:pip-x', only: null });
  assert.equal(velora.fromText('nightowl'), undefined, 'a bare name isn\'t its');
  assert.equal(velora.videoId('ve:nightowl'), null);
  assert.equal(velora.isHost('ve:nightowl', 'NightOwl'), true);
  assert.equal(velora.isHost('ve:nightowl', 'pip'), false);
  assert.equal(velora.isHost('ve:nightowl', ''), false);
});

test('reading a channel from a link: its channel page, its player, its embedded chat, its chat\'s pop-out; its other pages aren\'t one', () => {
  assert.deepEqual(from('https://www.velora.tv/NightOwl'), { channel: 've:nightowl', only: null });
  assert.deepEqual(from('https://velora.tv/embed/NightOwl'), { channel: 've:nightowl', only: null });
  assert.deepEqual(from('https://www.velora.tv/embed/pip/chat'), { channel: 've:pip', only: 'chat' });
  assert.equal(from('https://www.velora.tv/embed/pip/other'), null);
  assert.deepEqual(from('https://www.velora.tv/dashboard/stream/popout?panels=chat&channel=Pip'), { channel: 've:pip', only: 'chat' });
  assert.equal(from('https://www.velora.tv/dashboard/stream/popout?panels=chat'), null);
  assert.equal(from('https://www.velora.tv/dashboard/stream'), null);
  assert.equal(from('https://www.velora.tv/browse'), null);
  assert.equal(from('https://www.velora.tv/bad%20name'), null);
  assert.equal(from('https://www.velora.tv/'), null);
  assert.equal(from('https://api.velora.tv/a/b'), null);
  assert.equal(velora.fromUrl('velora.tv', ['dashboard', 'stream', 'popout']), null, 'no address to read');
  assert.equal(from('https://example.com/pip'), undefined, 'another site\'s');
});

test('its addresses: the channel page for the stream and its profile, its chat\'s pop-out for the chat', () => {
  assert.equal(velora.streamUrl('ve:night.owl'), 'https://www.velora.tv/night.owl');
  assert.equal(velora.chatUrl('ve:pip'), 'https://www.velora.tv/dashboard/stream/popout?panels=chat&layout=vertical&channel=pip');
  assert.equal(velora.pageUrl('ve:pip', 'chat'), velora.chatUrl('ve:pip'));
  assert.equal(velora.pageUrl('ve:pip', 'stream'), 'https://www.velora.tv/pip');
  assert.equal(velora.profileUrl('ve:pip'), 'https://www.velora.tv/pip');
  assert.equal(velora.modUrl('ve:pip'), null);
});

test('a raid goes on to the raided channel\'s page', () => {
  assert.equal(velora.raidTarget('stream', new URL('https://www.velora.tv/Pip')), 've:pip');
  assert.equal(velora.raidTarget('stream', new URL('https://www.velora.tv/browse')), null);
  assert.equal(velora.raidTarget('stream', new URL('https://www.velora.tv/a/b')), null);
  assert.equal(velora.raidTarget('stream', new URL('https://example.com/pip')), null);
});

test('its page trimmed to its player, its chat page, and how its chat is sent in', () => {
  assert.match(velora.playerCss, /\[data-player-card\] \{ visibility: visible/);
  assert.match(velora.playerFitJs, /dispatchEvent\(new Event\('resize'\)\)/);
  assert.match(velora.chatCss, /data-chat-font-root/);
  assert.equal(velora.chatScroll.list, '[data-chat-font-scope]');
  assert.deepEqual([velora.send.button, velora.send.waitEnabled], ['button[aria-label="Send message"]', true]);
  assert.ok(new RegExp(velora.chatBox.says, 'i').test('Send a message...'));
  assert.match(velora.cookieJs, /^\(function veloraConsent/);
  assert.deepEqual(velora.nameStyle({ color: '#aabbcc' }), { color: '#aabbcc' });
  assert.equal(velora.nameStyle({ color: 'red' }), null);
  assert.equal(velora.nameStyle({}), null);
  const mention = new RegExp('@pip' + velora.mentionEnd, 'u');
  assert.deepEqual(['@pip hi', '@pip-x', '@pip.', '@pip.x'].map(s => mention.test(s)), [true, false, true, false]);
  assert.ok(velora.me.valid.test('Night.Owl'));
});

test('its emotes in its chat\'s rows: their bigger picture', () => {
  const { find, pics } = velora.inSite.emote;
  assert.deepEqual(find(null, new URL('https://assets.velora.tv/emotes/abc/28.webp')), { big: 'https://assets.velora.tv/emotes/abc/112.webp' });
  assert.deepEqual(find(null, new URL('https://assets.velora.tv/emotes/abc/56.webp')), { big: 'https://assets.velora.tv/emotes/abc/112.webp' });
  assert.equal(find(null, new URL('https://assets.velora.tv/badges/x.webp')), null);
  assert.equal(find(null, new URL('https://example.com/emotes/x.webp')), null);
  assert.ok(new RegExp(pics).test('https://assets.velora.tv/emotes/abc/28.webp'));
});
