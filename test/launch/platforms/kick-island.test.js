// Settings › Kick in the real desktop app: Always show quick emotes, and the improved activity island drawn in a Kick
// chat instead of Kick's own: its cards, Unpin (pressing Kick's own, out of sight), Manage, a card opening Kick's own page,
// and Kick's own island when its data can't be read. The chat is a stand-in page (see app.js) given a copy of the parts
// of Kick's chat the app uses: its island, its quick emotes, and its React Query cache, reached through a React fiber.
const test = require('node:test');
const { launchApp, inView, viewLoaded, assert, openChannel, setMode } = require('../app');

const T = { timeout: 90000 };
let a;
test.before(async () => {
  a = await launchApp();
  await setMode(a.win, 'chat');
  await openChannel(a.win, 'alpha');
  await viewLoaded(a.win, 'alpha', 'chat', /popout\/alpha\/chat/);
  await kick();
});
test.after(async () => { if (a) { assert.deepEqual(a.errors, [], 'the page had no errors'); await a.close(); } });

const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out waiting'); await new Promise(r => setTimeout(r, 150)); } };
const chat = (fn, arg) => inView(a.win, 'alpha', 'chat', fn, arg);
// Kick's chat, as much of it as the app uses. Its cache: window.__entries ([queryKey, data, dataUpdatedAt]); __notify()
// tells the island it changed. Pressing a card's activity opens Kick's detail page; its Unpin removes the pin.
const kick = (fiber = true) => chat(fiber => {
  document.body.innerHTML = `<div id="col" style="display:flex;flex-direction:column;width:340px;height:600px">
    <div data-island style="display:flex;height:60px;background:#222"><div data-header><h2>Chat</h2><button aria-label="Show active chatters"><svg data-ds-icon="PeopleGroup"></svg></button></div>
      <button data-activity="pinned_message">Pinned message</button><button data-activity="prediction">Prediction</button></div>
    <div data-chat-entries style="flex:1"><div id="chatroom-messages"></div></div>
    <div id="chatroom-footer"><div class="qe" style="display:none"><div id="quick-emotes-holder">emotes</div></div><div data-testid="chat-input" contenteditable="true"></div></div></div>`;
  const now = Date.now();
  window.__entries = [
    [['Channel', 'me', 'alpha'], { data: { is_moderator: true } }, now],
    [['ChatHistory', 'getMessagesByChannel', 1, null], { data: { pinned_message: { message: { id: 'm1', content: 'Tournament at 6pm', created_at: new Date(now - 60000).toISOString(),
      sender: { username: 'night_owl', identity: { color: '#53fc18', badges: [] } } }, pinned_by: { username: 'river_stone', identity: { color: '#7fd0ff', badges: [{ type: 'moderator' }] } } } } }, now],
    [['Prediction', 'getLatestChannelPrediction', 'alpha'], { data: { prediction: { id: 'p1', title: 'Who wins?', state: 'ACTIVE', created_at: new Date(now).toISOString(), duration: 300,
      outcomes: [{ id: 'a', title: 'Blue', total_vote_amount: 300 }, { id: 'b', title: 'Red', total_vote_amount: 100 }] } } }, now],
    [['WebChannel', 'getSubscriptionsLeaderboard', 1], { data: { gifts: [{ username: 'big_oak', quantity: 12345678 }, { username: 'quiet_fox_who_has_a_really_very_long_name_indeed', quantity: 1234567 }, { username: 'mossy_rock', quantity: 169412 }, { username: 'pear_fan', quantity: 9 }], gifts_week: [{ username: 'tall_tree', quantity: 2 }], gifts_month: [] } }, now]
  ];
  let listener = () => {};
  window.__notify = () => listener();
  const cache = { getAll: () => window.__entries.map(([queryKey, data, dataUpdatedAt]) => ({ queryKey, state: { data, dataUpdatedAt } })), subscribe: fn => { listener = fn; return () => {}; } };
  const island = document.querySelector('[data-island]');
  // (setQueryData as Kick's: its data now, and tells who's listening; what was invalidated is kept in __invalidated)
  const client = { getQueryCache: () => cache, invalidateQueries: f => { window.__invalidated.push(f.queryKey); },
    setQueryData: (key, data) => { const e = window.__entries.find(e => JSON.stringify(e[0]) === JSON.stringify(key)); if (e){ e[1] = data; e[2] = Date.now(); listener(); } } };
  window.__invalidated = [];
  if (fiber) island.__reactFiber$test = { memoizedProps: {}, return: { memoizedProps: { client }, return: null } };
  window.__presses = [];
  // Kick's active chatters list: its header's button turns into one back to the chat while it's open
  const people = island.querySelector('[aria-label="Show active chatters"]');
  people.onclick = () => {
    window.__presses.push('chatters');
    const back = document.createElement('button'); back.setAttribute('aria-label', 'Show live chat'); back.innerHTML = '<svg data-ds-icon="ChatOutline"></svg>';
    back.onclick = () => { window.__presses.push('live chat'); back.replaceWith(people); };
    people.replaceWith(back);
  };
  island.querySelectorAll('[data-activity]').forEach(b => { b.onclick = () => {
    window.__presses.push(b.dataset.activity);
    const d = document.createElement('div'); d.dataset.detail = '';
    d.innerHTML = '<div data-detail-header><button aria-label="Back">←</button><h3>Detail</h3></div><div data-testid="pinned-message-content">Tournament at 6pm</div>'
      + (b.dataset.activity === 'pinned_message' ? '<div><button>Unpin</button></div>' : '');
    d.querySelector('[aria-label=Back]').onclick = () => d.remove();
    const u = [...d.querySelectorAll('button')].find(x => x.textContent === 'Unpin');
    if (u) u.onclick = () => { window.__presses.push('unpin'); window.__entries.splice(1, 1); window.__notify(); };
    island.append(d);
  }; });
  // whether Kick's island was ever shown while the app pressed Unpin on it
  window.__seen = false;
  new MutationObserver(() => { if (document.documentElement.hasAttribute('data-kmv-quiet') && getComputedStyle(island).display !== 'none') window.__seen = true; })
    .observe(island, { childList: true, subtree: true });
}, fiber);
const shadow = fn => chat(src => { const r = document.getElementById('kmv-island')?.shadowRoot; return r ? new Function('r', 'return (' + src + ')(r)')(r) : null; }, fn.toString());
const display = sel => chat(sel => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : null; }, sel);
const flip = id => a.win.evaluate(id => document.getElementById(id).click(), id);

