// The app starting: last time's windows open again, or (Settings › General › Start with no streams open) none do, and
// channels set to open by themselves open as they're found live. A reload keeps the windows either way.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, windows } = require('./app');
const { openApp } = setup();

const now = Date.now();
const win = (kind, channel, ord) => ({ kind, channel, x: 20 + ord * 420, y: 20, w: 400, h: 260, z: ord + 1, ord });
const LAST = [win('stream', 'quietkoala', 0), win('chat', 'quietkoala', 1), win('stream', 'novalynx', 2)];
// saved settings as an install that had them (only the first time the page loads: a reload keeps what the test changed)
const start = (t, extra = {}) => {
  const set = { intro: JSON.stringify({ done: true, tips: true }), saved: '["quietkoala","novalynx"]', v1: JSON.stringify(LAST), ...extra };
  return openApp(t, { init: `if (window === top && !sessionStorage.getItem('set')){ sessionStorage.setItem('set', '1'); for (const [k, v] of Object.entries(${JSON.stringify(set)})) localStorage.setItem('kickMultiview.' + k, v); }` });
};
const titles = async page => (await windows(page)).map(w => `${w.kind}:${w.title}`);
const ls = (page, k) => page.evaluate(k => localStorage.getItem('kickMultiview.' + k), k);

test('last time\'s windows open again as the app starts; Start with no streams open is off at first', async t => {
  const page = await start(t);
  assert.deepEqual(await titles(page), ['stream:quietkoala', 'chat:quietkoala', 'stream:novalynx']);
  await page.evaluate(() => window.openSettings('general'));
  assert.equal(await page.isChecked('#startEmpty'), false);
  await page.click('label:has(#startEmpty)');
  assert.equal(await ls(page, 'startEmpty'), '1');
  // from the other window, or another computer (Settings › Sync)
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'kickMultiview.startEmpty', oldValue: '1', newValue: null })));
  assert.equal(await page.isChecked('#startEmpty'), false);
});

test('Start with no streams open: nothing from last time opens (it\'s the last session, to reopen), a reload keeps the windows, and a channel set to open by itself opens once it\'s found live', async t => {
  const page = await start(t, { startEmpty: '1', 'streams.v1': JSON.stringify([win('stream', 'pixelbandit', 0)]), autoOpen: '["quietkoala"]' });
  assert.deepEqual(await titles(page), []);
  assert.deepEqual(JSON.parse(await ls(page, 'lastSession')).map(w => w.channel), ['quietkoala', 'quietkoala', 'novalynx'], 'last time\'s windows: the last session');
  assert.equal(await ls(page, 'streams.v1'), '[]', 'the streams window\'s too');
  assert.match(await page.textContent('#empty .es-reopen'), /Reopen last session\s*3 windows/);
  // the live check comes in: the channel set to open by itself opens (it was open last time: not skipped for that)
  await page.evaluate(live => window.smvNotes.liveStatus(live), { quietkoala: { live: true, checked: now }, novalynx: { live: true, checked: now } });
  assert.deepEqual(await titles(page), ['stream:quietkoala', 'chat:quietkoala']);
  // a reload (View › Reload everything) isn't a new start: the windows stay
  await page.reload();
  await page.waitForSelector('#stage .win');
  assert.deepEqual(await titles(page), ['stream:quietkoala', 'chat:quietkoala']);
});

test('Start with no streams open: Reopen last session brings last time\'s windows back', async t => {
  const page = await start(t, { startEmpty: '1' });
  assert.deepEqual(await titles(page), []);
  await page.click('#empty .es-reopen');
  assert.deepEqual(await titles(page), ['stream:quietkoala', 'chat:quietkoala', 'stream:novalynx']);
});

test('Start with no streams open, with nothing open last time: no last session is made up', async t => {
  const page = await start(t, { startEmpty: '1', v1: '[]', lastSession: JSON.stringify([win('stream', 'novalynx', 0)]) });
  assert.deepEqual(await titles(page), []);
  assert.deepEqual(JSON.parse(await ls(page, 'lastSession')).map(w => w.channel), ['novalynx'], 'the one before stays');
});
