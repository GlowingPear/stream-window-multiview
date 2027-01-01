// Beam's module (src/page/sites/beam/site.js): its channel ids (a name, a uuid, an older beamstreamgg/<uuid>), reading
// its links, its player's and chat's addresses, and how its chat is read and sent in. Made-up channels.
const test = require('node:test');
const assert = require('node:assert/strict');

let beam;
test.before(async () => {
  globalThis.SmvSites = require('../../../../../src/shared/sites.js');   // (the page loads it before its modules)
  ({ beam } = await import('../../../../../src/page/sites/beam/site.js'));
});
// a link as platforms.js hands it over: host without www. or m., and the path's parts
const link = s => { const u = new URL(s); return [u.hostname.replace(/^(www|m)\./, ''), u.pathname.split('/').filter(Boolean), u]; };
const from = s => beam.fromUrl(...link(s));
const UUID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', OLD = '9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f';

test('its entry in the list both sides share: its name, letter, prefix and storage', () => {
  assert.deepEqual([beam.name, beam.letter, beam.prefix, beam.partition], ['Beam', 'B', 'bm:', 'persist:beam']);
});

test('channel ids, names and labels: a name, a uuid (named by Beam), an older beamstreamgg/<uuid>', () => {
  assert.equal(beam.idFor('NightOwl'), 'bm:nightowl');
  assert.equal(beam.idFor('@nightowl'), 'bm:nightowl');
  const chs = ['bm:nightowl', 'bm:' + UUID, 'bm:g:' + OLD];
  assert.deepEqual(chs.map(beam.handle), ['nightowl', UUID, OLD]);
  assert.deepEqual(chs.map(beam.label), ['nightowl', 'Beam channel', 'Beam channel'], 'a uuid isn\'t a name: "Beam channel" until Beam says');
  assert.deepEqual(chs.map(beam.namedBySite), [false, true, true]);
  assert.deepEqual(chs.map(beam.idText), ['nightowl', 'Channel · 0a1b2c3d', 'Channel · 9f8e7d6c']);
});

test('its short form: "bm:name", "beam:name", a uuid, beamstreamgg/<uuid>; anything else isn\'t its', () => {
  assert.deepEqual(beam.fromText('bm:NightOwl'), { channel: 'bm:nightowl', only: null });
  assert.deepEqual(beam.fromText('beam: @nightowl'), { channel: 'bm:nightowl', only: null });
  assert.deepEqual(beam.fromText('bm:' + UUID.toUpperCase()), { channel: 'bm:' + UUID, only: null });
  assert.deepEqual(beam.fromText('beam:beamstreamgg/' + OLD), { channel: 'bm:g:' + OLD, only: null });
  assert.equal(beam.fromText('nightowl'), undefined, 'a bare name is Kick\'s');
  assert.equal(beam.fromText('bm:store'), undefined, 'one of its own pages');
  assert.equal(beam.fromText('bm:night owl'), undefined);
});

test('reading a channel from a link: every form of its channels and their chat, player, profile and videos pages', () => {
  assert.deepEqual(from('https://beamstream.gg/NightOwl'), { channel: 'bm:nightowl', only: null });
  assert.deepEqual(from('https://www.beamstream.gg/nightowl/'), { channel: 'bm:nightowl', only: null });
  assert.deepEqual(from('https://beamstream.gg/nightowl/chat'), { channel: 'bm:nightowl', only: 'chat' });
  assert.deepEqual(from('https://beamstream.gg/nightowl/obs-chat'), { channel: 'bm:nightowl', only: 'chat' });
  for (const page of ['embed', 'profile', 'videos', 'embed/abc123']) assert.deepEqual(from('https://beamstream.gg/nightowl/' + page), { channel: 'bm:nightowl', only: null }, page);
  assert.deepEqual(from(`https://beamstream.gg/${UUID}/embed`), { channel: 'bm:' + UUID, only: null });
  assert.deepEqual(from(`https://beamstream.gg/beamstreamgg%2F${OLD}`), { channel: 'bm:g:' + OLD, only: null });
  assert.deepEqual(from(`https://beamstream.gg/beamstreamgg%2f${OLD.toUpperCase()}/chat`), { channel: 'bm:g:' + OLD, only: 'chat' });
  assert.deepEqual(from(`https://beamstream.gg/beamstreamgg/${OLD}/videos`), { channel: 'bm:g:' + OLD, only: null }, 'its plain-slash form too');
  assert.equal(from('https://beamstream.gg/beamstreamgg/not-a-uuid'), null);
  assert.equal(from('https://beamstream.gg/beamstreamgg%2F%E0%A4%A'), null, 'an address that won\'t decode');
});