test('Always show quick emotes: on to start with, the row Kick hides while the box isn\'t focused stays; off, Kick\'s own way', T, async () => {
  await until(async () => (await display('.qe')) === 'block');
  await a.win.evaluate(() => window.openSettings('kick'));
  assert.equal(await a.win.isChecked('#kickQuickEmotes'), true);
  await flip('kickQuickEmotes');
  await until(async () => (await display('.qe')) === 'none');
  assert.equal(await a.win.evaluate(() => localStorage.getItem('kickMultiview.kickQuickEmotes')), '0');
  await flip('kickQuickEmotes');
  await until(async () => (await display('.qe')) === 'block');
});

test('the improved island: off to start with (Kick\'s own shows); on, it replaces Kick\'s with the pin and the prediction open and stacked', T, async () => {
  await a.win.click('#kickTabs [data-t=island]');
  assert.equal(await a.win.isChecked('#kickIsland'), false);
  assert.equal(await display('[data-island]'), 'flex');
  assert.equal(await chat(() => !!document.getElementById('kmv-island')), false);
  assert.ok(await a.win.isVisible('#kickIslandOff'), 'the note to turn it on');
  await a.win.click('#kickIslandOn');
  assert.equal(await a.win.isChecked('#kickIsland'), true);
  assert.ok(await a.win.isHidden('#kickIslandOff'));
  await until(() => shadow(r => r.querySelectorAll('.card').length === 2));
  assert.equal(await display('[data-island]'), 'none', 'Kick\'s own is hidden');
  assert.deepEqual(await chat(() => { const h = document.getElementById('kmv-island'); return [h.nextElementSibling.hasAttribute('data-island'), getComputedStyle(h).display]; }), [true, 'block'], 'ours sits where Kick\'s was');
  assert.deepEqual(await shadow(r => [...r.querySelectorAll('.hdr .ib')].map(b => b.dataset.part)), ['icon icon-board', 'icon icon-chatters', 'icon icon-predict', 'icon icon-pin']);
  assert.match(await shadow(r => r.querySelectorAll('.card')[0].innerText.replace(/\s+/g, ' ').trim()), /^Sent by night_owl Unpin Tournament at 6pm Pinned by river_stone at \d/);
  assert.match(await shadow(r => r.querySelectorAll('.card')[1].innerText.replace(/\s+/g, ' ')), /Prediction · [45]:\d\d left Manage Who wins\? Blue 75% Red 25%/);
});

