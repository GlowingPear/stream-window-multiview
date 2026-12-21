// The Channels panel's line under its title, and the Channels button's live count, in the desktop app: who's live and
// how long ago that was checked, or, when the live checks haven't answered for 10 minutes, that it's from then.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, midday } = require('../../app');
const { openApp } = setup();

const NAMES = ['pixelbandit', 'novalynx', 'quietkoala', 'tw:nightowlgames'];
// A desktop app's window.kmv that answers the live checks with nothing yet
function init(names){
  localStorage.setItem('kickMultiview.saved', JSON.stringify(names));
  const api = { desktop: true, platform: 'darwin', watchLive: () => {}, liveSnapshot: () => Promise.resolve({}) };
  const fn = () => Promise.resolve(undefined);
  window.kmv = new Proxy(api, { get: (t, k) => k in t ? t[k] : (typeof k === 'string' && /^on[A-Z]/.test(k) ? () => () => {} : fn) });
}
// The live checks' answer: the first `live` channels live, all checked `ago` minutes before now
const status = (page, live, ago) => page.evaluate(([names, live, ago]) => {
  const at = Date.now() - ago * 60e3;
  smvNotes.liveStatus(Object.fromEntries(names.map((c, i) => [c, { live: i < live, name: c, checked: at }])));
}, [NAMES, live, ago]);
const line = page => page.textContent('#liveStatus');
const badge = page => page.locator('#savedBtn .sv-badge');

test('Channels: live now and when it was checked, while the checks answer', async t => {
  const page = await openApp(t, { init: `(${init})(${JSON.stringify(NAMES)})`, clock: midday() });
  await page.click('#savedBtn');
  assert.equal(await line(page), 'Checking who is live…');
  await status(page, 2, 3);
  assert.equal(await line(page), '2 live now · checked 3 min ago');
  assert.equal(await page.$eval('#liveStatus', e => e.classList.contains('stale')), false);
  assert.equal(await badge(page).getAttribute('title'), '2 saved channels live now');
  assert.equal(await badge(page).evaluate(b => b.classList.contains('stale')), false);
  await status(page, 0, 0);
  assert.equal(await line(page), 'Nobody live right now · checked <1 min ago');
});

test('Channels: after 10 minutes without an answer, the line says since when, and the count is dimmed', async t => {
  const page = await openApp(t, { init: `(${init})(${JSON.stringify(NAMES)})`, clock: midday() });
  const at = await page.evaluate(() => new Date(Date.now() - 285 * 60e3).toLocaleString([], { hour: '2-digit', minute: '2-digit' }));
  await page.click('#savedBtn');
  await status(page, 3, 285);
  assert.equal(await line(page), `Couldn't check since ${at} · 3 were live then`);
  assert.equal(await page.$eval('#liveStatus', e => e.classList.contains('stale')), true, 'in red');
  assert.equal(await badge(page).textContent(), '3');
  assert.equal(await badge(page).getAttribute('title'), `3 saved channels were live at ${at}: no answer from the live checks since`);
  assert.equal(await badge(page).evaluate(b => b.classList.contains('stale')), true);
  await status(page, 1, 11);
  assert.match(await line(page), /^Couldn't check since .+ · 1 was live then$/);
  assert.match(await badge(page).getAttribute('title'), /^1 saved channel was live at /);
  await status(page, 0, 11);
  assert.match(await line(page), / · nobody was live then$/);
  await status(page, 1, 9);
  assert.equal(await line(page), '1 live now · checked 9 min ago', 'an answer again: back to live now');
  assert.equal(await badge(page).evaluate(b => b.classList.contains('stale')), false);
});

test('Channels: a check from another day says which day', async t => {
  const page = await openApp(t, { init: `(${init})(${JSON.stringify(NAMES)})`, clock: midday() });
  const at = await page.evaluate(() => new Date(Date.now() - 20 * 3600e3).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }));
  await page.click('#savedBtn');
  await status(page, 2, 20 * 60);
  assert.equal(await line(page), `Couldn't check since ${at} · 2 were live then`);
});

test('Channels: the button\'s count turns stale on its own while the panel is closed', async t => {
  const page = await openApp(t, { init: `(${init})(${JSON.stringify(NAMES)})` });
  await page.clock.install();
  await page.reload();                               // the page's timers on the test's clock
  await page.waitForSelector('#savedBtn');
  await status(page, 2, 9);
  assert.equal(await badge(page).evaluate(b => b.classList.contains('stale')), false);
  await page.clock.fastForward(2 * 60e3);            // the 30 s redraw, with the check now 11 minutes old
  assert.equal(await badge(page).evaluate(b => b.classList.contains('stale')), true);
});
