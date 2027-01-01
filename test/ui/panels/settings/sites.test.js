// Settings › Sites: every site has a switch. The newest ones start off, and a site that's off is gone from the app
// (its rows and tabs, its name in sentences, its saved channels and its windows) until it's switched on again.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, add, windows } = require('../../app');
const { openApp } = setup();

const ls = (page, k) => page.evaluate(k => localStorage.getItem('kickMultiview.' + k), k);
// the sites the Channels box offers for a name, and its tabs (shown: not hidden by a site that's off)
const shownIds = (page, sel, attr) => page.$$eval(sel, (bs, attr) => bs.filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset[attr]), attr);
const rows = page => page.$$eval('#sitesList .sites-row', rs => rs.map(r => ({ name: r.dataset.st, on: r.querySelector('.st-sw').checked, disabled: r.querySelector('.st-sw').disabled })));

test('the newest sites start off: not in the Channels box, its tabs or the sentences that name the sites', async t => {
  const page = await openApp(t);
  await page.evaluate(() => window.openSettings('sites'));
  assert.deepEqual(await rows(page), [
    { name: 'Kick', on: true, disabled: false }, { name: 'Twitch', on: true, disabled: false }, { name: 'YouTube', on: true, disabled: false },
    { name: 'Rumble', on: true, disabled: false }, { name: 'Velora', on: false, disabled: false }, { name: 'Antislave', on: false, disabled: false },
    { name: 'Beam', on: false, disabled: false }]);
  assert.deepEqual(await shownIds(page, '#spPlat button', 'p'), ['kick', 'twitch', 'youtube', 'rumble']);
  assert.deepEqual(await shownIds(page, '#savedTabs button', 't'), ['all', 'kick', 'twitch', 'youtube', 'rumble']);
  assert.doesNotMatch(await page.textContent('#settingsDlg [data-s="mentions"] .st-sub'), /Velora|Antislave|Beam/);
  assert.equal(await ls(page, 'sitesOn'), null, 'nothing saved until you switch one');

  // switched on: there straight away, in the rows and the sentences; saved
  await page.click('#siteOn-velora');
  assert.deepEqual(await shownIds(page, '#spPlat button', 'p'), ['kick', 'twitch', 'youtube', 'rumble', 'velora']);
  assert.deepEqual(await shownIds(page, '#savedTabs button', 't'), ['all', 'kick', 'twitch', 'youtube', 'rumble', 'velora']);
  assert.deepEqual(JSON.parse(await ls(page, 'sitesOn')), { velora: true });
  assert.match(await page.textContent('#msg'), /Velora is on/);
  // the bell's site filter lists it too (and only the sites that are on)
  await page.click('#settingsDlg .help-x');
  await page.click('#bellBtn');
  await page.click('#bellPanel .nc-tabs [data-tab=live]');
  assert.deepEqual(await page.$$eval('#bellPanel .nc-pick option', e => e.map(o => o.textContent)), ['All sites', 'Kick', 'Twitch', 'YouTube', 'Rumble', 'Velora']);
  await page.selectOption('#bellPanel .nc-pick', 'velora');
  await page.click('#bellBtn');
  await page.evaluate(() => window.openSettings('sites'));

  // and off again: as it started, nothing saved
  await page.click('#siteOn-velora');
  assert.deepEqual(await shownIds(page, '#spPlat button', 'p'), ['kick', 'twitch', 'youtube', 'rumble']);
  assert.equal(await ls(page, 'sitesOn'), null);
  // the bell picked it: back to All sites, without it
  await page.click('#settingsDlg .help-x');
  await page.click('#bellBtn');
  assert.deepEqual(await page.$$eval('#bellPanel .nc-pick option', e => e.map(o => o.textContent)), ['All sites', 'Kick', 'Twitch', 'YouTube', 'Rumble']);
  assert.equal(await page.$eval('#bellPanel .nc-pick', s => s.value), '');
});

