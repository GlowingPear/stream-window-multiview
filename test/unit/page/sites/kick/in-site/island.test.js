// The improved activity island (src/page/sites/kick/in-site/island.js): reading Kick's query cache, and what the island
// shows from it, the settings and what you pressed. (Drawing it, and the script in Kick's page: test/launch/platforms/kick-island.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');

let read, model;
test.before(async () => { ({ kickIslandRead: read, kickIslandModel: model } = await import('../../../../../../src/page/sites/kick/in-site/island.js')); });

const NOW = Date.parse('2026-12-21T20:00:00Z');
const iso = ms => new Date(ms).toISOString();
const ago = s => iso(NOW - s * 1000);
// Kick's cache, as kickIslandAgent hands it over: [queryKey, data, dataUpdatedAt]
const cache = () => [
  [['Channel', 'me', 'pear_fan'], { data: { is_moderator: true, is_broadcaster: false } }, NOW],
  [['Channel', 'me', 1234], null, NOW + 5],   // (an empty one, newer: left out)
  [['ChatHistory', 'getMessagesByChannel', 1234, null], { data: { messages: [], pinned_message: {
    message: { id: 'm1', content: 'Tournament at 6pm [emote:37226:KEKW]', created_at: ago(300), sender: { username: 'night_owl', identity: { color: '#53fc18', badges: [] } } },
    pinned_by: { username: 'river_stone', identity: { color: '#7fd0ff', badges: [{ type: 'moderator' }] } }, duration: 1200, finish_at: iso(NOW + 600000) } } }, NOW],
  [['Prediction', 'getLatestChannelPrediction', 'pear_fan'], { data: { prediction: { id: 'p1', title: 'Who wins?', state: 'ACTIVE', created_at: ago(60), duration: 300,
    outcomes: [{ id: 'a', title: 'Blue', total_vote_amount: 300, vote_count: 3 }, { id: 'b', title: 'Red', total_vote_amount: 100, vote_count: 1 }] } } }, NOW],
  [['Poll', 'get', 'pear_fan'], { data: { poll: { title: 'Next game?', remaining: 40, duration: 60, result_display_duration: 15, voted_option_id: 2,
    options: [{ id: 1, label: 'Chess', votes: 6 }, { id: 2, label: 'Racing', votes: 2 }] } } }, NOW - 10000],
  [['Channel', 'Goals', 'pear_fan'], [{ id: 1, type: 'subscriptions', status: 'active', target_value: 100, current_value: 42 },
    { id: 2, type: 'followers', status: 'active', target_value: 50, current_value: 50, end_date: ago(10) }]],
  [['WebChannel', 'getSubscriptionsLeaderboard', 1234], { data: { gifts: [{ username: 'mossy_rock', quantity: 9 }], gifts_week: [], gifts_month: [{ username: 'tall_tree', quantity: 2 }],
    gifts_enabled: true, gifts_week_enabled: true, gifts_month_enabled: false } }, NOW],
  [['Channel', 'getKicksLeaderboards', 1234], { data: { kicks_gifts_lifetime: [], kicks_gifts_month: [], kicks_gifts_week: [],
    kicks_gifts_lifetime_enabled: false, kicks_gifts_month_enabled: false, kicks_gifts_week_enabled: false } }, NOW],
  [['Kicks', 'getPinnedGifts', 1234], { data: { pinned_gifts: [
    { gift_transaction_id: 't1', created_at: ago(30), expires_at: iso(NOW + 60000), gift: { name: 'Hype', amount: 500 }, sender: { username: 'cloud_nine' } },
    { gift_transaction_id: 't2', created_at: ago(90), expires_at: iso(NOW + 60000), gift: { name: 'Rage Quit', amount: 10000 } },
    { gift_transaction_id: 't3', created_at: ago(900), expires_at: ago(1), gift: { name: 'Gone', amount: 1 } }] } }, NOW]
];
const CFG = { auto: { pin: true, prediction: true, poll: true, gifts: true }, giftsAgain: true, pinLines: 3, pinnedBy: true, modButtons: true, board: 'last', compact: false,
  bar: { order: ['board', 'goals', 'gifts', 'chatters', 'predict', 'poll', 'pin'], never: ['predict', 'pin'], always: [], hidden: [] } };
