// Settings › Sites: the sites in an order of your own (dragged, Alt+↑ / Alt+↓, or "Move … up" in the search box), which
// the whole page follows: the Channels box and its tabs, logins, Import follows, Settings' rows and pages, the sentences
// that name the sites, a linked streamer's tabs; Reset puts them back. Saved, and taken from the other window.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('../../app');
const { openApp } = setup();

const ls = (page, k) => page.evaluate(k => localStorage.getItem('kickMultiview.' + k), k);
const seed = set => `if (window === top && !sessionStorage.getItem('set')){ sessionStorage.setItem('set', '1'); for (const [k, v] of Object.entries(${JSON.stringify(set)})) localStorage.setItem('kickMultiview.' + k, v); }`;
const shownIds = (page, sel, attr) => page.$$eval(sel, (bs, attr) => bs.filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset[attr]), attr);
// what's in the markup for each site, in the order it's in (hidden or not)
const inMarkup = (page, sel, attr) => page.$$eval(sel, (bs, attr) => bs.map(b => b.dataset[attr]), attr);
const rowIds = page => page.$$eval('#sitesList .sites-row', rs => rs.map(r => r.dataset.k));
const START = ['kick', 'twitch', 'youtube', 'rumble', 'velora', 'antislave', 'beam'];

test('dragging a site puts it in its new place everywhere, saved; Reset puts the app\'s own order back', async t => {
  const page = await openApp(t, { init: seed({ intro: JSON.stringify({ done: true, tips: true }), sitesOn: JSON.stringify({ velora: true, rumble: true }) }) });
  await page.evaluate(() => window.openSettings('sites'));
  assert.deepEqual(await rowIds(page), START);
  assert.equal(await page.isDisabled('#sitesReset'), true, 'in the app\'s own order: nothing to reset');
  assert.equal(await page.getAttribute('#sitesList [data-k=velora] .wb-grip', 'title'), 'Drag to change the order the sites show in');

  // Velora dragged to the top (above Kick)
  await page.locator('#sitesList [data-k=velora]').dragTo(page.locator('#sitesList [data-k=kick]'), { targetPosition: { x: 40, y: 2 } });
  const ORDER = ['velora', 'kick', 'twitch', 'youtube', 'rumble', 'antislave', 'beam'];
  assert.deepEqual(await rowIds(page), ORDER);
  assert.deepEqual(JSON.parse(await ls(page, 'sitesOrder')), ORDER);
  assert.equal(await page.isDisabled('#sitesReset'), false);
  // the rest of the page follows
  assert.deepEqual(await shownIds(page, '#spPlat button', 'p'), ['velora', 'kick', 'twitch', 'youtube', 'rumble']);
  assert.deepEqual(await shownIds(page, '#savedTabs button', 't'), ['all', 'velora', 'kick', 'twitch', 'youtube', 'rumble']);
  assert.deepEqual(await inMarkup(page, '#accountMenu .am-row', 'p'), ORDER, 'the Accounts menu');
  const imp = await inMarkup(page, '#importRow [data-imp]', 'imp');
  assert.deepEqual(imp, ORDER.filter(id => imp.includes(id)), 'Import follows');
  const rail = await inMarkup(page, '#settingsDlg .st-rail button[data-site]', 'site');
  assert.deepEqual(rail, ORDER.filter(id => rail.includes(id)), 'a site\'s own Settings page, in the menu');
  assert.match(await page.textContent('#settingsDlg [data-s="mentions"] .st-sub'), /Velora, Kick, Twitch, YouTube(,)? (and|or) Rumble/, 'the sentences that name the sites');
  // your name on each site (Settings › Mentions): the first row is Velora's, and Detect sits in it
  const me = await page.$$eval('#settingsDlg [data-me]', l => l.map(e => e.dataset.me));
  assert.deepEqual(me, ORDER.filter(id => me.includes(id)));
  assert.equal(await page.$eval('#mentDetect', b => b.closest('[data-site]').dataset.site), 'velora', 'Detect in the first site\'s row');

  // Reset: the app's own order, nothing saved
  await page.click('#sitesReset');
  assert.deepEqual(await rowIds(page), START);
  assert.equal(await ls(page, 'sitesOrder'), null);
  assert.deepEqual(await shownIds(page, '#savedTabs button', 't'), ['all', 'kick', 'twitch', 'youtube', 'rumble', 'velora']);
  assert.equal(await page.isDisabled('#sitesReset'), true);
  assert.equal(await page.$eval('#mentDetect', b => b.closest('[data-site]').dataset.site), 'kick');
});