test('⌃ hides a card for you (once seen, its icon\'s dot is grey, green or none as set), its icon brings it back; the leaderboard opens as part of the island, under its bar, with the cards hidden, and Esc closes it; Active chatters opens and closes Kick\'s list', T, async () => {
  await shadow(r => r.querySelector('.card-pin .x, [data-part~="card-pin"] .x').click());
  await until(() => shadow(r => r.querySelectorAll('.card').length === 1));
  const pinDot = () => shadow(r => { const e = r.querySelector('[data-part~="icon-pin"] .dot'); return e ? e.className : null; });
  assert.equal(await pinDot(), 'dot seen', 'seen: a grey dot');
  const dots = v => a.win.evaluate(v => { const s = document.getElementById('kickIslandDotsSeen'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  await dots('green');
  await until(async () => (await pinDot()) === 'dot');
  await dots('none');
  await until(async () => (await pinDot()) === null);
  await dots('grey');
  await until(async () => (await pinDot()) === 'dot seen');
  await shadow(r => r.querySelector('[data-part~="icon-pin"]').click());
  await until(() => shadow(r => r.querySelectorAll('.card').length === 2));
  await shadow(r => r.querySelector('[data-part~="icon-board"]').click());
  await until(() => shadow(r => !!r.querySelector('.ov')));
  assert.equal(await shadow(r => r.querySelectorAll('.card').length), 0);
  assert.deepEqual(await shadow(r => { const o = r.querySelector('.ov').getBoundingClientRect(), i = r.querySelector('.isl').getBoundingClientRect();
    return [Math.round(o.top - i.bottom), Math.round(o.left - i.left), Math.round(o.width - i.width)]; }), [0, 0, 0], 'part of the island: right under its bar, as wide');
  assert.deepEqual(await shadow(r => [...r.querySelectorAll('.seg button')].map(b => b.textContent)), ['Weekly', 'Monthly', 'All time']);
  assert.equal(await shadow(r => r.querySelector('.lb').innerText.replace(/\s+/g, ' ').trim()), '1 tall_tree 2');
  await shadow(r => [...r.querySelectorAll('.seg button')].find(b => b.textContent === 'All time').click());
  await until(() => shadow(r => r.querySelector('.lb') && r.querySelector('.lb').innerText.includes('mossy_rock')));
  // in full up to 9,999,999 (a long name is cut short, not the number); shortened from ten million, with the full number on hover
  assert.deepEqual(await shadow(r => [...r.querySelectorAll('.lb .n')].map(e => [e.textContent, e.dataset.tip || null])),
    [['12.3M', (12345678).toLocaleString() + ' gifted subs'], [(1234567).toLocaleString(), null], [(169412).toLocaleString(), null], ['9', null]]);
  assert.ok(await shadow(r => { const n = r.querySelectorAll('.lb .nm')[1], v = r.querySelectorAll('.lb .n')[1];
    return n.scrollWidth > n.clientWidth && v.scrollWidth <= v.clientWidth; }), 'the long name is cut short, the number shows whole');
  await chat(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await until(() => shadow(r => !r.querySelector('.ov') && r.querySelectorAll('.card').length === 2));
  // Tooltips: the island's own, under the icon; through a redraw; gone on a press
  const point = sel => shadow(new Function('r', `const e = r.querySelector('${sel}'), b = e.getBoundingClientRect();
    e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, clientX: b.x + 4, clientY: b.y + 4 }));`));
  const tipText = () => shadow(r => { const t = r.querySelector('.tip'); return t && !t.hidden ? t.textContent : null; });
  await point('[data-part~="icon-board"]');
  assert.equal(await until(tipText), 'Leaderboard');
  assert.ok(await shadow(r => { const t = r.querySelector('.tip').getBoundingClientRect(), b = r.querySelector('[data-part~="icon-board"]').getBoundingClientRect(); return t.top >= b.bottom && t.top - b.bottom < 12; }), 'under the icon');
  await chat(() => window.__notify());
  await a.win.waitForTimeout(300);
  assert.equal(await tipText(), 'Leaderboard', 'still there after a redraw');
  await point('[data-part~="icon-pin"]');
  assert.equal(await until(tipText), 'Hide the pinned message');
  await shadow(r => r.querySelector('[data-part~="icon-pin"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })));
  assert.equal(await tipText(), null, 'a press hides it');
  assert.equal(await shadow(r => r.querySelector('[data-part~="icon-pin"]').getAttribute('aria-label')), 'Pinned message', 'its name, for screen readers');
  // Active chatters: Kick's own list; its icon shows it's open, and closes it again, as does Esc
  const chatters = () => shadow(r => r.querySelector('[data-part~="icon-chatters"]').classList.contains('on'));
  await shadow(r => r.querySelector('[data-part~="icon-chatters"]').click());
  await until(chatters);
  assert.deepEqual(await chat(() => window.__presses), ['chatters'], 'Active chatters is Kick\'s own button');
  await shadow(r => r.querySelector('[data-part~="icon-chatters"]').click());
  await until(async () => !(await chatters()));
  assert.deepEqual(await chat(() => window.__presses), ['chatters', 'live chat'], 'pressed again: Kick\'s button back to the chat');
  await shadow(r => r.querySelector('[data-part~="icon-chatters"]').click());
  await until(chatters);
  await chat(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await until(async () => !(await chatters()));
  await shadow(r => r.querySelector('[data-part~="icon-chatters"]').click());
  await until(chatters);
  await shadow(r => r.querySelector('[data-part~="icon-board"]').click());
  await until(async () => !(await chatters()) && await shadow(r => !!r.querySelector('.ov')));
  assert.equal(await chat(() => window.__presses.at(-1)), 'live chat', 'another icon closes it too');
  await chat(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await until(() => shadow(r => !r.querySelector('.ov')));
  await chat(() => { window.__presses = []; });
});

test('pressing a card opens Kick\'s own page for it, which shows instead of ours until its Back', T, async () => {
  await shadow(r => r.querySelector('[data-part~="card-predict"] .q').click());
  await until(async () => (await display('#kmv-island')) === 'none');
  assert.equal(await display('[data-island]'), 'flex');
  await chat(() => document.querySelector('[data-detail] [aria-label=Back]').click());
  await until(async () => (await display('#kmv-island')) === 'block');
  assert.equal(await display('[data-island]'), 'none');
});

test('Manage on the prediction opens the app\'s prediction window; Unpin asks in the card, then presses Kick\'s own Unpin out of sight', T, async () => {
  await shadow(r => r.querySelector('[data-part~="card-predict"] [data-part~="mod"]').click());
  await a.win.waitForSelector('#stage .win.chat .kpred');
  await a.win.evaluate(() => document.querySelector('#stage .win.chat .kpred .kcmd-x').click());   // Settings is still open over it
  await a.win.waitForSelector('#stage .win.chat .kpred', { state: 'detached' });
  await shadow(r => r.querySelector('[data-part~="card-pin"] [data-part~="mod"]').click());
  await until(() => shadow(r => !!r.querySelector('.confirm')));
  assert.equal(await shadow(r => r.querySelector('.confirm b').textContent), 'Unpin for everyone?');
  await shadow(r => [...r.querySelectorAll('.confirm button')].find(b => b.textContent === 'Cancel').click());
  await until(() => shadow(r => !r.querySelector('.confirm')));
  await shadow(r => r.querySelector('[data-part~="card-pin"] [data-part~="mod"]').click());
  await shadow(r => [...r.querySelectorAll('.confirm button')].find(b => b.textContent === 'Unpin').click());
  await until(() => shadow(r => r.querySelectorAll('.card').length === 1));
  assert.deepEqual((await chat(() => window.__presses)).slice(-2), ['pinned_message', 'unpin']);
  assert.equal(await chat(() => window.__seen), false, 'Kick\'s island never showed meanwhile');
  await until(async () => (await chat(() => !document.querySelector('[data-detail]') && !document.documentElement.hasAttribute('data-kmv-quiet'))));
  assert.equal(await shadow(r => !!r.querySelector('[data-part~="icon-pin"]')), false, 'no pin: no icon');
});

test('a viewer sees who sent a pin, not who pinned it, and no mod buttons; compact makes it smaller', T, async () => {
  await kick();
  await chat(() => { window.__entries[0][1].data.is_moderator = false; window.__notify(); });
  await until(() => shadow(r => r.querySelectorAll('.card').length === 2 && !r.querySelector('[data-part~="mod"]')));
  assert.equal(await shadow(r => !!r.querySelector('[data-part~="by"]')), false);
  assert.match(await shadow(r => r.querySelector('[data-part~="sent"]').textContent), /^Sent by night_owl$/);
  const tall = await chat(() => document.getElementById('kmv-island').offsetHeight);
  await flip('kickIslandCompact');
  await until(async () => (await chat(() => document.getElementById('kmv-island').offsetHeight)) < tall);
  await flip('kickIslandCompact');
});

test('the poll: each option\'s votes; signed in, pressing one votes for it (as Kick does), once; Kick saying no takes it back; signed out, no vote', T, async () => {
  const VOTE = 'POST https://kick.com/api/v2/channels/alpha/polls/vote';
  const cookies = s => a.app.evaluate(({ session }, s) => { const c = session.fromPartition('persist:kick').cookies;
    return s ? c.set({ url: 'https://kick.com', name: 'session_token', value: encodeURIComponent('42|tok') }) : c.remove('https://kick.com', 'session_token'); }, s);
  const answer = status => a.app.evaluate((_, status) => { globalThis.__kickApi = { 'POST https://kick.com/api/v2/channels/alpha/polls/vote':
    { status, body: status === 200 ? { status: { error: false, code: 200, message: 'OK' }, data: null } : { message: 'Nope' } } }; globalThis.__kickCalls = []; }, status);
  const poll = () => chat(() => {
    window.__entries = window.__entries.filter(e => e[0][0] !== 'Poll');
    window.__entries.push([['Poll', 'get', 'alpha'], { data: { poll: { title: 'Next game?', remaining: 120, duration: 120, result_display_duration: 15, has_voted: false,
      voted_option_id: null, options: [{ id: 0, label: 'Chess', votes: 6 }, { id: 1, label: 'Racing', votes: 1 }] } } }, Date.now()]);
    window.__notify();
  });
  const opts = () => shadow(r => [...r.querySelectorAll('[data-part~="card-poll"] [data-part~="opt"]')].map(e => [e.tagName, e.innerText.replace(/\s+/g, ' ').trim(), e.className]));
  await cookies(true);
  await answer(200);
  await poll();
  await until(async () => (await opts()).length === 2);
  assert.deepEqual(await opts(), [['BUTTON', 'Chess 6 votes 86%', 'opt vote'], ['BUTTON', 'Racing 1 vote 14%', 'opt vote']]);
  assert.equal(await shadow(r => r.querySelectorAll('[data-part~="opt"]')[1].getAttribute('aria-label')), 'Vote for Racing');
  await shadow(r => r.querySelectorAll('[data-part~="opt"]')[1].click());
  await until(async () => (await opts())[1][2] === 'opt mine');
  assert.deepEqual(await opts(), [['DIV', 'Chess 6 votes 75%', 'opt'], ['DIV', 'Racing 2 votes 25%', 'opt mine']], 'shown straight away, as Kick does');
  assert.deepEqual((await a.app.evaluate(() => globalThis.__kickCalls)).map(c => [c.key, c.auth, c.body]), [[VOTE, 'Bearer 42|tok', { id: 1 }]]);
  assert.equal(await chat(() => window.__presses.length), 0, 'the card\'s own press (Kick\'s page) didn\'t happen');
  // Kick says no: back as it was, and Kick's asked again
  await answer(500);
  await poll();
  await until(async () => (await opts())[0][0] === 'BUTTON');
  await shadow(r => r.querySelectorAll('[data-part~="opt"]')[0].click());
  await until(async () => (await chat(() => window.__invalidated.length)) === 1);
  assert.deepEqual(await chat(() => window.__invalidated[0]), ['Poll', 'get', 'alpha']);
  await until(async () => (await opts())[0][0] === 'BUTTON');
  assert.deepEqual((await opts()).map(o => o[1]), ['Chess 6 votes 86%', 'Racing 1 vote 14%']);
  // signed out: its results, no vote
  await cookies(false);
  await until(async () => (await opts())[0][0] === 'DIV');
  await chat(() => { window.__entries = window.__entries.filter(e => e[0][0] !== 'Poll'); window.__notify(); });
});

test('without Kick\'s data (its page changed), Kick\'s own island stays', T, async () => {
  await chat(() => { delete window.__kmvIsland; document.getElementById('kmv-island')?.remove(); document.documentElement.removeAttribute('data-kmv-island'); });
  await a.win.evaluate(() => { const v = document.querySelector('#stage .win.chat webview'); v.reload(); });
  await viewLoaded(a.win, 'alpha', 'chat', /popout\/alpha\/chat/);
  await a.win.waitForTimeout(800);
  await kick(false);
  await a.win.waitForTimeout(2500);
  assert.equal(await display('[data-island]'), 'flex');
  assert.equal(await chat(() => !!document.getElementById('kmv-island') || document.documentElement.hasAttribute('data-kmv-island')), false);
});

test('Settings › Kick › Activity island: the preview, as a mod or a viewer, lights what a setting changes; Bar icons: three Never in ⋯ at most, put in order among themselves', T, async () => {
  const w = a.win;
  await w.evaluate(() => window.openSettings('kick', { sub: 'island' }));
  const pv = fn => w.evaluate(src => new Function('r', 'return (' + src + ')(r)')(document.getElementById('kickIslandPreview').shadowRoot), fn.toString());
  assert.equal(await pv(r => r.querySelectorAll('.card').length), 2, 'the pin and the prediction');
  assert.equal(await pv(r => !!r.querySelector('[data-part~="by"]')), true);
  await w.click('#kickPreviewWho [data-who=viewer]');
  assert.equal(await pv(r => !!r.querySelector('[data-part~="by"]') || !!r.querySelector('[data-part~="mod"]')), false, 'a viewer');
  await w.hover('#settingsDlg [data-hl=by]');
  assert.equal(await pv(r => r.querySelector('.kmv-hl') && r.querySelector('.kmv-hl').dataset.part), 'by', 'pointing at Who pinned it lights it (shown as a mod)');
  await w.hover('#settingsDlg [data-hl=panel-board]');
  assert.equal(await pv(r => !!r.querySelector('.ov.board')), true, 'the leaderboard, open');
  await w.hover('#kickIslandPreview [data-part~="icon-goals"]');
  assert.equal(await w.waitForFunction(() => { const t = document.getElementById('kickIslandPreview').shadowRoot.querySelector('.tip'); return t && !t.hidden && t.textContent; }).then(h => h.jsonValue()), 'Goals', 'the preview\'s icons have tooltips too');
  await w.hover('#settingsDlg #kickPreviewWho');
  assert.equal(await pv(r => !!r.querySelector('.kmv-hl')), false);
  // Bar icons
  await w.click('#kickIslandTabs [data-t=bar]');
  const choice = k => w.evaluate(k => document.querySelector(`#kickBarList [data-k="${k}"] .seg button.on`).dataset.cmd.split('.').pop(), k);
  assert.deepEqual([await choice('pin'), await choice('predict'), await choice('poll'), await choice('chatters')], ['never', 'never', 'never', 'room']);
  await w.click('#kickBarList [data-k="board"] [data-cmd="kickbar.board.never"]');
  assert.deepEqual([await choice('board'), await choice('predict'), await choice('poll'), await choice('pin')], ['never', 'room', 'never', 'never'], 'a fourth moves the first back to When out of room');
  const bar = () => w.evaluate(() => [...document.getElementById('kickBarPreview').shadowRoot.querySelectorAll('.hdr .ib')].map(b => b.dataset.part.split('-').pop()));
  assert.deepEqual(await bar(), ['goals', 'gifts', 'chatters', 'predict', 'board', 'poll', 'pin'], 'predictions and polls: an icon each');
  await w.evaluate(() => { const s = document.getElementById('kickBarWidth'); s.value = 200; s.dispatchEvent(new Event('input')); });
  assert.deepEqual(await bar(), ['board', 'poll', 'pin', 'more'], 'narrow: folded into ⋯ from the left, ⋯ last');
  await w.click('#kickBarReset');
  assert.deepEqual([await choice('board'), await choice('predict'), await choice('poll'), await choice('pin')], ['room', 'never', 'never', 'never']);
  assert.equal(await w.evaluate(() => localStorage.getItem('kickMultiview.kickIslandBar')), null);
  // The Never in ⋯ ones are put in order among themselves (and stay after the rest)
  const list = () => w.evaluate(() => [...document.querySelectorAll('#kickBarList [data-k]')].map(e => e.dataset.k));
  await w.evaluate(() => { const s = document.getElementById('kickBarWidth'); s.value = 340; s.dispatchEvent(new Event('input')); });
  assert.deepEqual(await w.evaluate(() => [...document.querySelectorAll('#kickBarList .pinned')].map(e => [e.draggable, !!e.querySelector('.wb-grip svg')])), [[true, true], [true, true], [true, true]]);
  await w.locator('#kickBarList [data-k=pin]').dragTo(w.locator('#kickBarList [data-k=predict]'), { targetPosition: { x: 40, y: 2 } });
  assert.deepEqual(await list(), ['board', 'goals', 'gifts', 'chatters', 'pin', 'predict', 'poll']);
  assert.deepEqual(await bar(), ['board', 'goals', 'gifts', 'chatters', 'pin', 'predict', 'poll'], 'the bar in the same order');
  await w.locator('#kickBarList [data-k=poll]').dragTo(w.locator('#kickBarList [data-k=board]'), { targetPosition: { x: 40, y: 2 } });
  await w.locator('#kickBarList [data-k=goals]').dragTo(w.locator('#kickBarList [data-k=pin]'), { targetPosition: { x: 40, y: 2 } });
  assert.deepEqual(await list(), ['board', 'goals', 'gifts', 'chatters', 'pin', 'predict', 'poll'], 'not across: a pinned one among the rest, or one of the rest among the pinned');
  await w.click('#kickBarReset');
  // Saved before Polls had an icon of its own (Predictions' was both): Polls comes after Predictions, in ⋯ as it is
  await w.evaluate(() => localStorage.setItem('kickMultiview.kickIslandBar', JSON.stringify({ order: ['predict', 'board', 'goals', 'gifts', 'chatters', 'pin'], never: ['pin'], always: ['predict'], hidden: [] })));
  await w.click('#kickIslandTabs [data-t=cards]');
  await w.click('#kickIslandTabs [data-t=bar]');
  assert.deepEqual(await list(), ['predict', 'poll', 'board', 'goals', 'gifts', 'chatters', 'pin']);
  assert.deepEqual([await choice('predict'), await choice('poll')], ['always', 'always']);
  await w.evaluate(() => localStorage.setItem('kickMultiview.kickIslandBar', JSON.stringify({ order: ['board', 'goals', 'gifts', 'chatters', 'predict', 'pin'], never: ['predict', 'pin'], always: [], hidden: [] })));
  await w.click('#kickIslandTabs [data-t=cards]');
  await w.click('#kickIslandTabs [data-t=bar]');
  assert.deepEqual([await choice('predict'), await choice('poll'), await choice('pin')], ['never', 'never', 'never'], 'Never in ⋯ as Predictions was');
  await w.click('#kickBarReset');
});