const cfg = (o = {}) => ({ ...CFG, ...o, auto: { ...CFG.auto, ...(o.auto || {}) }, bar: { ...CFG.bar, ...(o.bar || {}) } });
const run = (d, c = cfg(), st = {}, act = null, width = 600, now = NOW) => model({ chatters: true, ...d }, c, st, now, width, act);

test('reading Kick\'s cache: you as a mod, the pin, the prediction, the poll, goals, leaderboards and pinned gifts', () => {
  const d = read(cache(), NOW);
  assert.equal(d.mod, true);
  assert.deepEqual(d.pin, { id: 'm1', sender: { name: 'night_owl', color: '#53fc18' }, text: 'Tournament at 6pm [emote:37226:KEKW]', at: NOW - 300000,
    by: { name: 'river_stone', color: '#7fd0ff', broadcaster: false } });
  assert.equal(d.prediction.endsAt, NOW + 240000);
  assert.deepEqual(d.prediction.outcomes.map(o => [o.title, o.amount]), [['Blue', 300], ['Red', 100]]);
  assert.equal(d.poll.endsAt, NOW - 10000 + 40000, 'from when Kick fetched it');
  assert.equal(d.poll.until, d.poll.endsAt + 15000);
  assert.equal(d.poll.voted, '2');
  assert.deepEqual(d.goals, [{ type: 'subscriptions', current: 42, target: 100 }], 'a goal past its end date is left out');
  assert.deepEqual(d.board.gifts, { week: [], month: null, all: [{ name: 'mossy_rock', n: 9 }] }, 'a range Kick switched off is null');
  assert.equal(d.board.kicks, null, 'every range off: no KICKs tab');
  assert.deepEqual(d.gifts.map(g => [g.id, g.sender]), [['t2', ''], ['t1', 'cloud_nine']], 'biggest first; expired ones left out');
});

test('reading: nothing there, or shapes it doesn\'t know, gives an empty island rather than an error', () => {
  assert.deepEqual(read([], NOW), { mod: false, pin: null, prediction: null, poll: null, goals: [], board: { gifts: null, kicks: null }, gifts: [] });
  const odd = read([[['Poll', 'get', 'x'], { error: 'Not found', status: 404 }, NOW], [['Prediction', 'getLatestChannelPrediction', 'x'], { data: { prediction: null } }, NOW],
    [['ChatHistory', 'getMessagesByChannel', 1], { data: { pinned_message: null } }, NOW], ['not an array', {}, NOW]], NOW);
  assert.deepEqual([odd.poll, odd.prediction, odd.pin], [null, null, null]);
  const old = cache(); old[2][1].data.pinned_message.finish_at = ago(5);
  assert.equal(read(old, NOW).pin, null, 'a pin past its end');
  const bc = cache(); bc[2][1].data.pinned_message.pinned_by.identity.badges = [{ type: 'broadcaster' }];
  assert.equal(read(bc, NOW).pin.by.broadcaster, true);
});

test('new pins, predictions and polls open by themselves, stacked: pin, prediction, poll; then gifts', () => {
  const { view, st } = run(read(cache(), NOW));
  assert.deepEqual(view.cards.map(c => c.kind), ['pin', 'prediction', 'poll']);
  assert.deepEqual(view.gifts.map(g => g.id), ['t2', 't1']);
  const pin = view.cards[0];
  assert.deepEqual([pin.lines, pin.unpin, pin.by.name, pin.confirm], [3, true, 'river_stone', false]);
  assert.deepEqual(view.cards[1].outcomes.map(o => o.pct), [75, 25]);
  assert.equal(view.cards[1].left, 240);
  assert.deepEqual(view.cards[2].options.map(o => [o.pct, o.mine]), [[75, false], [25, true]]);
  assert.equal(st.open.pin, 'pm1');
});