test('Alt+↑ / Alt+↓ on a site\'s switch moves it a place (the focus stays on it); and from the search box', async t => {
  const page = await openApp(t, { init: seed({ intro: JSON.stringify({ done: true, tips: true }), sitesOn: JSON.stringify({ rumble: true }) }) });
  await page.evaluate(() => window.openSettings('sites'));
  await page.focus('#siteOn-rumble');
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowUp');
  assert.deepEqual(await rowIds(page), ['kick', 'rumble', 'twitch', 'youtube', 'velora', 'antislave', 'beam']);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'siteOn-rumble', 'still on its switch');
  assert.equal(await page.isChecked('#siteOn-rumble'), true, 'moved, not switched');
  await page.keyboard.press('Alt+ArrowDown');
  assert.deepEqual((await rowIds(page)).slice(0, 3), ['kick', 'twitch', 'rumble']);
  // already first: stays
  await page.focus('#siteOn-kick');
  await page.keyboard.press('Alt+ArrowUp');
  assert.equal((await rowIds(page))[0], 'kick');

  // the search box: "Move Beam up" (and not up from the top)
  await page.click('#settingsDlg .help-x');
  const run = async q => { if (!(await page.evaluate(() => window.palette.isOpen()))) await page.keyboard.press('ControlOrMeta+k'); await page.fill('#palQ', ''); await page.type('#palQ', q); await page.waitForTimeout(80); return page.evaluate(() => window.palette.rows()); };
  let rows = await run('Move Beam up');
  assert.equal(rows[0].title, 'Move Beam up');
  await page.keyboard.press('Enter');
  assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('kickMultiview.sitesOrder')))).slice(-2), ['beam', 'antislave']);
  rows = await run('Move Kick up');
  assert.equal(await page.getAttribute('#palList [data-id="sites.up.kick"]', 'title'), 'Already first');
  await page.keyboard.press('Escape');
  rows = await run('Reset the sites');
  assert.equal(rows[0].title, 'Reset the sites\' order');
  await page.keyboard.press('Enter');
  assert.equal(await ls(page, 'sitesOrder'), null, 'Reset, from the search box');
});

test('an order set in the other window, or on another computer, is taken straight away; a site it doesn\'t know goes in at its own place', async t => {
  const page = await openApp(t, { init: seed({ intro: JSON.stringify({ done: true, tips: true }), sitesOn: JSON.stringify({ beam: true, rumble: true }) }) });
  await page.evaluate(() => window.openSettings('sites'));
  await page.evaluate(() => {
    localStorage.setItem('kickMultiview.sitesOrder', JSON.stringify(['beam', 'youtube', 'kick', 'nosuchsite', 'beam']));   // (from an older copy: not every site, one it doesn't know, one twice)
    window.dispatchEvent(new StorageEvent('storage', { key: 'kickMultiview.sitesOrder', newValue: localStorage.getItem('kickMultiview.sitesOrder') }));
  });
  // (each site it hasn't got right after the one before it in the app's own order, as a site new in a later version)
  const ORDER = ['beam', 'youtube', 'rumble', 'velora', 'antislave', 'kick', 'twitch'];
  assert.deepEqual(await rowIds(page), ORDER);
  assert.deepEqual(await shownIds(page, '#spPlat button', 'p'), ['beam', 'youtube', 'rumble', 'kick', 'twitch']);
  // a reload reads it the same
  await page.reload();
  await page.evaluate(() => window.openSettings('sites'));
  assert.deepEqual(await rowIds(page), ORDER);
  assert.deepEqual(await shownIds(page, '#savedTabs button', 't'), ['all', 'beam', 'youtube', 'rumble', 'kick', 'twitch']);
});

