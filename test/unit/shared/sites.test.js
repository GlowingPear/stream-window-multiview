// The list of sites both sides share (src/shared/sites.js): channel ids, their sites, names, hosts; and a made-up
// site of its own, to show the list's helpers take one with nothing else changed.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../../src/shared/sites.js');

// A made-up site: its own prefix, a channel id shape, hosts and a sign-in page of its own
const PEARSTREAM = { id: 'pearstream', name: 'Pearstream', letter: 'P', prefix: 'ps:', partition: 'persist:pearstream', hosts: ['pearstream.example'],
  signIn: ['login.pear.example'], home: 'https://pearstream.example/', ids: [/^ps:[a-z0-9]{2,20}$/], video: null, keepCase: null };

test('the seven sites, in order, each with what both sides read', () => {
  assert.deepEqual(S.IDS, ['kick', 'twitch', 'youtube', 'rumble', 'velora', 'antislave', 'beam']);
  assert.equal(S.DEFAULT, 'kick');
  for (const s of S.SITES) {
    assert.equal(S.byId[s.id], s);
    for (const k of ['name', 'letter', 'prefix', 'partition', 'home']) assert.equal(typeof s[k], 'string', `${s.id}.${k}`);
    for (const k of ['hosts', 'signIn', 'ids']) assert.ok(Array.isArray(s[k]), `${s.id}.${k}`);
    assert.ok('video' in s && 'keepCase' in s && 'kinds' in s, `${s.id}: video, keepCase and kinds (null for none)`);
    assert.match(s.partition, /^persist:/);
    assert.match(s.home, /^https:\/\/.+\/$/);
  }
  assert.equal(new Set(S.SITES.map(s => s.letter)).size, S.SITES.length, 'each site has a letter of its own');
  assert.equal(new Set(S.SITES.map(s => s.prefix)).size, S.SITES.length, 'each site has a prefix of its own');
});

test('the sites that start switched off (Settings › Sites): Rumble and the three newest; Rumble started on before (an install that uses it keeps it)', () => {
  assert.deepEqual(S.SITES.filter(s => s.off).map(s => s.id), ['rumble', 'velora', 'antislave', 'beam']);
  assert.deepEqual(S.SITES.filter(s => s.wasOn).map(s => s.id), ['rumble']);
});

test('Velora, Antislave and Beam ids; Beam\'s channels without a name are at their uuid, older ones at beamstreamgg/<uuid>', () => {
  assert.deepEqual(['ve:lefty', 'VE:LeftY', 'as:cashmeow', 'bm:adatudegames', 'bm:43ed456f-ad7c-4f6a-b34c-eea009462fda', 'bm:g:9d7521b1-b1e7-4cb2-8d60-d13a420ddf41'].map(S.siteOf),
    ['velora', 'velora', 'antislave', 'beam', 'beam', 'beam']);
  for (const ch of ['ve:lefty', 've:the.cat_ranch', 'as:cashmeow', 'as:d0peb0i', 'bm:adatudegames', 'bm:43ed456f-ad7c-4f6a-b34c-eea009462fda', 'bm:g:9d7521b1-b1e7-4cb2-8d60-d13a420ddf41'])
    assert.equal(S.validCh(ch), true, ch);
  for (const ch of ['ve:', 've:LeftY', 'as:', 'as:a.b', 'bm:', 'bm:g:', 'bm:g:notauuid', 'bm:a/b', 'bm:constructor']) assert.equal(S.validCh(ch), false, ch);
  assert.equal(S.normCh('BM:AdatudeGames'), 'bm:adatudegames');
  assert.deepEqual(['ve:lefty', 'as:cashmeow', 'bm:adatudegames', 'bm:g:9d7521b1-b1e7-4cb2-8d60-d13a420ddf41'].map(S.bare),
    ['lefty', 'cashmeow', 'adatudegames', '9d7521b1-b1e7-4cb2-8d60-d13a420ddf41'], 'Beam\'s kind of channel isn\'t part of its name');
  assert.deepEqual(['www.velora.tv', 'api.antislave.com', 'beamstream.gg'].map(h => S.siteOfHost(h).id), ['velora', 'antislave', 'beam']);
});

test('a channel\'s site from its prefix (in any case); a bare name is Kick\'s; nothing is no site', () => {
  assert.deepEqual(['pixelpear', 'tw:alpha', 'TW:Alpha', 'yt:@lofi', 'yt:c:UCx', 'yt:v:abc', 'ru:nightowl', 'RU:U:Pip', 'ru:v:v35waq4'].map(S.siteOf),
    ['kick', 'twitch', 'twitch', 'youtube', 'youtube', 'youtube', 'rumble', 'rumble', 'rumble']);
  assert.equal(S.siteOf(''), '');
  assert.equal(S.siteOf(null), '');
});