test('a site switched off: its saved channels are out of sight (kept), its windows close (asked first), its links offer to turn it on', async t => {
  const page = await openApp(t);
  await page.evaluate(() => { localStorage.setItem('kickMultiview.saved', JSON.stringify(['pixelbandit', 'ru:nightowl'])); });
  await page.reload();
  await add(page, 'https://rumble.com/c/nightowl');
  assert.equal((await windows(page)).length, 2, 'its stream and chat');

  await page.evaluate(() => window.openSettings('sites'));
  await page.click('#siteOn-rumble');
  assert.equal(await page.isVisible('#askDlg'), true, 'asked first');
  assert.match(await page.textContent('#askMsg'), /Its 2 windows close/);
  await page.click('#askDlg .ask-no');
  assert.equal(await page.isChecked('#siteOn-rumble'), true, 'Cancel leaves it on');
  assert.equal((await windows(page)).length, 2);

  await page.click('#siteOn-rumble');
  await page.click('#askDlg .ask-yes');
  assert.equal((await windows(page)).length, 0, 'its windows closed');
  assert.deepEqual(JSON.parse(await ls(page, 'sitesOn')), { rumble: false });
  assert.deepEqual(JSON.parse(await ls(page, 'saved')), ['pixelbandit', 'ru:nightowl'], 'its saved channels are kept');
  await page.click('#settingsDlg .help-x');
  await page.click('#savedBtn');
  assert.deepEqual(await page.$$eval('#savedList .nm', els => els.map(e => e.textContent)), ['pixelbandit'], 'and out of sight');

  // its link: "from Rumble, which is off" with Turn on in place of Open; Enter doesn't open it
  await page.fill('#savedInput', 'https://rumble.com/c/nightowl');
  assert.match(await page.textContent('#spAddRow'), /from Rumble, which is off/);
  assert.equal(await page.isVisible('#spOpen'), false);
  assert.equal(await page.textContent('#spTurnOn'), 'Turn on Rumble');
  await page.press('#savedInput', 'Enter');
  assert.equal((await windows(page)).length, 0);
  await page.click('#spTurnOn');
  assert.equal(await page.isVisible('#spOpen'), true, 'on again: it can open');
  assert.equal(await ls(page, 'sitesOn'), null);
  await page.fill('#savedInput', '');
  assert.deepEqual((await page.$$eval('#savedList .nm', els => els.map(e => e.textContent))).sort(), ['nightowl', 'pixelbandit'], 'its saved channels are back');
});

test('the last site that\'s on stays on; a bare name goes to the first site that\'s on', async t => {
  const page = await openApp(t);
  await page.evaluate(() => { localStorage.setItem('kickMultiview.sitesOn', JSON.stringify({ kick: false, youtube: false, rumble: false })); });
  await page.reload();
  await page.evaluate(() => window.openSettings('sites'));
  assert.deepEqual((await rows(page)).filter(r => r.on), [{ name: 'Twitch', on: true, disabled: true }], 'Twitch is the only one on: it can\'t be switched off');
  assert.equal(await page.getAttribute('#siteOn-twitch', 'title'), 'At least one site stays on');
  assert.equal(await page.evaluate(() => window.setSiteOn('twitch', false)), false);
  // Settings › Mentions' Detect, in the first row that shows (Kick's is hidden); back in Kick's when it's on again
  const detectIn = () => page.$eval('#mentDetect', b => b.closest('.st-row').querySelector('[data-me]').dataset.me);
  assert.equal(await detectIn(), 'twitch');
  await page.evaluate(() => window.setSiteOn('kick', true));
  assert.equal(await detectIn(), 'kick');
  assert.equal(await page.$$eval('#mentDetect', bs => bs.length), 1);
  await page.evaluate(() => window.setSiteOn('kick', false));
  await page.click('#settingsDlg .help-x');

  // a bare name is a Twitch channel now
  await add(page, 'nightowlgames');
  assert.deepEqual((await windows(page)).map(w => w.title), ['nightowlgames', 'nightowlgames']);
  assert.equal(await page.$eval('#stage .win.stream', el => el.classList.contains('plat-twitch')), true);
});

test('a choice made in the other window, or on another computer, is taken straight away; the Settings page of a site switched off closes', async t => {
  const page = await openApp(t);
  await page.evaluate(() => { document.querySelector('#settingsDlg .st-rail [data-s="rumble"]').hidden = false; window.openSettings('rumble'); });   // (a desktop app page)
  assert.equal(await page.isVisible('#settingsDlg .st-pane[data-s="rumble"]'), true);
  await page.evaluate(() => {
    localStorage.setItem('kickMultiview.sitesOn', JSON.stringify({ rumble: false, beam: true }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'kickMultiview.sitesOn', newValue: localStorage.getItem('kickMultiview.sitesOn') }));
  });
  assert.equal(await page.isVisible('#settingsDlg .st-pane[data-s="sites"]'), true, 'Settings › Sites instead');
  assert.equal(await page.isVisible('#settingsDlg .st-rail [data-s="rumble"]'), false, 'its page is gone from the list');
  assert.deepEqual((await rows(page)).filter(r => r.on).map(r => r.name), ['Kick', 'Twitch', 'YouTube', 'Beam']);
  assert.deepEqual(await shownIds(page, '#spPlat button', 'p'), ['kick', 'twitch', 'youtube', 'beam']);
});