test('a linked streamer\'s tabs: their main channel first, then the sites in your order, redrawn as it changes', async t => {
  const ACC = ['quietkoala', 'tw:quietkoala', 'yt:@quietkoala'];
  const page = await openApp(t, { init: seed({ intro: JSON.stringify({ done: true, tips: true }), linkedTip: '1', linkedOn: '1', saved: JSON.stringify(ACC),
    streamers: JSON.stringify([{ id: 's1', name: '', main: 'quietkoala', accounts: ACC }]), sitesOrder: JSON.stringify(['youtube', 'twitch', 'kick', 'rumble', 'velora', 'antislave', 'beam']) }) });
  await page.evaluate(() => window.frames_.openStreamer('quietkoala', 'chat'));
  await page.waitForSelector('#stage .win.chat:not(.tab-hidden) .ptab[data-ch]');
  const tabs = () => page.$$eval('#stage .win.chat:not(.tab-hidden) .ptab[data-ch]', bs => bs.map(b => b.dataset.ch));
  assert.deepEqual(await tabs(), ['quietkoala', 'yt:@quietkoala', 'tw:quietkoala'], 'main first, then YouTube and Twitch as ordered');
  await page.evaluate(() => window.openSettings('sites'));
  await page.focus('#siteOn-twitch');
  await page.keyboard.press('Alt+ArrowUp');
  assert.deepEqual(await tabs(), ['quietkoala', 'tw:quietkoala', 'yt:@quietkoala']);
});

test('a linked streamer in the Channels list: their sites\' badges in your order, the main one too (first only in their window\'s tabs)', async t => {
  const ACC = ['ve:quietkoala', 'bm:quietkoala', 'quietkoala', 'tw:quietkoala'];
  const page = await openApp(t, { init: seed({ intro: JSON.stringify({ done: true, tips: true }), linkedTip: '1', linkedOn: '1', saved: JSON.stringify(ACC),
    sitesOn: JSON.stringify({ velora: true, beam: true }), streamers: JSON.stringify([{ id: 's1', name: '', main: 've:quietkoala', accounts: ACC }]) }) });
  const now = Date.now();
  await page.evaluate(l => window.smvNotes.liveStatus(l), Object.fromEntries(ACC.map(c => [c, { live: true, viewers: 10, title: 'x', checked: now }])));
  await page.click('#savedBtn');
  const badges = sel => page.$$eval(sel, l => l.map(b => b.getAttribute('aria-label')));
  assert.deepEqual(await badges('#savedList .sv-multi .sv-sites .pi'), ['Kick', 'Twitch', 'Velora', 'Beam'], 'in the app\'s own order, though Velora is their main');
  assert.deepEqual((await badges('#savedList .sv-multi .sv-pv .pi')), ['Kick', 'Twitch', 'Velora', 'Beam'], 'each live site\'s viewers, the same');
  await page.evaluate(() => window.setSitesOrder(['beam', 'twitch']));
  assert.deepEqual(await badges('#savedList .sv-multi .sv-sites .pi'), ['Beam', 'Twitch', 'Kick', 'Velora'], 'and in yours');
  // their window: the main one's tab first
  await page.click('#savedBtn');
  await page.evaluate(() => window.frames_.openStreamer('ve:quietkoala', 'chat'));
  await page.waitForSelector('#stage .win.chat:not(.tab-hidden) .ptab[data-ch]');
  assert.deepEqual(await page.$$eval('#stage .win.chat:not(.tab-hidden) .ptab[data-ch]', bs => bs.map(b => b.dataset.ch)), ['ve:quietkoala', 'bm:quietkoala', 'tw:quietkoala', 'quietkoala']);
});