test('who pinned it: only for mods and the streamer, never when the broadcaster pinned it, and only with its setting', () => {
  const d = read(cache(), NOW);
  assert.equal(run({ ...d, mod: false }).view.cards[0].by, null, 'a viewer');
  assert.equal(run({ ...d, mod: false }).view.cards[0].unpin, false, 'a viewer has no Unpin');
  assert.equal(run(d, cfg({ pinnedBy: false })).view.cards[0].by, null);
  assert.equal(run({ ...d, pin: { ...d.pin, by: { ...d.pin.by, broadcaster: true } } }).view.cards[0].by, null);
  assert.equal(run(d, cfg({ modButtons: false })).view.cards[1].manage, false);
  assert.equal(run(d, cfg({ pinLines: 0 })).view.cards[0].lines, 0);
});

test('⌃ hides a card only until it\'s pressed again on its icon; a new one opens again', () => {
  const d = read(cache(), NOW);
  let r = run(d);
  r = run(d, cfg(), r.st, { type: 'hide', arg: 'pin' });
  assert.deepEqual(r.view.cards.map(c => c.kind), ['prediction', 'poll']);
  assert.deepEqual(r.view.bar.items.find(i => i.k === 'pin'), { k: 'pin', on: false, dot: 'seen', tip: 'Show the pinned message' }, 'seen: a grey dot');
  r = run(d, cfg(), r.st);
  assert.ok(!r.view.cards.some(c => c.kind === 'pin'), 'stays hidden');
  r = run(d, cfg(), r.st, { type: 'icon', arg: 'pin' });
  assert.equal(r.view.cards[0].kind, 'pin', 'the icon brings it back');
  r = run(d, cfg(), r.st, { type: 'hide', arg: 'pin' });
  const next = { ...d, pin: { ...d.pin, id: 'm2' } };
  assert.equal(run(next, cfg(), r.st).view.cards[0].kind, 'pin', 'a new pin');
  // Predictions and polls each have their own icon
  r = run(d, cfg(), run(d).st, { type: 'icon', arg: 'predict' });
  assert.deepEqual(r.view.cards.map(c => c.kind), ['pin', 'poll']);
  assert.deepEqual([r.view.bar.items.find(i => i.k === 'predict').dot, r.view.bar.items.find(i => i.k === 'poll').dot], ['seen', false]);
  r = run(d, cfg(), r.st, { type: 'icon', arg: 'poll' });
  assert.deepEqual(r.view.cards.map(c => c.kind), ['pin']);
  assert.deepEqual(run(d, cfg(), r.st, { type: 'icon', arg: 'predict' }).view.cards.map(c => c.kind), ['pin', 'prediction']);
});

test('with "opens by itself" off, a new one waits behind its icon, with a dot', () => {
  const d = read(cache(), NOW);
  const r = run(d, cfg({ auto: { pin: false, prediction: false, poll: false, gifts: false } }));
  assert.deepEqual(r.view.cards, []);
  assert.equal(r.view.gifts, null);
  assert.deepEqual(r.view.bar.items.filter(i => i.dot).map(i => i.k), ['gifts', 'poll', 'predict', 'pin']);
});

test('an icon\'s dot: green for something new you haven\'t seen, until its card shows (not behind a panel); once seen and hidden, grey, green or none as set', () => {
  const d = read(cache(), NOW);
  const off = cfg({ auto: { pin: false, prediction: false, poll: false, gifts: false } });
  const dot = (r, k) => r.view.bar.items.find(i => i.k === k).dot;
  let r = run(d, off);
  assert.equal(dot(r, 'pin'), 'new', 'new, not opened');
  r = run(d, off, r.st, { type: 'icon', arg: 'pin' });
  assert.equal(dot(r, 'pin'), false, 'showing');
  r = run(d, off, r.st, { type: 'hide', arg: 'pin' });
  assert.equal(dot(r, 'pin'), 'seen', 'seen, then hidden: grey');
  assert.equal(dot(run({ ...d, pin: { ...d.pin, id: 'm2' } }, off, r.st), 'pin'), 'new', 'a new pin');
  // A card that opens behind the leaderboard isn't seen until the panel closes
  r = run(d, cfg(), {}, { type: 'icon', arg: 'board' });
  assert.equal(dot(r, 'pin'), 'new');
  r = run(d, cfg(), r.st, { type: 'close' });
  assert.equal(dot(r, 'pin'), false);
  // Predictions and polls: each icon's own
  r = run(d, cfg({ auto: { prediction: true, poll: false } }));
  assert.deepEqual([dot(r, 'predict'), dot(r, 'poll')], [false, 'new'], 'the poll is new');
  // Once seen: green, or none
  const hidden = s => run(d, cfg({ dotsSeen: s }), run(d, cfg({ dotsSeen: s })).st, { type: 'hide', arg: 'pin' });
  assert.equal(dot(hidden('green'), 'pin'), 'new');
  assert.equal(dot(hidden('none'), 'pin'), false);
  const gifts = run(d, cfg({ dotsSeen: 'none' }), run(d, cfg()).st, { type: 'icon', arg: 'gifts' });
  assert.equal(dot(gifts, 'gifts'), false, 'the gifts\' row, seen and hidden');
});

