// Links that open the app on Settings › Connected apps (Grapevine's streammultiview://settings/connected-apps/pear-drops, from
// Pear Drops' link guide), in the real desktop app: one it starts with, one handed to the copy that's open (Windows'
// and Linux' second-instance, macOS' open-url), anything else ignored. And its card's Open Pear Drops, with the
// developer copy's stand-in Pear Drops ("installed" by its folder), never the real one.
const test = require('node:test');
const fs = require('fs');
const path = require('path');
const { launchApp, assert } = require('../app');
const { tempDir } = require('../../helpers');

const T = { timeout: 90000 };
const LINK = 'streammultiview://settings/connected-apps/pear-drops';
let a;

const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { if (await fn()) return; if (Date.now() > end) throw new Error('timed out waiting for ' + fn); await new Promise(r => setTimeout(r, 100)); } };
// Settings open on Connected apps, and whether Pear Drops' card is lit
const onApps = () => a.win.evaluate(() => {
  const dlg = document.getElementById('settingsDlg'), pane = dlg.querySelector('.st-pane[data-s="apps"]');
  return !dlg.hidden && !pane.hidden;
});
const lit = () => a.win.evaluate(() => document.getElementById('caPearDrops').classList.contains('ca-lit'));
const close = () => a.win.evaluate(() => { document.getElementById('settingsDlg').hidden = true; });

test.before(async () => {
  const data = tempDir('links');
  fs.mkdirSync(path.join(data, 'Stream Multiview', 'demo-apps', 'Pear Drops'), { recursive: true });   // the stand-in is "installed"
  a = await launchApp({ data, args: [LINK] });
});
test.after(async () => {
  if (a) { assert.deepEqual(a.errors, [], 'the page had no errors'); await a.close(); }
});

test('started with a link: Settings › Connected apps, Pear Drops\' card lit', T, async () => {
  await until(onApps);
  await until(lit, 3000).catch(() => {});   // (it may have finished glowing already)
  await close();
});

test('a link handed to the copy that\'s open (second-instance, open-url) opens it again; anything else doesn\'t', T, async () => {
  await a.app.evaluate(({ app }, link) => app.emit('second-instance', {}, ['Stream Multiview', '--flag', link], process.cwd()), LINK);
  await until(onApps);
  assert.ok(await lit(), 'lit');
  await close();
  await a.app.evaluate(({ app }, link) => app.emit('open-url', { preventDefault() {} }, link), 'streammultiview://settings/connected-apps');
  await until(onApps);
  await close();
  for (const bad of ['streammultiview://pair/pear-drops', 'peardrops://settings/connected-apps/stream-multiview', 'https://example.com/']) {
    await a.app.evaluate(({ app }, link) => { app.emit('open-url', { preventDefault() {} }, link); app.emit('second-instance', {}, [link], process.cwd()); }, bad);
  }
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await onApps(), false, 'nothing opened');
});

test('Open Pear Drops on its card, while the next step is there: opens the stand-in on its Connected apps page', T, async () => {
  await a.win.evaluate(() => openSettings('apps'));
  await a.win.click('#caConnect');
  await a.win.waitForFunction(() => document.querySelector('#caPearDrops .ca-act').textContent === 'Open Pear Drops' && !document.querySelector('#caPearDrops .ca-act').hidden);
  assert.match(await a.win.textContent('#caPearDrops .ca-line'), /^Pear Drops isn't open, or its Connect switch is off\.$/);
  await a.win.click('#caPearDrops .ca-act');
  await a.win.waitForFunction(() => document.querySelector('#caPearDrops .ca-line').textContent === "Opened Pear Drops' Connected apps");
  await a.win.click('#caConnect');   // (off again)
});
