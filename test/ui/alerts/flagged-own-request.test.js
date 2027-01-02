// Flagged (Settings › Flagged) for the sites whose holds ALL decides by the chat page's own request (the site's heldDecide):
// a let-through message comes again as a new one, so its card goes (no line of its own); a hold gone from the site's list
// with no word of how ends as handled; one another moderator got to first ends the same, said.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('../app');
const { openApp } = setup();

const now = Date.now();
const ACC = ['quietkoala', 'bm:quietkoala', 'as:quietkoala'];
const LIVE = { quietkoala: { live: true, checked: now }, 'bm:quietkoala': { live: true, viewers: 4, title: 'x', checked: now }, 'as:quietkoala': { live: true, viewers: 3, title: 'x', checked: now } };
const STREAMER = { id: 's1', name: '', main: 'quietkoala', accounts: ACC };

async function allApp(t, answer = 'done'){
  const set = { saved: JSON.stringify(ACC), intro: JSON.stringify({ done: true, tips: true }), linkedTip: '1', linkedOn: '1', streamers: JSON.stringify([STREAMER]),
    myName: 'mekick', allOpen: '["s1"]', alerts: JSON.stringify({ flagged: { on: true } }), sitesOn: JSON.stringify({ antislave: true, beam: true }) };
  const page = await openApp(t, { init: `if (window === top && !sessionStorage.getItem('set')){ sessionStorage.setItem('set', '1'); for (const [k, v] of Object.entries(${JSON.stringify(set)})) localStorage.setItem('kickMultiview.' + k, v); }` });
  await page.evaluate(live => window.smvNotes.liveStatus(live), LIVE);
  await page.evaluate(acc => window.frames_.openStreamer('quietkoala', 'chat', acc), ACC);
  await page.waitForSelector('.all-view');
  await page.evaluate(([live, acc, answer]) => { window.openWins().forEach(w => { if (w.kind === 'chat') w.ready = true; }); window.smvNotes.liveStatus(live);
    acc.forEach(ch => window.allChat.modKnown.set(ch, true));
    window.__held = []; window.allChat.sender.held = async (c, action, id) => { window.__held.push([c.channel, action, id]); return answer; }; }, [LIVE, ACC, answer]);
  return page;
}
const feed = (page, ch, s, raw) => page.evaluate(([ch, s, raw]) => window.allChat.ingest(ch, { s, raw }), [ch, s, raw]);
const notes = page => page.evaluate(() => (JSON.parse(localStorage.getItem('kickMultiview.notifications')) || []).filter(n => n.kind === 'flagged')
  .map(n => [n.site, n.sender, n.why, n.done || ''].join(' | ')));
const beamHold = id => ({ t: 'held_item', d: { id, roomId: '500000000000000001', senderId: '600000000000000002', senderMeta: { displayName: 'PipTheOwl', profileUrl: '/piptheowl', badges: [] },
  content: { ops: [{ insert: 'buy followers at example.com' }] }, holdReason: 'Contains a link', status: 'pending', createdAtMs: now } });
const asHold = id => ({ t: 'held_item', r: { id, author: 'saltymike', content: 'you are so bad at this', reason: 'harassment', score: 0.9, created_at: new Date(now).toISOString() } });
const card = (page, key) => page.locator(`.all-list .al-held[data-key="${key}"]`);

test('Flagged, decided by the site\'s own request: Allow sends it and the card goes (the message comes again as a new one); another moderator\'s Reject ends it', async t => {
  const page = await allApp(t);
  await feed(page, 'bm:quietkoala', 'beam', [beamHold('h1')]);
  await card(page, 'beam:h1').waitFor();
  assert.equal(await card(page, 'beam:h1').locator('.al-held-why').textContent(), 'Contains a link');
  assert.deepEqual(await card(page, 'beam:h1').locator('.al-held-b').evaluateAll(b => b.map(x => x.title)), ['Approve it on Beam', 'Reject it on Beam'], 'its own words, done on the site');
  await card(page, 'beam:h1').locator('.al-held-b.ok').click();
  await page.waitForFunction(() => !document.querySelector('.all-list [data-key="beam:h1"]'));
  assert.deepEqual(await page.evaluate(() => window.__held), [['bm:quietkoala', 'allow', 'h1']]);
  assert.deepEqual(await notes(page), ['beam | PipTheOwl | Contains a link | allowed'], 'the bell\'s note says so');
  // Beam's news of it afterwards changes nothing
  await feed(page, 'bm:quietkoala', 'beam', [{ t: 'held', d: { type: 'message_approved', heldMessageId: 'h1', pendingCount: 0 } }]);
  assert.equal(await page.locator('.all-list [data-key="beam:h1"]').count(), 0);
  // another moderator rejects one
  await feed(page, 'bm:quietkoala', 'beam', [beamHold('h2')]);
  await card(page, 'beam:h2').waitFor();
  await feed(page, 'bm:quietkoala', 'beam', [{ t: 'held', d: { type: 'message_rejected', heldMessageId: 'h2', pendingCount: 0 } }]);
  await page.waitForSelector('.all-list .al-held-x[data-key="beam:h2"]');
  assert.match(await page.textContent('.all-list [data-key="beam:h2"] .al-held-end'), /^✕ rejected/);
  assert.deepEqual(await notes(page), ['beam | PipTheOwl | Contains a link | denied', 'beam | PipTheOwl | Contains a link | allowed']);
});

test('Flagged, decided by the site\'s own request: a hold gone from its list ends as handled; one another moderator got to first goes, said', async t => {
  const page = await allApp(t, 'gone');
  await feed(page, 'as:quietkoala', 'antislave', [asHold(7), asHold(8)]);
  await card(page, 'antislave:held-7').waitFor();
  await card(page, 'antislave:held-8').waitFor();
  assert.equal(await card(page, 'antislave:held-7').locator('.al-held-h b').textContent(), 'AutoMod held this');
  await feed(page, 'as:quietkoala', 'antislave', [{ t: 'held_gone', id: 7 }]);
  await page.waitForFunction(() => !document.querySelector('.all-list [data-key="antislave:held-7"]'));
  await card(page, 'antislave:held-8').locator('.al-held-b.no').click();
  await page.waitForFunction(() => !document.querySelector('.all-list [data-key="antislave:held-8"]'));
  assert.deepEqual(await page.evaluate(() => window.__held), [['as:quietkoala', 'deny', 'held-8']]);
  assert.match(await page.textContent('#msg'), /^Another moderator has handled that message on /);
  assert.deepEqual((await notes(page)).map(n => n.split(' | ').pop()), ['handled', 'handled']);
});
