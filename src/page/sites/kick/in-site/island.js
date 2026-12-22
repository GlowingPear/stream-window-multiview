// Settings › Kick › Activity island › Improved activity island: the box at the top of Kick's chat, drawn by the app
// instead of Kick's own. Four parts, each turned into text and run in Kick's chat page (sites/kick/options.js), and the
// first three also in Settings' preview of it with made-up data:
// - kickIslandRead: what Kick's page knows (its React Query cache: the pinned message, the prediction, the poll,
//   goals, leaderboards, pinned gifts, whether you're a mod) as plain data.
// - kickIslandModel: from that data, the settings and what you've done (shown, hidden), what the island shows.
// - kickIslandDraw: draws that into a shadow root.
// - kickIslandAgent: in Kick's page: finds Kick's cache, puts the island above the chat, draws it again when the
//   data, the width or the settings change, and does what its buttons ask (some with Kick's own buttons).

/* The data: [[queryKey, data, dataUpdatedAt], …] from Kick's query cache → { mod, pin, prediction, poll, goals, board,
   gifts }. Each is null (or empty) when Kick hasn't got one, or has it in a shape this doesn't know. */
const kickIslandRead = (entries, now) => {
  const find = (a, b) => entries.filter(([k, v]) => Array.isArray(k) && k[0] === a && k[1] === b && v != null).sort((x, y) => (y[2] || 0) - (x[2] || 0))[0];
  // the object holding a key, down Kick's { data: { data: … } } wrappers
  const holder = (v, key) => { for (let i = 0; v && typeof v === 'object' && i < 4; i++){ if (!Array.isArray(v) && key in v) return v; v = v.data; } return null; };
  const dig = (v, key) => { const h = holder(v, key); return h ? h[key] : undefined; };
  const who = u => ({ name: (u && u.username) || '', color: (u && u.identity && u.identity.color) || null });
  const time = s => { const t = Date.parse(s); return isNaN(t) ? null : t; };
  const d = { mod: false, pin: null, prediction: null, poll: null, goals: [], board: { gifts: null, kicks: null }, gifts: [] };

  const me = find('Channel', 'me');
  if (me) d.mod = ['is_moderator', 'is_broadcaster', 'is_super_admin'].some(k => dig(me[1], k) === true);

  const pinAt = entries.filter(([k, v]) => Array.isArray(k) && /ChatHistory/.test(String(k[0])) && dig(v, 'pinned_message') !== undefined)
    .sort((x, y) => (y[2] || 0) - (x[2] || 0))[0];
  const pm = pinAt && dig(pinAt[1], 'pinned_message');
  if (pm && pm.message && pm.message.id != null && !(time(pm.finish_at) && time(pm.finish_at) <= now)){
    const by = pm.pinned_by, badges = (by && by.identity && by.identity.badges) || [];
    d.pin = { id: String(pm.message.id), sender: who(pm.message.sender), text: String(pm.message.content || ''), at: time(pm.message.created_at),
      by: by ? { ...who(by), broadcaster: badges.some(b => b && b.type === 'broadcaster') } : null };
  }

  const pe = find('Prediction', 'getLatestChannelPrediction'), p = pe && dig(pe[1], 'prediction');
  if (p && p.id != null && Array.isArray(p.outcomes)){
    const ended = p.state === 'RESOLVED' || p.state === 'CANCELLED';
    d.prediction = { id: String(p.id), title: String(p.title || ''), state: String(p.state || ''),
      endsAt: time(p.created_at) && (time(p.created_at) + (+p.duration || 0) * 1000),
      endedAt: ended ? time(p.updated_at || p.resolved_at || p.ended_at) : null,
      winner: p.winning_outcome_id != null ? String(p.winning_outcome_id) : null,
      outcomes: p.outcomes.map(o => ({ id: String(o.id), title: String(o.title || ''), amount: +o.total_vote_amount || 0, votes: +o.vote_count || 0 })) };
  }

  const po = find('Poll', 'get'), poll = po && dig(po[1], 'poll');
  if (poll && Array.isArray(poll.options) && typeof poll.remaining === 'number'){
    const endsAt = (po[2] || now) + poll.remaining * 1000;
    d.poll = { key: [poll.title, ...poll.options.map(o => o.label)].join('|'), title: String(poll.title || ''), endsAt,
      until: endsAt + (+poll.result_display_duration || 0) * 1000, voted: poll.voted_option_id != null ? String(poll.voted_option_id) : null, hasVoted: !!poll.has_voted,
      options: poll.options.map(o => ({ id: String(o.id), label: String(o.label || ''), votes: +o.votes || 0 })) };
  }

  const ge = find('Channel', 'Goals'), goals = ge && (Array.isArray(ge[1]) ? ge[1] : dig(ge[1], 'goals') || (ge[1] && Array.isArray(ge[1].data) ? ge[1].data : null));
  if (Array.isArray(goals)) d.goals = goals.filter(g => g && typeof g.target_value === 'number' && !['expired', 'cancelled', 'canceled'].includes(g.status)
    && !(time(g.end_date) && time(g.end_date) < now)).map(g => ({ type: g.type === 'subscriptions' ? 'subscriptions' : 'followers', current: +g.current_value || 0, target: g.target_value }));

  const rows = a => (Array.isArray(a) ? a : []).filter(x => x && x.username).slice(0, 10).map(x => ({ name: String(x.username), n: +x.quantity || 0 }));
  const board = (o, keys) => {
    if (!o) return null;
    const on = keys.map(k => o[k + '_enabled'] !== false);
    return on.some(Boolean) ? { week: on[0] ? rows(o[keys[0]]) : null, month: on[1] ? rows(o[keys[1]]) : null, all: on[2] ? rows(o[keys[2]]) : null } : null;
  };
  const gl = find('WebChannel', 'getSubscriptionsLeaderboard') || find('Channel', 'getGiftedLeaderboards');
  d.board.gifts = board(gl && holder(gl[1], 'gifts'), ['gifts_week', 'gifts_month', 'gifts']);
  const kl = find('Channel', 'getKicksLeaderboards');
  d.board.kicks = board(kl && holder(kl[1], 'kicks_gifts_lifetime'), ['kicks_gifts_week', 'kicks_gifts_month', 'kicks_gifts_lifetime']);

  const pg = find('Kicks', 'getPinnedGifts'), gifts = pg && dig(pg[1], 'pinned_gifts');
  if (Array.isArray(gifts)) d.gifts = gifts.filter(g => g && g.gift_transaction_id != null && g.gift && !(time(g.expires_at) && time(g.expires_at) <= now))
    .map(g => ({ id: String(g.gift_transaction_id), name: String(g.gift.name || ''), amount: +g.gift.amount || 0, at: time(g.created_at) || 0,
      sender: (g.sender && g.sender.username) || (g.user && g.user.username) || '' }))
    .sort((a, b) => b.amount - a.amount || b.at - a.at);
  return d;
};