test('its own pages aren\'t channels; another site\'s links aren\'t its', () => {
  for (const s of ['https://beamstream.gg/', 'https://beamstream.gg/store/items', 'https://beamstream.gg/studio', 'https://beamstream.gg/login', 'https://beamstream.gg/join',
    'https://beamstream.gg/moderator/x', 'https://beamstream.gg/what-is-beam/faq', 'https://beamstream.gg/legal/terms', 'https://beamstream.gg/invite/ABC123',
    'https://beamstream.gg/settings/profile', 'https://beamstream.gg/roadmap/x', 'https://beamstream.gg/whispers/1', 'https://beamstream.gg/ko/x',
    'https://beamstream.gg/clip/abc/embed', 'https://beamstream.gg/game/grounded-2', 'https://beamstream.gg/category/music', 'https://beamstream.gg/nightowl/settings',
    'https://beamstream.gg/night.owl', 'https://content.beamstream.gg/avatars/x-large.jpeg']) assert.equal(from(s), null, s);
  assert.equal(from('https://kick.com/nightowl'), undefined, 'another site\'s');
  assert.equal(from('https://notbeamstream.gg/nightowl'), undefined);
});

test('its player and chat pages, and where "Open in the browser" goes', () => {
  assert.equal(beam.streamUrl('bm:nightowl'), 'https://beamstream.gg/nightowl/embed');
  assert.equal(beam.chatUrl('bm:' + UUID), `https://beamstream.gg/${UUID}/chat`);
  assert.equal(beam.streamUrl('bm:g:' + OLD), `https://beamstream.gg/beamstreamgg%2F${OLD}/embed`, 'its API and pages take it with its slash as %2F');
  assert.equal(beam.pageUrl('bm:nightowl', 'chat'), 'https://beamstream.gg/nightowl/chat');
  assert.equal(beam.pageUrl('bm:g:' + OLD, 'stream'), `https://beamstream.gg/beamstreamgg%2F${OLD}`);
  assert.equal(beam.profileUrl('bm:nightowl'), 'https://beamstream.gg/nightowl');
  assert.equal(beam.modUrl('bm:nightowl'), null);
});

test('its chat: the streamer by their name, names in their own colour, its box (sent with Enter), its emote card', () => {
  assert.equal(beam.isHost('bm:nightowl', 'NightOwl'), true);
  assert.equal(beam.isHost('bm:nightowl', 'pip'), false);
  assert.equal(beam.isHost('bm:' + UUID, UUID), false, 'a uuid isn\'t a name');
  assert.equal(beam.isHost('bm:nightowl', ''), false);
  assert.deepEqual(beam.nameStyle({ color: '#e80808' }), { color: '#e80808' });
  assert.equal(beam.nameStyle({ color: 'red' }), null);
  assert.match('Chat...', new RegExp(beam.chatBox.says, 'i'));
  assert.doesNotMatch('Followers only', new RegExp(beam.chatBox.says, 'i'));
  assert.deepEqual([beam.chatBox.attrs, beam.send.button], [['data-placeholder'], null]);
  assert.ok(beam.me.valid.test('Night_Owl') && !beam.me.valid.test('a'));
  assert.equal(typeof beam.feed.parse, 'function', 'its reader');
  assert.deepEqual([beam.mentions, beam.spamAlerts, beam.feedReaders, beam.offlineChat], [true, true, true, true]);
  const e = beam.inSite.emote;
  assert.deepEqual(e.find({}, new URL('https://content.beamstream.gg/emotes/abc.webp')), { big: 'https://content.beamstream.gg/emotes/abc.webp' });
  assert.equal(e.find({}, new URL('https://content.beamstream.gg/avatars/a-large.jpeg')), null, 'someone\'s picture');
  assert.equal(e.find({}, new URL('https://img-proxy.beamstream.gg/v1/a/k/x/y')), null, 'another site\'s emote, through its proxy');
  assert.match('https://img-proxy.beamstream.gg/v1/a/k/x', new RegExp('^https:\\/\\/(' + e.pics + ')'));
  assert.deepEqual(beam.colors, { dot: '#0196dc', brand: '#0196dc' });
});

test('a raid: its player or chat going on to another channel\'s; nothing else is one', () => {
  const at = (kind, s) => beam.raidTarget(kind, new URL(s));
  assert.equal(at('stream', 'https://beamstream.gg/Pip/embed'), 'bm:pip');
  assert.equal(at('chat', `https://beamstream.gg/beamstreamgg%2F${OLD}/chat`), 'bm:g:' + OLD);
  assert.equal(at('chat', 'https://beamstream.gg/pip/embed'), null, 'a chat window going to a player');
  assert.equal(at('stream', 'https://beamstream.gg/pip'), null);
  assert.equal(at('stream', 'https://beamstream.gg/store/embed'), null);
  assert.equal(at('stream', 'https://example.com/pip/embed'), null);
});