test('each icon\'s tooltip says what pressing it does, and "new" when it has a green dot', () => {
  const d = read(cache(), NOW);
  const tips = v => Object.fromEntries(v.bar.items.map(i => [i.k, i.tip]));
  let r = run(d, cfg({ auto: { pin: true, prediction: true, poll: false, gifts: true } }));
  assert.deepEqual(tips(r.view), { board: 'Leaderboard', goals: 'Goals', gifts: 'Hide pinned gifts', chatters: 'Active chatters',
    predict: 'Hide the prediction', poll: 'Show the poll · new', pin: 'Hide the pinned message' });
  r = run({ ...d, poll: null, chattersOpen: true }, cfg(), r.st, { type: 'icon', arg: 'board' });
  assert.deepEqual([tips(r.view).board, tips(r.view).chatters, tips(r.view).predict], ['Close the leaderboard', 'Back to the chat', 'Hide the prediction']);
  r = run(d, cfg(), r.st, { type: 'icon', arg: 'pin' });
  assert.equal(tips(r.view).pin, 'Show the pinned message');
  // ⋯: More, "something new" with a green dot, and Close while its menu is open
  const narrow = cfg({ auto: { pin: false }, bar: { never: [], always: ['pin'] } });
  assert.equal(run(d, narrow).view.bar.moreTip, 'More · something new');
  assert.equal(run(d, narrow, {}, { type: 'more' }).view.bar.moreTip, 'Close the menu');
});

test('pinned gifts: their icon shows and hides the row; a new gift shows it again (with "again"), or only marks the icon', () => {
  const d = read(cache(), NOW);
  let r = run(d, cfg(), {}, { type: 'icon', arg: 'gifts' });
  assert.equal(r.view.gifts, null);
  assert.equal(r.view.bar.items.find(i => i.k === 'gifts').dot, 'seen');
  const more = { ...d, gifts: [...d.gifts, { id: 't9', name: 'New', amount: 5, at: NOW, sender: '' }] };
  assert.ok(run(more, cfg(), r.st).view.gifts, 'again for each new gift');
  const off = run(more, cfg({ giftsAgain: false }), r.st).view;
  assert.equal(off.gifts, null);
  assert.equal(off.bar.items.find(i => i.k === 'gifts').dot, 'new');
});

test('a prediction that ended shows for 2 minutes after it was seen ending (or after Kick says it ended), with its winner', () => {
  const d = read(cache(), NOW);
  let r = run(d);
  const ended = { ...d, prediction: { ...d.prediction, state: 'RESOLVED', winner: 'a' } };
  r = run(ended, cfg(), r.st, null, 600, NOW + 1000);
  const card = r.view.cards.find(c => c.kind === 'prediction');
  assert.deepEqual([card.state, card.left, card.outcomes.map(o => o.winner)], ['RESOLVED', null, [true, false]]);
  assert.ok(!run(ended, cfg(), r.st, null, 600, NOW + 125000).view.cards.some(c => c.kind === 'prediction'), 'gone after 2 minutes');
  assert.ok(!run(ended, cfg(), {}).view.cards.some(c => c.kind === 'prediction'), 'one that had ended before the chat opened');
  const said = { ...ended, prediction: { ...ended.prediction, endedAt: NOW - 30000 } };
  assert.ok(run(said, cfg(), {}).view.cards.some(c => c.kind === 'prediction'), 'Kick says it ended 30 s ago');
  // a poll: open, then its result for a while, then gone
  const poll = run(d, cfg(), {}, null, 600, NOW + 31000).view.cards.find(c => c.kind === 'poll');
  assert.deepEqual([poll.ended, poll.options.map(o => o.winner)], [true, [true, false]]);
  assert.ok(!run(d, cfg(), {}, null, 600, NOW + 60000).view.cards.some(c => c.kind === 'poll'));
});