/* What the island shows. d: kickIslandRead's, with the agent's chatters, chattersOpen and signedIn. cfg: the settings ({ auto: { pin, prediction, poll, gifts }, giftsAgain,
   pinLines (2, 3, 0 for all), pinnedBy, modButtons, board ('last' or 'gifts.week' …), compact, bar: { order, never,
   always, hidden }, dotsSeen: once you've seen it, a hidden card's icon has a 'grey' dot, keeps its 'green' one, or has 'none'). st: what you've done, kept by the page (cards open and hidden, the leaderboard's tab, the open
   panel). width: the island's, for how many icons fit. act: something you pressed ({ type, arg }), done first.
   → { st, view }: the new st, and what to draw. */
const kickIslandModel = (d, cfg, st0, now, width, act) => {
  const st = JSON.parse(JSON.stringify(st0 || {}));
  st.open = st.open || {}; st.closed = st.closed || {}; st.seen = st.seen || {}; st.viewed = st.viewed || {}; st.live = st.live || {}; st.ends = st.ends || {};
  const mod = !!d.mod, auto = cfg.auto || {};

  // Each card's key: a new key is a new item (a new pin, a prediction that ended), which opens again
  const keys = { pin: d.pin ? 'p' + d.pin.id : null, prediction: null, poll: null };
  const p = d.prediction;
  if (p){
    const ended = p.state === 'RESOLVED' || p.state === 'CANCELLED';
    if (!ended){ st.live = { [p.id]: now }; st.ends = {}; keys.prediction = 'r' + p.id; }
    else {
      // an ended one shows for 2 minutes: from when Kick says it ended, or else from when it was seen ending here
      const end = p.endedAt || (st.live[p.id] ? (st.ends[p.id] = st.ends[p.id] || now) : 0);
      if (end && now - end < 120000) keys.prediction = 'r' + p.id + ':end';
    }
  }
  const poll = d.poll;
  if (poll && now < Math.max(poll.until, poll.endsAt)) keys.poll = 'o' + poll.key + (now >= poll.endsAt ? ':end' : '');
  const newest = d.gifts.reduce((a, g) => (!a || g.at > a.at ? g : a), null), giftTop = newest ? newest.id : null;

  // What you pressed
  const shownNow = k => !!keys[k] && st.open[k] === keys[k];
  const show = (k, on) => { if (!keys[k]) return; if (on){ st.open[k] = keys[k]; delete st.closed[k]; } else { st.closed[k] = keys[k]; delete st.open[k]; } };
  const a = act || {};
  if (a.type === 'icon' || a.type === 'menuItem'){
    const k = a.arg;
    if (a.type === 'menuItem') st.menu = false;
    if (k === 'pin') show('pin', !shownNow('pin'));
    else if (k === 'predict'){ const on = !(shownNow('prediction') || shownNow('poll')); show('prediction', on); show('poll', on); }
    else if (k === 'board' || k === 'goals'){ st.panel = st.panel === k ? null : k; st.boardSel = null; }
    else if (k === 'gifts'){ st.giftsShown = !(st.giftsShown == null ? !!auto.gifts : st.giftsShown); st.giftSeen = giftTop; }
    if (k !== 'board' && k !== 'goals') st.panel = null;
  }
  if (a.type === 'more'){ st.menu = !st.menu; st.panel = null; }
  if (a.type === 'close'){ st.menu = false; st.panel = null; }
  if (a.type === 'hide') show(a.arg, false);
  if (a.type === 'unpin') st.confirm = keys.pin;
  if (a.type === 'unpinCancel' || a.type === 'unpinDone') st.confirm = null;
  if (a.type === 'board'){ st.boardSel = a.arg; st.boardLast = a.arg; }

  // New items open by themselves (unless that's off, or you hid that one)
  ['pin', 'prediction', 'poll'].forEach(k => {
    if (!keys[k] || st.seen[k] === keys[k]) return;
    st.seen[k] = keys[k];
    if (auto[k] && st.closed[k] !== keys[k]) st.open[k] = keys[k];
  });
  if (giftTop && st.giftTop !== giftTop){
    if (st.giftTop && auto.gifts && cfg.giftsAgain) st.giftsShown = true;   // (a new gift, after the first look)
    st.giftTop = giftTop;
  }
  if (st.confirm && st.confirm !== keys.pin) st.confirm = null;
  const giftsShown = !!d.gifts.length && (st.giftsShown == null ? !!auto.gifts : st.giftsShown);

  // The bar's icons: the ones with something to show, in your order; Never in ⋯ ones last, next to ⋯
  const anyRows = b => !!b && ['week', 'month', 'all'].some(r => b[r] && b[r].length);
  const has = { board: anyRows(d.board.gifts) || anyRows(d.board.kicks), goals: d.goals.length > 0, gifts: d.gifts.length > 0, chatters: d.chatters !== false,
    predict: !!(keys.prediction || keys.poll), pin: !!keys.pin };
  if (st.panel && !has[st.panel]) st.panel = null;
  // What you've seen: a card that's on screen (not behind a panel), the pinned gifts' row while it shows
  if (!st.panel){
    ['pin', 'prediction', 'poll'].forEach(k => { if (shownNow(k)) st.viewed[k] = keys[k]; });
    if (giftsShown) st.giftSeen = giftTop;
  }
  // An icon's dot: 'new' (green) for something you haven't seen yet; once seen, while it's hidden, what dotsSeen says
  const seenDot = cfg.dotsSeen === 'green' ? 'new' : cfg.dotsSeen === 'none' ? false : 'seen';
  const dotOf = k => !keys[k] ? false : st.viewed[k] !== keys[k] ? 'new' : !shownNow(k) ? seenDot : false;
  const both = (a, b) => a === 'new' || b === 'new' ? 'new' : a || b;
  const bar = cfg.bar || {}, never = bar.never || [], always = bar.always || [], hidden = bar.hidden || [];
  const order = (bar.order || []).filter(k => k in has);
  const shown = order.filter(k => has[k] && !hidden.includes(k));
  // Each icon's tooltip: what pressing it does
  const what = keys.prediction && keys.poll ? 'the prediction and poll' : keys.poll ? 'the poll' : 'the prediction';
  const TIP = { board: on => on ? 'Close the leaderboard' : 'Leaderboard', goals: on => on ? 'Close goals' : 'Goals',
    gifts: on => (on ? 'Hide' : 'Show') + ' pinned gifts', chatters: on => on ? 'Back to the chat' : 'Active chatters',
    predict: on => (on ? 'Hide ' : 'Show ') + what, pin: on => (on ? 'Hide' : 'Show') + ' the pinned message' };
  const item = k => {
    const on = k === 'pin' ? shownNow('pin') : k === 'predict' ? shownNow('prediction') || shownNow('poll') : k === 'gifts' ? giftsShown
      : k === 'chatters' ? !!d.chattersOpen : st.panel === k;
    const dot = k === 'pin' ? dotOf('pin') : k === 'predict' ? both(dotOf('prediction'), dotOf('poll'))
      : k === 'gifts' ? (giftsShown ? false : giftTop !== st.giftSeen ? 'new' : seenDot) : false;
    return { k, on, dot, tip: TIP[k](on) + (dot === 'new' ? ' · new' : '') };
  };
  const fixed = shown.filter(k => never.includes(k));
  const ICON = cfg.compact ? 26 : 32, GAP = 2, TITLE = cfg.compact ? 40 : 46, PAD = cfg.compact ? 10 : 16;
  const fits = n => TITLE + n * (ICON + GAP) <= width - PAD;
  // What's open (Kick's chatters list, a panel) comes out of ⋯ onto the bar, lit, so one press closes it
  const openNow = k => k === 'chatters' ? !!d.chattersOpen : (k === 'board' || k === 'goals') && st.panel === k;
  const out = [];
  let room, menuOnly, folded;
  for (let i = 0; i < 3; i++){
    menuOnly = shown.filter(k => always.includes(k) && !out.includes(k));
    room = shown.filter(k => !never.includes(k) && !always.includes(k) && !out.includes(k));
    folded = [];
    const n0 = fixed.length + out.length;
    if (menuOnly.length || !fits(n0 + room.length)){
      let n = room.length;
      while (n > 0 && !fits(n0 + n + 1)) n--;
      folded = room.slice(0, room.length - n);   // (folding from the left)
      room = room.slice(room.length - n);
    }
    const pull = [...folded, ...menuOnly].filter(openNow);
    if (!pull.length) break;
    out.push(...pull);
  }
  const menu = [...folded, ...menuOnly].map(item);
  if (!menu.length) st.menu = false;
  const view = {
    compact: !!cfg.compact, mod,
    bar: { items: [...shown.filter(k => room.includes(k) || out.includes(k)), ...fixed].map(item), menu, more: menu.length > 0, moreDot: menu.reduce((a, m) => both(a, m.dot), false), menuOpen: !!st.menu },
    cards: [], gifts: null, panel: null
  };
  view.bar.moreTip = view.bar.menuOpen ? 'Close the menu' : 'More' + (view.bar.moreDot === 'new' ? ' · something new' : '');

  if (st.panel === 'board'){
    const types = ['gifts', 'kicks'].filter(t => d.board[t]);
    const want = st.boardSel || (cfg.board && cfg.board !== 'last' ? cfg.board : st.boardLast) || 'gifts.week';
    let [type, range] = want.split('.');
    if (!types.includes(type)) type = types[0];
    const ranges = ['week', 'month', 'all'].filter(r => d.board[type][r]);
    if (!ranges.includes(range)) range = ranges[0];
    view.panel = { kind: 'board', types, type, ranges, range, rows: (d.board[type][range] || []) };
  } else if (st.panel === 'goals') view.panel = { kind: 'goals', goals: d.goals };
  else {
    if (shownNow('pin')){
      const by = d.pin.by;
      view.cards.push({ kind: 'pin', key: keys.pin, sender: d.pin.sender, text: d.pin.text, lines: cfg.pinLines == null ? 3 : +cfg.pinLines,
        by: mod && cfg.pinnedBy && by && !by.broadcaster ? { name: by.name, color: by.color, at: d.pin.at } : null,
        unpin: mod && !!cfg.modButtons, confirm: st.confirm === keys.pin });
    }
    if (shownNow('prediction')){
      const total = p.outcomes.reduce((s, o) => s + o.amount, 0);
      view.cards.push({ kind: 'prediction', key: keys.prediction, title: p.title, state: p.state,
        left: p.state === 'ACTIVE' && p.endsAt ? Math.max(0, Math.ceil((p.endsAt - now) / 1000)) : null,
        outcomes: p.outcomes.map(o => ({ title: o.title, amount: o.amount, pct: total ? Math.round(o.amount * 100 / total) : 0, winner: p.state === 'RESOLVED' && o.id === p.winner })),
        manage: mod && !!cfg.modButtons });
    }
    if (shownNow('poll')){
      const total = poll.options.reduce((s, o) => s + o.votes, 0), ended = now >= poll.endsAt;
      const top = Math.max(0, ...poll.options.map(o => o.votes));
      view.cards.push({ kind: 'poll', key: keys.poll, title: poll.title, ended, left: ended ? null : Math.max(0, Math.ceil((poll.endsAt - now) / 1000)),
        options: poll.options.map(o => ({ id: o.id, label: o.label, votes: o.votes, pct: total ? Math.round(o.votes * 100 / total) : 0, mine: o.id === poll.voted, winner: ended && top > 0 && o.votes === top })),
        vote: !ended && !!d.signedIn && !poll.hasVoted && poll.voted == null,   // (one vote each, signed in, as on Kick)
        manage: mod && !!cfg.modButtons });
    }
    if (giftsShown) view.gifts = d.gifts.map(g => ({ id: g.id, name: g.name, amount: g.amount, sender: g.sender }));
  }
  return { st, view };
};

