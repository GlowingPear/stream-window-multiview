// The real desktop app starting again with Settings › General › Start with no streams open: nothing from last time
// opens (it's the last session, to reopen), while View › Reload everything keeps the windows.
const test = require('node:test');
const { launchApp, assert, openChannel } = require('./app');
const { tempDir } = require('../helpers');

const T = { timeout: 120000 };
const open = win => win.evaluate(() => window.openWins().map(w => `${w.kind}:${w.channel}`));

test('Start with no streams open: a reload keeps the windows, the next start opens none (Reopen last session brings them back)', T, async () => {
  const data = tempDir('start');
  let a = await launchApp({ data, hidden: true });
  try {
    await openChannel(a.win, 'alpha');
    await a.win.waitForFunction(() => window.openWins().length === 2);
    await a.win.evaluate(() => window.openSettings('general'));
    await a.win.click('label:has(#startEmpty)');
    await a.win.click('#settingsDlg .help-x');
    await a.win.reload();
    await a.win.waitForSelector('#loginBtn:not([hidden])');
    assert.deepEqual(await open(a.win), ['stream:alpha', 'chat:alpha'], 'a reload isn\'t a new start');
  } finally { await a.close(); }
  a = await launchApp({ data, hidden: true });
  try {
    assert.deepEqual(await open(a.win), [], 'the next start: nothing from last time');
    assert.match(await a.win.textContent('#empty .es-reopen'), /Reopen last session\s*2 windows/);
    await a.win.click('#empty .es-reopen');
    assert.deepEqual(await open(a.win), ['stream:alpha', 'chat:alpha']);
  } finally { await a.close(); }
});