test('ids as they\'re kept: lower case, but YouTube\'s video and channel ids keep their case', () => {
  assert.equal(S.normCh('  PixelPear '), 'pixelpear');
  assert.equal(S.normCh('TW:Alpha'), 'tw:alpha');
  assert.equal(S.normCh('YT:@LoFi'), 'yt:@lofi');
  assert.equal(S.normCh('YT:C:UCAbCdEf'), 'yt:c:UCAbCdEf');
  assert.equal(S.normCh('yt:V:AbCdEfGhIjK'), 'yt:v:AbCdEfGhIjK');
  assert.equal(S.normCh(null), '');
});

test('valid channel ids; names an object already has never are (they\'re keys in the saved lists)', () => {
  for (const ch of ['pixelpear', 'pixel_pear-2', 'PixelPear', 'tw:alpha_1', 'yt:@lo.fi-x', 'yt:c:UCabcdefghijkl', 'yt:v:abcdefghijk', 'ru:night.owl-2', 'ru:c-297201', 'ru:u:pip_x', 'ru:v:v35waq4']) assert.equal(S.validCh(ch), true, ch);
  for (const ch of ['ru:', 'ru:Night', 'ru:u:', 'ru:v:35waq4', 'ru:v:v', 'ru:a b', 'ru:constructor']) assert.equal(S.validCh(ch), false, ch);
  for (const ch of ['', 'a b', 'tw:', 'tw:Alpha', 'tw:a-b', 'yt:lofi', 'yt:c:x', 'yt:v:short', 'x'.repeat(41), '__proto__', 'tw:constructor', 'yt:@tostring', 7, null])
    assert.equal(S.validCh(ch), false, String(ch));
});

test('a channel\'s name on its site, and whether it\'s one video', () => {
  assert.deepEqual(['pixelpear', 'tw:alpha', 'yt:@lofi', 'yt:c:UCabc', 'yt:v:abc', ''].map(S.bare), ['pixelpear', 'alpha', '@lofi', 'UCabc', 'abc', '']);
  assert.deepEqual(['ru:nightowl', 'ru:u:pip', 'ru:v:v35waq4', 'ru:c-297201'].map(S.bare), ['nightowl', 'pip', 'v35waq4', 'c-297201'], 'Rumble\'s kind of channel isn\'t part of its name');
  assert.deepEqual(['yt:v:abcdefghijk', 'yt:@lofi', 'tw:alpha', 'pixelpear', '', 'ru:v:v35waq4', 'ru:nightowl'].map(S.isVideo), [true, false, false, false, false, true, false]);
});

test('the site a web address is on: its pages, and (unless left out) the sign-in pages it sends you to', () => {
  assert.equal(S.siteOfHost('kick.com').id, 'kick');
  assert.equal(S.siteOfHost('www.Twitch.tv').id, 'twitch');
  assert.equal(S.siteOfHost('youtu.be').id, 'youtube');
  assert.equal(S.siteOfHost('rumble.com').id, 'rumble');
  assert.equal(S.siteOfHost('accounts.google.com').id, 'youtube');
  assert.equal(S.siteOfHost('accounts.google.com', { signIn: false }), null);
  assert.equal(S.siteOfHost('notkick.com'), null);
  assert.equal(S.siteOfHost('kick.com.evil.example'), null);
  assert.equal(S.siteOfHost(''), null);
});

test('a site of its own: added to the list, every helper takes it, and the others are as they were', () => {
  const T = S.make([...S.SITES, PEARSTREAM], 'kick');
  assert.deepEqual(T.IDS, [...S.IDS, 'pearstream']);
  assert.equal(T.siteOf('ps:pip'), 'pearstream');
  assert.equal(T.siteOf('PS:Pip'), 'pearstream');
  assert.equal(T.normCh('PS:Pip'), 'ps:pip');
  assert.equal(T.validCh('ps:pip'), true);
  assert.equal(T.validCh('ps:p'), false);
  assert.equal(T.bare('ps:pip'), 'pip');
  assert.equal(T.isVideo('ps:pip'), false);
  assert.equal(T.siteOfHost('www.pearstream.example').id, 'pearstream');
  assert.equal(T.siteOfHost('login.pear.example').id, 'pearstream');
  for (const ch of ['pixelpear', 'tw:alpha', 'yt:@lofi', 'yt:c:UCabcdefghijkl']) {
    assert.equal(T.siteOf(ch), S.siteOf(ch), ch);
    assert.equal(T.validCh(ch), S.validCh(ch), ch);
  }
  // a prefix that starts like another's: the longer one wins
  const U = S.make([...S.SITES, { ...PEARSTREAM, id: 'ytx', prefix: 'ytx:', ids: [/^ytx:[a-z]+$/] }], 'kick');
  assert.equal(U.siteOf('ytx:pip'), 'ytx');
  assert.equal(U.siteOf('yt:@pip'), 'youtube');
});