/* Its icons, as markup (Settings › Kick › Bar icons shows them too) */
const ISLAND_SVG = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const KICK_ISLAND_ICONS = {
  board: ISLAND_SVG('<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>'),
  goals: ISLAND_SVG('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".6"/>'),
  predict: ISLAND_SVG('<path d="M4 19h16M7 15l3.5-8 2.5 5 3-4"/>'),
  poll: ISLAND_SVG('<path d="M6 19v-8M12 19V5M18 19v-5"/>'),
  pin: ISLAND_SVG('<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v6"/>'),
  gifts: ISLAND_SVG('<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13"/><path d="M12 8H8.5a2.3 2.3 0 1 1 0-4.6C11 3.4 12 8 12 8zM12 8h3.5a2.3 2.3 0 1 0 0-4.6C13 3.4 12 8 12 8z"/>'),
  chatters: ISLAND_SVG('<circle cx="9" cy="8" r="3.2"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 4.8a3.2 3.2 0 0 1 0 6.2M18 13.6a6 6 0 0 1 3 5.2V20"/>'),
  more: ISLAND_SVG('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>'),
  up: ISLAND_SVG('<path d="m6 15 6-6 6 6"/>')
};

/* Draws the model's view into root (a shadow root, with KICK_ISLAND_CSS). act(type, arg): a press. SVG: its icons
   (KICK_ISLAND_ICONS). Each part carries data-part, for Settings' preview to point at. */