test('the bar: icons with something to show, in your order, Never in ⋯ last; out of room they fold into ⋯ from the left', () => {
  const d = read(cache(), NOW);
  const keys = v => v.bar.items.map(i => i.k);
  assert.deepEqual(keys(run(d).view), ['board', 'goals', 'gifts', 'chatters', 'poll', 'predict', 'pin']);
  assert.equal(run(d).view.bar.more, false);
  const narrow = run(d, cfg(), {}, null, 200).view;
  assert.deepEqual(keys(narrow), ['poll', 'predict', 'pin']);
  assert.deepEqual(narrow.bar.menu.map(i => i.k), ['board', 'goals', 'gifts', 'chatters']);
  assert.equal(narrow.bar.more, true);
  const tiny = run(d, cfg(), {}, null, 120).view;
  assert.deepEqual(keys(tiny), ['predict', 'pin'], 'Never in ⋯ stays');
  const mine = run(d, cfg({ bar: { order: ['pin', 'chatters', 'board', 'goals', 'gifts', 'predict'], never: ['pin'], always: ['goals'], hidden: ['board'] } })).view;
  assert.deepEqual(keys(mine), ['chatters', 'gifts', 'predict', 'poll', 'pin'], 'an icon not in your order (Polls, new): at its end');
  assert.deepEqual(mine.bar.menu.map(i => i.k), ['goals']);
  const on = k => r => r.view.bar.items.find(i => i.k === k).on;
  assert.deepEqual([on('chatters')(run(d)), on('chatters')(run({ ...d, chattersOpen: true }))], [false, true], 'Active chatters shows when Kick\'s list is open');
  // What's open comes out of ⋯ onto the bar, lit, while it's open
  const thin = cfg({ bar: { order: ['board', 'goals', 'gifts', 'chatters', 'predict', 'poll', 'pin'], never: ['predict', 'pin'], always: ['goals'], hidden: [] } });
  const openList = run({ ...d, chattersOpen: true }, thin, {}, null, 200).view;
  assert.deepEqual([keys(openList), openList.bar.items.find(i => i.k === 'chatters').on], [['chatters', 'predict', 'pin'], true]);
  assert.deepEqual(openList.bar.menu.map(i => i.k), ['board', 'gifts', 'poll', 'goals']);
  const g = run(d, thin, {}, { type: 'menuItem', arg: 'goals' }, 200);
  assert.deepEqual([keys(g.view), g.view.bar.items[0].on], [['goals', 'predict', 'pin'], true], 'the goals panel, opened from ⋯');
  assert.deepEqual(keys(run(d, thin, g.st, { type: 'close' }, 200).view), ['poll', 'predict', 'pin'], 'closed: back in ⋯');
  const empty = run({ ...read([], NOW), chatters: false }).view;
  assert.deepEqual([empty.bar.items, empty.cards, empty.gifts, empty.bar.more], [[], [], null, false], 'nothing to show: just the bar');
  // ⋯ has a dot when something folded in it is new; the menu opens and its item runs and closes it
  const folded = run(d, cfg({ auto: { pin: false }, bar: { never: [], always: ['pin'] } })).view;
  assert.equal(folded.bar.moreDot, 'new');
  let r = run(d, cfg({ bar: { never: [], always: ['pin'] } }), {}, { type: 'more' });
  assert.equal(r.view.bar.menuOpen, true);
  r = run(d, cfg({ bar: { never: [], always: ['pin'] } }), r.st, { type: 'menuItem', arg: 'pin' });
  assert.equal(r.view.bar.menuOpen, false);
  assert.ok(!r.view.cards.some(c => c.kind === 'pin'), 'the pin was open: pressed, it hides');
  assert.equal(run(d, cfg({ compact: true }), {}, null, 200).view.bar.items.length, 4, 'compact icons are smaller: one more fits');
});

test('the leaderboard and goals panels: one at a time, cards hidden meanwhile, the tab you last used (or the one set)', () => {
  const d = read(cache(), NOW);
  let r = run(d, cfg(), {}, { type: 'icon', arg: 'board' });
  assert.deepEqual([r.view.cards, r.view.gifts], [[], null]);
  assert.deepEqual(r.view.panel, { kind: 'board', types: ['gifts'], type: 'gifts', ranges: ['week', 'all'], range: 'week', rows: [] });
  r = run(d, cfg(), r.st, { type: 'board', arg: 'gifts.all' });
  assert.deepEqual(r.view.panel.rows, [{ name: 'mossy_rock', n: 9 }]);
  r = run(d, cfg(), r.st, { type: 'close' });
  assert.equal(r.view.panel, null);
  assert.equal(r.view.cards.length, 3);
  r = run(d, cfg(), r.st, { type: 'icon', arg: 'board' });
  assert.equal(r.view.panel.range, 'all', 'last used');
  assert.equal(run(d, cfg({ board: 'gifts.week' }), r.st, { type: 'close' }).st.boardLast, 'gifts.all');
  const set = run(d, cfg({ board: 'gifts.week' }), { boardLast: 'gifts.all' }, { type: 'icon', arg: 'board' }).view.panel;
  assert.equal(set.range, 'week', 'the one set in Settings');
  r = run(d, cfg(), r.st, { type: 'icon', arg: 'goals' });
  assert.deepEqual(r.view.panel, { kind: 'goals', goals: [{ type: 'subscriptions', current: 42, target: 100 }] });
  assert.equal(run(d, cfg(), r.st, { type: 'icon', arg: 'goals' }).view.panel, null, 'its icon again closes it');
  assert.equal(run({ ...d, goals: [] }, cfg(), r.st).view.panel, null, 'nothing left to show: it closes');
  assert.equal(run(d, cfg(), r.st, { type: 'icon', arg: 'pin' }).view.panel, null, 'another icon closes it');
});

test('Unpin asks first, in the card; Cancel, or the pin going, ends the question', () => {
  const d = read(cache(), NOW);
  let r = run(d, cfg(), {}, { type: 'unpin' });
  assert.equal(r.view.cards[0].confirm, true);
  assert.equal(run(d, cfg(), r.st, { type: 'unpinCancel' }).view.cards[0].confirm, false);
  assert.equal(run(d, cfg(), r.st, { type: 'unpinDone' }).view.cards[0].confirm, false);
  assert.equal(run({ ...d, pin: { ...d.pin, id: 'm2' } }, cfg(), r.st).st.confirm, null);
});

test('the poll: each option\'s votes and share; you can vote while it runs, signed in, once', () => {
  const d = read(cache(), NOW);
  assert.equal(d.poll.hasVoted, false);
  const card = dd => run(dd).view.cards.find(c => c.kind === 'poll');
  const open = { ...d, signedIn: true, poll: { ...d.poll, voted: null } };
  assert.deepEqual(card(open).options.map(o => [o.id, o.label, o.votes, o.pct, o.mine]), [['1', 'Chess', 6, 75, false], ['2', 'Racing', 2, 25, false]]);
  assert.equal(card(open).vote, true);
  assert.equal(card({ ...open, signedIn: false }).vote, false, 'signed out: no vote');
  assert.equal(card({ ...open, poll: { ...open.poll, hasVoted: true } }).vote, false, 'voted (Kick\'s has_voted)');
  assert.equal(card({ ...d, signedIn: true }).vote, false, 'voted (its option)');
  assert.equal(card({ ...d, signedIn: true }).options[1].mine, true);
  assert.equal(card({ ...open, poll: { ...open.poll, endsAt: NOW - 1 } }).vote, false, 'ended: its results, no vote');
});