const kickIslandDraw = (root, view, act, SVG) => {
  const NAMES = { board: 'Leaderboard', goals: 'Goals', gifts: 'Pinned gifts', chatters: 'Active chatters', predict: 'Predictions and polls', pin: 'Pinned message' };
  const h = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    kids.flat().forEach(k => { if (k != null && k !== false) e.append(k instanceof Node ? k : String(k)); });
    return e;
  };
  const svg = k => { const t = document.createElement('template'); t.innerHTML = SVG[k]; const s = t.content.firstChild; s.setAttribute('aria-hidden', 'true'); return s; };
  const part = (e, p) => { e.dataset.part = p; return e; };
  // Tooltips: the island's own, under what you point at (under the pointer on a card). It stays through redraws
  // (the countdowns redraw every second) and goes on a press
  const tipOn = (e, text, id) => { e.dataset.tip = text; e.dataset.tipId = id; return e; };
  const tip = h('div', 'tip'); tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  root.kmvTipShow = now => {
    clearTimeout(root.kmvTipTimer);
    const at = root.kmvTipAt && [...root.querySelectorAll('[data-tip-id]')].find(e => e.dataset.tipId === root.kmvTipAt);
    if (!at){ tip.hidden = true; root.kmvTipShown = false; return; }
    const place = () => {
      const box = tip.parentElement; if (!box || !at.isConnected) return;
      tip.textContent = at.dataset.tip; tip.hidden = false; root.kmvTipShown = true;
      const wr = box.getBoundingClientRect(), r = at.getBoundingClientRect(), z = box.offsetWidth ? wr.width / box.offsetWidth : 1;
      const [px, py] = root.kmvTipXY || [r.left + r.width / 2, r.bottom];
      const big = r.height > 44 * z, cx = big ? px : r.left + r.width / 2, top = big ? py + 18 * z : r.bottom + 6 * z;
      tip.style.left = Math.max(0, Math.min(box.offsetWidth - tip.offsetWidth, (cx - wr.left) / z - tip.offsetWidth / 2)) + 'px';
      tip.style.top = (top - wr.top) / z + 'px';
    };
    if (now || root.kmvTipShown) place(); else root.kmvTipTimer = setTimeout(place, 350);
  };
  if (!root.kmvTipWired){
    root.kmvTipWired = true;
    root.addEventListener('pointerover', e => {
      const el = e.composedPath().find(n => n.dataset && n.dataset.tipId);
      root.kmvTipXY = [e.clientX, e.clientY];
      if ((el && el.dataset.tipId) === root.kmvTipAt) return;
      root.kmvTipAt = el ? el.dataset.tipId : null;
      root.kmvTipShow();
    });
    root.addEventListener('pointermove', e => { root.kmvTipXY = [e.clientX, e.clientY]; });
    root.addEventListener('pointerdown', () => { root.kmvTipAt = null; root.kmvTipShow(); }, true);
    if (root.host) root.host.addEventListener('pointerleave', () => { root.kmvTipAt = null; root.kmvTipShow(); });
  }
  const press = (e, type, arg, label, tip) => {
    e.type = 'button';
    if (label) e.setAttribute('aria-label', label);
    if (tip || label) tipOn(e, tip || label, type + ':' + (arg == null ? '' : arg));
    e.addEventListener('click', ev => { ev.stopPropagation(); act(type, arg); });
    return e;
  };
  const num = n => n >= 1e6 ? (Math.round(n / 1e5) / 10) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (Math.round(n / 100) / 10) + 'K' : String(n);
  const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const name = (u, cls) => { const b = h('b', cls, u.name); if (u.color) b.style.color = u.color; return b; };
  // a message's text with Kick's emotes ([emote:id:name]) as pictures
  const text = t => String(t).split(/(\[emote:\d+:[^\]]*\])/).map(s => {
    const m = s.match(/^\[emote:(\d+):([^\]]*)\]$/);
    if (!m) return s;
    const img = h('img', 'em'); img.src = `https://files.kick.com/emotes/${m[1]}/fullsize`; img.alt = m[2]; img.title = m[2];
    return img;
  });

  const ib = (it, menu) => {
    const b = press(h('button', 'ib' + (it.on ? ' on' : '')), menu ? 'menuItem' : 'icon', it.k, menu ? null : NAMES[it.k], menu ? null : it.tip);
    part(b, 'icon icon-' + it.k);
    b.append(svg(it.k));
    if (menu) b.append(h('span', null, NAMES[it.k]));
    if (it.dot) b.append(h('i', it.dot === 'seen' ? 'dot seen' : 'dot'));
    b.setAttribute('aria-pressed', String(!!it.on));
    return b;
  };
  const hdr = h('div', 'hdr', part(h('h2', null, 'Chat'), 'title'), view.bar.items.map(it => ib(it)));
  if (view.bar.more){
    const m = press(h('button', 'ib' + (view.bar.menuOpen ? ' open' : '')), 'more', null, 'More', view.bar.moreTip);
    part(m, 'icon icon-more'); m.append(svg('more'));
    if (view.bar.moreDot) m.append(h('i', view.bar.moreDot === 'seen' ? 'dot seen' : 'dot'));
    hdr.append(m);
  }
  const head = (icon, label, card, ...extra) => {
    const acts = h('span', 'acts', ...extra);
    const x = press(h('button', 'x'), 'hide', card.kind, 'Hide (only for you)'); x.append(svg('up')); acts.append(x);
    return h('div', 'ch', svg(icon), label, acts);
  };
  const mb = (label, type, arg, p, tip) => part(press(h('button', 'mb', label), type, arg, null, tip), p);
  const seen = root.kmvCards || new Set();
  root.kmvCards = new Set(view.cards.map(c => c.key));
  const cards = view.cards.map(c => {
    let el;
    if (c.kind === 'pin' && c.confirm){
      el = h('div', 'card confirm', h('b', null, 'Unpin for everyone?'), h('small', null, 'It stops showing at the top of the chat for everyone.'),
        h('div', 'row', press(h('button', 'btn', 'Cancel'), 'unpinCancel'), press(h('button', 'btn red', 'Unpin'), 'unpinYes')));
      return part(el, 'card card-pin mod');
    }
    if (c.kind === 'pin'){
      const p = h('p', 'txt', text(c.text));
      if (c.lines) p.style.webkitLineClamp = String(c.lines); else p.classList.add('all');
      el = h('div', 'card pin', head('pin', part(h('span', 'sent', 'Sent by ', name(c.sender, 'who')), 'sent'), c, c.unpin && mb('Unpin', 'unpin', null, 'mod', 'Unpin it for everyone (asks first)')), part(p, 'lines'),
        c.by && part(h('div', 'by', 'Pinned by ', name(c.by), c.by.at ? ' at ' + new Date(c.by.at).toLocaleTimeString([], { timeStyle: 'short' }) : ''), 'by'));
    } else if (c.kind === 'prediction'){
      const st = c.state === 'LOCKED' ? 'Locked' : c.state === 'RESOLVED' ? 'Ended' : c.state === 'CANCELLED' ? 'Cancelled' : c.left != null ? clock(c.left) + ' left' : '';
      el = h('div', 'card', head('predict', h('span', null, 'Prediction ', st && h('span', 't', '· ' + st)), c, c.manage && mb('Manage', 'manage', 'prediction', 'mod', 'Lock, end or cancel the prediction')),
        h('p', 'q', c.title),
        h('div', 'ocs', c.outcomes.map((o, i) => h('div', 'oc' + (o.winner ? ' win' : ''), h('span', null, o.title), h('b', 'c' + (i % 4), o.pct + '%')))),
        h('div', 'bar', c.outcomes.map((o, i) => { const e = h('i', 'c' + (i % 4)); e.style.flex = String(Math.max(o.pct, 1)); return e; })));
    } else {
      el = h('div', 'card', head('poll', h('span', null, 'Poll ', h('span', 't', '· ' + (c.ended ? 'Ended' : clock(c.left) + ' left'))), c, c.manage && mb('Manage', 'manage', 'poll', 'mod', 'Manage the poll on Kick')),
        h('p', 'q', c.title),
        h('div', 'opts', c.options.map(o => {
          // each option's votes and share; pressing one votes for it while you can
          const kids = [h('span', 'ol', o.label), h('span', 'vc', o.votes.toLocaleString() + (o.votes === 1 ? ' vote' : ' votes')), h('b', null, o.pct + '%')];
          const r = c.vote ? press(h('button', 'opt vote', kids), 'vote', o.id, 'Vote for ' + o.label) : h('div', 'opt' + (o.mine ? ' mine' : '') + (o.winner ? ' win' : ''), kids);
          r.style.setProperty('--p', o.pct + '%'); return part(r, 'opt');
        })));
    }
    if (!seen.has(c.key)) el.classList.add('new');   // (only a card that wasn't there arrives)
    el.classList.add('press');
    tipOn(el, 'Open on Kick', 'open:' + c.kind);
    el.addEventListener('click', () => act('open', c.kind));
    return part(el, 'card card-' + c.kind + (c.kind === 'pin' ? '' : ' card-predict'));
  });
  const gifts = view.gifts && part(h('div', 'gifts', view.gifts.map(g => {
    const b = press(h('button', 'gift', h('i'), num(g.amount)), 'gift', g.id, g.name + (g.sender ? ' from ' + g.sender : ''));
    return b;
  })), 'gifts');
  let panel = null;
  if (view.panel && view.panel.kind === 'board'){
    const P = view.panel;
    const seg = (vals, cur, label, arg) => h('div', 'seg', vals.map(v => { const b = press(h('button', v === cur ? 'on' : '', label[v]), 'board', arg(v)); b.setAttribute('aria-pressed', String(v === cur)); return b; }));
    // the board's numbers in full up to 9,999,999 (a long name is cut short first), shortened from ten million on (12.3M), with the full
    // number on hover
    const unit = { gifts: ' gifted subs', kicks: ' KICKs' }[P.type] || '';
    const boardNum = (r, i) => {
      const full = Number(r.n).toLocaleString(), e = h('span', 'n', r.n >= 1e7 ? num(r.n) : full);
      return r.n >= 1e7 ? tipOn(e, full + unit, 'board-n:' + i) : e;
    };
    panel = h('div', 'ov board',
      P.types.length > 1 && seg(P.types, P.type, { gifts: 'Gifted subs', kicks: 'KICKs' }, t => t + '.' + P.range),
      seg(P.ranges, P.range, { week: 'Weekly', month: 'Monthly', all: 'All time' }, r => P.type + '.' + r),
      P.rows.length ? h('div', 'lb', P.rows.map((r, i) => h('div', null, h('span', 'r ' + (i < 3 ? 'r' + (i + 1) : 'rn'), i + 1), h('span', 'nm', r.name), boardNum(r, i))))
        : h('div', 'none', 'No one yet'));
  } else if (view.panel && view.panel.kind === 'goals'){
    panel = h('div', 'ov goals', view.panel.goals.map(g => {
      const bar = h('div', 'gbar', h('i')); bar.firstChild.style.width = Math.min(100, g.target ? g.current * 100 / g.target : 0) + '%';
      return h('div', 'goal', h('div', 'ch', svg('goals'), g.type === 'subscriptions' ? 'Subscription goal' : 'Follower goal'),
        h('div', 'v', num(g.current), h('span', null, ' / ' + num(g.target))), bar);
    }));
  }
  if (panel) part(panel, 'panel panel-' + view.panel.kind);
  const menu = view.bar.more && view.bar.menuOpen && part(h('div', 'menu', view.bar.menu.map(it => ib(it, true))), 'menu');
  const isl = h('div', 'isl', hdr, cards, gifts);
  const wrap = h('div', 'kmv' + (view.compact ? ' compact' : ''), isl, panel, menu, tip);
  root.replaceChildren(wrap);
  root.kmvTipShow(true);
};

// The island's look, in its shadow root: Kick's own colours where its page has them
const KICK_ISLAND_CSS = `
:host { all: initial; display: block; font-family: Inter, "Inter Fallback", system-ui, sans-serif; color: var(--color-surface-fg-default, #fff); font-size: 13px; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
.kmv { position: relative; --bg: var(--color-surface-bg-default, #181b1f); --card: var(--color-surface-bg-highest, #23272b); --sub: var(--color-surface-fg-subtle, #a9adb5);
  --line: var(--color-surface-fg-decorative, #ffffff26); --green: var(--color-surface-fg-brand, #53fc18); }
.isl { background: color-mix(in srgb, var(--bg) 94%, transparent); border-radius: 16px; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
.hdr { display: flex; align-items: center; gap: 2px; height: 32px; padding-left: 8px; }
.hdr h2 { font-size: 16px; font-weight: 700; margin: 0 auto 0 0; white-space: nowrap; }
.ib { width: 32px; height: 32px; border-radius: 8px; display: grid; place-items: center; color: var(--sub); position: relative; flex: none; transition: background .15s, color .15s; }
.ib:hover { background: #ffffff14; color: var(--color-surface-fg-default, #fff); }
.ib svg { width: 17px; height: 17px; }
.ib.on { background: var(--card); color: var(--color-surface-fg-default, #fff); }
.ib.open { background: #33373d; color: var(--color-surface-fg-default, #fff); }
.ib .dot { position: absolute; top: 5px; right: 5px; width: 7px; height: 7px; border-radius: 50%; background: var(--green); box-shadow: 0 0 0 2px var(--bg); }
.tip { position: absolute; z-index: 30; pointer-events: none; padding: 5px 9px; border-radius: 7px; background: #2f3338; color: #fff; font-size: 12px; font-weight: 600; line-height: 1.25; white-space: nowrap; box-shadow: 0 6px 18px rgb(0 0 0 / 45%); animation: kmv-tip .12s ease-out; }
.tip[hidden] { display: none; }
@keyframes kmv-tip { from { opacity: 0; transform: translateY(-2px); } }
.ib .dot.seen { background: color-mix(in srgb, var(--sub) 55%, transparent); }
.card { background: var(--card); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; position: relative; }
.card.new { animation: arrive .35s cubic-bezier(.2,.8,.2,1); }
.card.press { cursor: pointer; }
.card.press:hover { background: color-mix(in srgb, var(--card) 88%, #fff); }
@keyframes arrive { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .card { animation: none; } }
.ch { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--sub); min-height: 22px; }
.ch > svg { width: 14px; height: 14px; flex: none; }
.ch .sent { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ch .t { font-weight: 600; }
.acts { margin-left: auto; display: flex; align-items: center; gap: 4px; flex: none; }
.x { width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; color: var(--sub); }
.x:hover { background: #ffffff1a; color: var(--color-surface-fg-default, #fff); }
.x svg { width: 15px; height: 15px; }
.mb { height: 24px; padding: 0 9px; border-radius: 7px; background: #33373d; font-size: 11.5px; font-weight: 700; }
.mb:hover { background: #3d4249; }
.who { color: var(--green); }
.txt { margin: 0; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.txt.all { display: block; }
.em { height: 1.5em; vertical-align: middle; margin: -.2em 0; }
.by { font-size: 12px; color: var(--sub); }
.q { margin: 0; font-weight: 700; line-height: 1.35; }
.ocs { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; flex-wrap: wrap; }
.oc { display: flex; gap: 5px; min-width: 0; } .oc span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc.win span { font-weight: 700; } .oc.win span::after { content: " ✓"; color: var(--green); }
.c0 { color: #5ce2b0; --c: #5ce2b0; } .c1 { color: #f0a4a4; --c: #f0a4a4; } .c2 { color: #8fb8ff; --c: #8fb8ff; } .c3 { color: #f2c46b; --c: #f2c46b; }
.bar { display: flex; gap: 2px; height: 4px; } .bar i { border-radius: 4px; background: var(--c); }
.opts { display: flex; flex-direction: column; gap: 4px; }
.opt { position: relative; display: flex; justify-content: space-between; gap: 8px; padding: 5px 8px; border-radius: 8px; background: linear-gradient(90deg, #ffffff17 var(--p), #ffffff08 var(--p)); font-size: 12.5px; }
.opt { align-items: center; } .opt .ol { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.opt .vc { flex: none; color: var(--sub); font-size: 11.5px; font-variant-numeric: tabular-nums; } .opt b { flex: none; min-width: 34px; text-align: right; font-variant-numeric: tabular-nums; }
.opt.mine { box-shadow: inset 0 0 0 1px var(--green); } .opt.win b { color: var(--green); }
.opt.vote { width: 100%; text-align: left; } .opt.vote:hover { box-shadow: inset 0 0 0 1px #ffffff59; } .card.press:has(.opt.vote:hover) { background: var(--card); } .opt.vote:focus-visible { outline: 2px solid var(--green); outline-offset: 1px; }
.gifts { display: flex; gap: 6px; overflow: hidden; }
.gift { flex: none; height: 28px; padding: 0 9px 0 4px; border-radius: 7px; border: 1px solid #e1b25e; display: flex; align-items: center; gap: 5px; font-weight: 700; font-size: 12px; background: linear-gradient(90deg, #3a3122 62%, var(--card) 62%); }
.gift i { width: 19px; height: 19px; border-radius: 50%; background: var(--green); }
/* a panel (the leaderboard, goals) is part of the island: the bar's box carries on down over the chat */
.ov { position: absolute; left: 0; right: 0; top: 100%; z-index: 3; background: var(--bg); border-radius: 0 0 16px 16px; padding: 2px 10px 10px; box-shadow: 0 18px 30px -14px #000c; display: flex; flex-direction: column; gap: 8px; max-height: 70vh; overflow-y: auto; }
.kmv:has(.ov) .isl { border-radius: 16px 16px 0 0; background: var(--bg); }
.seg { display: flex; background: #0006; border-radius: 10px; padding: 3px; gap: 2px; }
.seg button { flex: 1; text-align: center; padding: 5px 0; border-radius: 8px; font-size: 12px; font-weight: 600; color: var(--sub); }
.seg button.on { background: var(--card); color: var(--color-surface-fg-default, #fff); }
.lb { display: flex; flex-direction: column; gap: 2px; }
.lb > div { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 8px; }
.lb > div:nth-child(odd) { background: #ffffff08; }
.lb .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.r { width: 18px; height: 18px; border-radius: 6px; display: grid; place-items: center; font-size: 10.5px; font-weight: 800; color: #1a1300; flex: none; }
.r1 { background: #f2c46b; } .r2 { background: #c9ced4; } .r3 { background: #d99a6c; } .rn { color: var(--sub); }
.lb .n { margin-left: auto; flex-shrink: 0; white-space: nowrap; color: var(--sub); font-variant-numeric: tabular-nums; }
.none { color: var(--sub); text-align: center; padding: 10px 0; }
.goal { display: flex; flex-direction: column; gap: 5px; }
.goal + .goal { border-top: 1px solid var(--line); padding-top: 8px; }
.goal .v { font-size: 15px; font-weight: 700; } .goal .v span { color: var(--sub); }
.gbar { height: 4px; border-radius: 4px; background: #33373d; overflow: hidden; } .gbar i { display: block; height: 100%; background: #f2c46b; border-radius: 4px; }
.menu { position: absolute; right: 0; top: 46px; z-index: 4; min-width: 180px; background: var(--bg); border: 1px solid #2f3338; border-radius: 12px; padding: 5px; box-shadow: 0 14px 34px -10px #000b; display: flex; flex-direction: column; gap: 2px; }
.menu .ib { width: auto; height: 32px; display: flex; justify-content: flex-start; gap: 9px; padding: 0 9px; color: var(--color-surface-fg-default, #fff); font-size: 12.5px; }
.menu .ib svg { color: var(--sub); }
.menu .ib .dot { position: static; margin-left: auto; box-shadow: none; }
.confirm { gap: 8px; cursor: default; }
.confirm b { font-size: 13px; } .confirm small { color: var(--sub); font-size: 12px; line-height: 1.35; }
.confirm .row { display: flex; gap: 6px; justify-content: flex-end; }
.btn { height: 28px; padding: 0 12px; border-radius: 8px; font-size: 12px; font-weight: 700; background: #33373d; }
.btn.red { background: #e5484d; color: #fff; }
.compact .isl { padding: 5px; gap: 5px; border-radius: 12px; }
.compact .hdr { height: 26px; padding-left: 6px; } .compact .hdr h2 { font-size: 14px; }
.compact .ib { width: 26px; height: 26px; border-radius: 7px; } .compact .ib svg { width: 14px; height: 14px; } .compact .ib .dot { top: 3px; right: 3px; width: 6px; height: 6px; }
.compact .menu { top: 36px; } .compact .menu .ib { height: 28px; }
.compact .card { padding: 6px 9px; gap: 4px; border-radius: 10px; }
.compact .ch { font-size: 11px; min-height: 20px; } .compact .txt, .compact .q { font-size: 12px; } .compact .ocs, .compact .opt { font-size: 11.5px; }
.compact .gift { height: 24px; font-size: 11px; } .compact .gift i { width: 16px; height: 16px; }
.compact .ov { padding: 1px 8px 8px; gap: 6px; border-radius: 0 0 12px 12px; } .kmv.compact:has(.ov) .isl { border-radius: 12px 12px 0 0; }
.kmv-hl { outline: 2px solid var(--green); outline-offset: 2px; border-radius: 9px; }
`;

/* In Kick's chat page: the island, with Kick's own hidden (chatCss in sites/kick/site.js: while <html data-kmv-island>,
   Kick's shows only while its detail page is open, and ours hides then). cfg: the settings (kickIslandModel's, and qe:
   Always show quick emotes; on: the improved island). api: kickApi (in-site/api.js), for a vote on the poll. Run again with new settings. Without Kick's cache (its page has
   changed), Kick's own island stays. */
function kickIslandAgent(cfg, read, model, draw, css, icons, api){
  const S = window.__kmvIsland || (window.__kmvIsland = {});
  const de = document.documentElement;
  Object.assign(S, { cfg, read, model, draw, icons, api });
  de.toggleAttribute('data-kmv-qe', !!cfg.qe);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const kickIsland = () => document.querySelector('[data-island]');
  const kickButton = kind => document.querySelector(`[data-island] button[data-activity="${kind}"]`);
  const chattersButton = () => { const s = document.querySelector('[data-island] [data-header] svg[data-ds-icon="PeopleGroup"]'); return s && s.closest('button'); };
  // While Kick's active chatters list is open, its island's header has a button back to the chat instead
  const liveChatButton = () => { const s = document.querySelector('[data-island] [data-header] svg[data-ds-icon="ChatOutline"]'); return s && s.closest('button'); };
  if (!S.started){
    S.started = true;
    try { S.st = JSON.parse(localStorage.getItem('kmvIsland') || '{}') || {}; } catch { S.st = {}; }
    S.saved = '';
    S.save = () => {
      const { panel, menu, confirm, boardSel, ...keep } = S.st;
      const t = JSON.stringify(keep);
      if (t !== S.saved){ S.saved = t; try { localStorage.setItem('kmvIsland', t); } catch {} }
    };
    // Kick's QueryClient, from its React tree
    S.findQc = el => {
      const k = el && Object.keys(el).find(n => n.startsWith('__reactFiber$'));
      let f = k && el[k];
      for (let i = 0; f && i < 500; i++, f = f.return){
        const c = f.memoizedProps && f.memoizedProps.client;
        if (c && typeof c.getQueryCache === 'function') return c;
      }
      return null;
    };
    S.off = () => { de.removeAttribute('data-kmv-island'); if (S.host) S.host.remove(); };
    S.update = act => {
      const c = S.cfg;
      if (!c.on){ S.off(); return; }
      const isl = kickIsland();
      if (!S.qc && isl) S.qc = S.findQc(isl);
      if (S.qc && !S.unsub){ try { S.unsub = S.qc.getQueryCache().subscribe(() => S.soon()); } catch {} }
      if (!S.qc || !isl){ S.off(); return; }
      if (!S.host){
        S.host = document.createElement('div');
        S.host.id = 'kmv-island';
        S.host.style.cssText = 'display:block;position:relative;z-index:2;flex:none;margin:8px auto 0;width:calc(100% - 1.25rem);max-width:30rem';
        S.root = S.host.attachShadow({ mode: 'open' });
        try { const sh = new CSSStyleSheet(); sh.replaceSync(css); S.root.adoptedStyleSheets = [sh]; } catch {}
        new ResizeObserver(() => S.soon()).observe(S.host);
      }
      if (S.host.nextElementSibling !== isl) isl.before(S.host);
      de.setAttribute('data-kmv-island', '');
      let d;
      try {
        const now = Date.now();
        d = S.read(S.qc.getQueryCache().getAll().map(q => [q.queryKey, q.state && q.state.data, q.state && q.state.dataUpdatedAt]), now);
        d.chattersOpen = !!liveChatButton();
        d.chatters = d.chattersOpen || !!chattersButton();
        d.signedIn = /(?:^|;\s*)session_token=/.test(document.cookie);
        const r = S.model(d, c, S.st, now, S.host.clientWidth || isl.clientWidth || 320, act);
        S.st = r.st; S.save();
        const sig = JSON.stringify(r.view);
        if (sig !== S.sig){ S.sig = sig; S.draw(S.root, r.view, S.act, S.icons); }
      } catch (e) { console.warn('[kmv] island', e); S.off(); }
    };
    S.soon = () => { if (S.timer) return; S.timer = setTimeout(() => { S.timer = null; S.update(); }, 120); };
    // Pinned messages are unpinned with Kick's own Unpin, on its pin page, kept out of sight meanwhile
    S.unpin = async () => {
      de.setAttribute('data-kmv-quiet', '');
      try {
        const b = kickButton('pinned_message');
        if (!b) return false;
        b.click();
        for (let i = 0; i < 30; i++){
          await wait(100);
          const det = document.querySelector('[data-island] [data-detail]');
          const u = det && [...det.querySelectorAll('button')].filter(x => !x.closest('[data-detail-header], [data-testid="pinned-message-content"], [data-testid="sent-by"], [data-testid="pinned-by"]')
            && !x.hasAttribute('data-prevent-expand') && !x.getAttribute('aria-label') && x.textContent.trim()).pop();
          if (!u) continue;
          u.click();
          await wait(400);
          const back = det.querySelector('[data-detail-header] button');
          if (back && det.isConnected) back.click();
          return true;
        }
        const back = document.querySelector('[data-island] [data-detail] [data-detail-header] button');
        if (back) back.click();
        return false;
      } finally { await wait(150); de.removeAttribute('data-kmv-quiet'); }
    };
    // A vote on the poll, as Kick's own makes it: shown straight away in Kick's cache (and so here), and taken back if Kick
    // says no
    S.vote = async id => {
      const q = S.qc && S.qc.getQueryCache().getAll().find(q => Array.isArray(q.queryKey) && q.queryKey[0] === 'Poll' && q.queryKey[1] === 'get'
        && q.state.data && q.state.data.data && q.state.data.data.poll);
      if (!q) return;
      const was = q.state.data, poll = was.data.poll, slug = q.queryKey[2], opt = Number(id);
      if (poll.has_voted || poll.voted_option_id != null || typeof slug !== 'string') return;
      const left = Math.max(0, Math.round(poll.remaining - (Date.now() - q.state.dataUpdatedAt) / 1000));   // (its time left, from now)
      S.qc.setQueryData(q.queryKey, { ...was, data: { ...was.data, poll: { ...poll, remaining: left, has_voted: true, voted_option_id: opt,
        options: poll.options.map(o => o.id === opt ? { ...o, votes: o.votes + 1 } : o) } } });
      const r = await S.api(location.origin + '/api/v2/channels/' + encodeURIComponent(slug) + '/polls/vote', 'POST', { id: opt });
      if (!r.ok){   // (as before it, then Kick's as it is now)
        console.warn('[kmv] island: the vote failed', r.status, r.message);
        S.qc.setQueryData(q.queryKey, { ...was, data: { ...was.data, poll: { ...poll, remaining: left } } });
        S.qc.invalidateQueries({ queryKey: q.queryKey });
      }
    };
    S.act = (type, arg) => {
      const KIND = { pin: 'pinned_message', prediction: 'prediction', poll: 'poll' };
      if ((type === 'icon' || type === 'menuItem') && arg === 'chatters'){   // Kick's own list: opened, or closed again
        const b = liveChatButton() || chattersButton();
        if (b) b.click();
        setTimeout(() => S.update(), 150);
      } else if (type === 'icon' || type === 'menuItem'){   // another icon closes Kick's chatters list first
        const b = liveChatButton();
        if (b){ b.click(); setTimeout(() => S.update(), 150); }
      }
      if (type === 'open'){ const b = kickButton(KIND[arg]); if (b) b.click(); return; }
      if (type === 'gift'){ const g = document.querySelector(`[data-island] [data-gift="${CSS.escape(arg)}"]`); const b = g && (g.matches('button') ? g : g.querySelector('button')); if (b) b.click(); return; }
      if (type === 'manage'){
        if (arg === 'prediction') console.log('__kmv:kick-island ' + JSON.stringify({ manage: 'prediction' }));
        else { const b = kickButton('poll'); if (b) b.click(); }
        return;
      }
      if (type === 'vote'){ S.vote(arg); return; }
      if (type === 'unpinYes'){ S.unpin().then(() => S.update({ type: 'unpinDone' })); return; }
      S.update({ type, arg });
    };
    // Esc, or a press outside it, closes its panel or ⋯ menu
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (S.st.panel || S.st.menu){ e.preventDefault(); e.stopPropagation(); S.update({ type: 'close' }); return; }
      // (and Kick's active chatters list, unless you're typing)
      const b = S.cfg.on && S.host && S.host.isConnected && liveChatButton(), t = e.target;
      if (b && !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))){ e.preventDefault(); e.stopPropagation(); b.click(); setTimeout(() => S.update(), 150); }
    }, true);
    document.addEventListener('pointerdown', e => {
      if ((S.st.panel || S.st.menu) && S.host && !e.composedPath().includes(S.host)) S.update({ type: 'close' });
    }, true);
    setInterval(() => S.update(), 1000);   // (countdowns, and Kick rebuilding its chat)
  }
  S.sig = '';
  S.update();
}

export { KICK_ISLAND_CSS, KICK_ISLAND_ICONS, kickIslandAgent, kickIslandDraw, kickIslandModel, kickIslandRead };
