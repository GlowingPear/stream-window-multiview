import { $, wins } from '../../core.js';
import { PLAT_NAME, platOf } from '../../platforms/platforms.js';
import { commands } from '../../shared/commands.js';
import { DESKTOP } from '../../shared/env.js';
import { fromSite } from '../../shared/incoming.js';
import { orderList } from '../../shared/order-list.js';
import { settings } from '../../shared/settings.js';
import { store } from '../../shared/store.js';
import { kickApi } from './in-site/api.js';
import { KICK_ISLAND_CSS, KICK_ISLAND_ICONS, kickIslandAgent, kickIslandDraw, kickIslandModel, kickIslandRead } from './in-site/island.js';
import { openPredictionForm } from './prediction.js';
import { wireTabs } from '../../toolbar/toolbar.js';
import { runIn } from '../../windows/view.js';

/* Settings › Kick: its chat box (Always show quick emotes) and the improved activity island (in-site/island.js), with
   a live preview of the island drawn from made-up data, and the island's bar icons in the same list as Settings ›
   Windows › Title bar buttons (shared/order-list.js). Each Kick chat gets the settings as it loads, and again when
   they change (applyKickChat, from windows/views.js). */

// The island's bar icons: [key, name, when it shows]
const KK_BAR = [
  ['board', 'Leaderboard', 'when the channel has one'],
  ['goals', 'Goals', 'while the channel has a goal'],
  ['gifts', 'Pinned gifts', 'while there are some'],
  ['chatters', 'Active chatters', 'opens the list of who\'s chatting'],
  ['predict', 'Predictions', 'while one is running'],
  ['poll', 'Polls', 'while one is running'],
  ['pin', 'Pinned message', 'while there is one']
];
const KK_BAR_NAME = Object.fromEntries(KK_BAR.map(([k, n]) => [k, n]));
const KK_BAR_DEFAULT = { order: KK_BAR.map(b => b[0]), never: ['predict', 'poll', 'pin'], always: [], hidden: [] };
const KK_BAR_CHOICES = [
  ['never', 'Never in ⋯', 'On the bar next to ⋯ whenever it shows, however narrow the chat (three at most: a fourth moves the first back to When out of room)'],
  ['room', 'When out of room', 'On the bar while it fits, in ⋯ when the chat is narrow (from the left)'],
  ['always', 'Always in ⋯', 'Only in the ⋯ menu'],
  ['hidden', 'Hidden', 'Not on the bar, nor in ⋯']
];
const KK_MAX_NEVER = 3;
// The switches and lists on the page, by their setting (each element's id is its setting's name): [key, kind, default]
const KK_FIELDS = [
  ['kickQuickEmotes', 'flag', true], ['kickIsland', 'flag', false],
  ['kickIslandPins', 'flag', true], ['kickIslandPredictions', 'flag', true], ['kickIslandPolls', 'flag', true],
  ['kickIslandGifts', 'flag', true], ['kickIslandGiftsAgain', 'flag', true], ['kickIslandPinLines', 'text', '3'],
  ['kickIslandPinnedBy', 'flag', true], ['kickIslandModButtons', 'flag', true], ['kickIslandBoard', 'text', 'last'],
  ['kickIslandCompact', 'flag', false], ['kickIslandDotsSeen', 'text', 'grey']
];
const KK_KEYS = [...KK_FIELDS.map(f => f[0]), 'kickIslandBar'];

// The bar's icons as saved: { order, never (three at most), always, hidden }, with anything unknown left out and any
// icon missing from the order added at its end. Polls had Predictions' icon until it got its own: saved before that,
// it comes after Predictions, placed as Predictions is
function islandBar(){
  const v = settings.json('kickIslandBar', null) || {}, keys = KK_BAR.map(b => b[0]);
  const ok = a => Array.isArray(a) ? a.filter(k => keys.includes(k)) : null;
  const saved = ok(v.order) || [];
  if (saved.includes('predict') && !saved.includes('poll')){
    saved.splice(saved.indexOf('predict') + 1, 0, 'poll');
    ['never', 'always', 'hidden'].forEach(n => { if (Array.isArray(v[n]) && v[n].includes('predict')) v[n] = [...v[n], 'poll']; });
  }
  const order = [...new Set([...saved, ...KK_BAR_DEFAULT.order])];
  const never = [...new Set(ok(v.never) || KK_BAR_DEFAULT.never)].slice(-KK_MAX_NEVER);
  const always = (ok(v.always) || []).filter(k => !never.includes(k));
  const hidden = (ok(v.hidden) || []).filter(k => !never.includes(k) && !always.includes(k));
  return { order, never, always, hidden };
}
const kkBarChoice = (bar, k) => bar.never.includes(k) ? 'never' : bar.always.includes(k) ? 'always' : bar.hidden.includes(k) ? 'hidden' : 'room';
const kkBarKeys = bar => [...bar.order.filter(k => !bar.never.includes(k)), ...bar.order.filter(k => bar.never.includes(k))];
const kkSaveBar = bar => { settings.set('kickIslandBar', bar); kkChanged(); };
function setBarChoice(k, c){
  const bar = islandBar();
  ['never', 'always', 'hidden'].forEach(n => { bar[n] = bar[n].filter(x => x !== k); });
  if (c !== 'room') bar[c].push(k);
  if (bar.never.length > KK_MAX_NEVER) bar.never.shift();   // (the oldest goes back to When out of room)
  kkSaveBar(bar);
}
function moveBarIcon(k, to, after){
  const bar = islandBar(), order = bar.order.filter(x => x !== k);
  order.splice(order.indexOf(to) + (after ? 1 : 0), 0, k);
  bar.order = order; kkSaveBar(bar);
}
const kkResetBar = () => { settings.remove('kickIslandBar'); kkChanged(); };

// The settings, as the island's script takes them (in-site/island.js: kickIslandAgent and kickIslandModel)
function islandCfg(){
  const f = (k, on) => settings.flag(k, on);
  return {
    qe: f('kickQuickEmotes', true), on: f('kickIsland', false),
    auto: { pin: f('kickIslandPins', true), prediction: f('kickIslandPredictions', true), poll: f('kickIslandPolls', true), gifts: f('kickIslandGifts', true) },
    giftsAgain: f('kickIslandGiftsAgain', true), pinLines: +settings.text('kickIslandPinLines', '3') || 0, pinnedBy: f('kickIslandPinnedBy', true),
    modButtons: f('kickIslandModButtons', true), board: settings.text('kickIslandBoard', 'last'), compact: f('kickIslandCompact', false), dotsSeen: settings.text('kickIslandDotsSeen', 'grey'), bar: islandBar()
  };
}
const kkAgentJs = () => `(${kickIslandAgent})(${JSON.stringify(islandCfg())}, ${kickIslandRead}, ${kickIslandModel}, ${kickIslandDraw}, ${JSON.stringify(KICK_ISLAND_CSS)}, ${JSON.stringify(KICK_ISLAND_ICONS)}, ${kickApi})`;
// One Kick chat: as it loads (windows/views.js), and again when the settings change
function applyKickChat(w, view = w && w.ready && w.view){
  if (!DESKTOP || !w || w.kind !== 'chat' || !view || platOf(w.channel) !== 'kick') return;
  runIn(view, kkAgentJs());
}
const applyKickChats = () => wins.forEach(w => applyKickChat(w));
const kkChanged = () => { store.changed('kickOptions'); applyKickChats(); };

/* ---- The preview: the real island, from made-up data ---- */
const KK_NAMES = ['mossy_rock', 'pear_fan', 'quiet_fox', 'tall_tree', 'river_stone', 'lucky_pebble', 'night_owl', 'amber_leaf', 'cloud_nine', 'stone_cold'];
const kkBoard = (k, ns) => ns.map((n, i) => ({ name: KK_NAMES[(i + k) % KK_NAMES.length], n }));
function kkFakeData(now, mod, poll){
  return {
    mod, chatters: true, signedIn: true,
    pin: { id: '1', sender: { name: 'night_owl', color: null }, at: now - 9 * 60000, by: { name: 'river_stone', color: '#7fd0ff', broadcaster: false },
      text: 'Tournament starts Wednesday at 6pm. Sign up for the community bracket with the link in the panels, and bring a friend: teams of two, three rounds, and the final on stream.' },
    prediction: poll ? null : { id: '7', title: 'Who wins the next round?', state: 'ACTIVE', endsAt: now + 161000, endedAt: null, winner: null,
      outcomes: [{ id: 'a', title: 'Blue team', amount: 5800, votes: 31 }, { id: 'b', title: 'Red team', amount: 4200, votes: 22 }] },
    poll: poll ? { key: 'Next game?', title: 'What do we play next?', endsAt: now + 74000, until: now + 104000, voted: null,
      options: [{ id: '1', label: 'Chess', votes: 48 }, { id: '2', label: 'Racing', votes: 31 }, { id: '3', label: 'Puzzles', votes: 12 }] } : null,
    goals: [{ type: 'subscriptions', current: 2719, target: 5000 }, { type: 'followers', current: 18240, target: 20000 }],
    board: { gifts: { week: kkBoard(0, [55, 25, 10, 8, 5, 3]), month: kkBoard(2, [140, 96, 51, 40, 22, 18, 9, 6]), all: kkBoard(4, [2210, 1580, 960, 700, 512, 330, 280, 120, 90, 64]) },
      kicks: { week: kkBoard(1, [5000, 2500, 1200, 900]), month: kkBoard(3, [24000, 11000, 6500, 4000, 2600]), all: kkBoard(5, [1824500, 180000, 96000, 54000, 31000, 12000, 8800]) } },
    gifts: [{ id: 'g1', name: 'Rage Quit', amount: 10000, at: now - 60000, sender: 'lucky_pebble' }, { id: 'g2', name: 'Full Send', amount: 5000, at: now - 120000, sender: 'amber_leaf' },
      { id: 'g3', name: 'Hype', amount: 500, at: now - 300000, sender: 'cloud_nine' }]
  };
}
// What pointing at a setting lights up: the parts it changes, or opens them to show it
const KK_LIGHTS = { 'card-pin': ['card-pin', 'icon-pin'], 'card-prediction': ['card-prediction', 'icon-predict'], 'card-poll': ['card-poll', 'icon-poll'],
  gifts: ['gifts', 'icon-gifts'], lines: ['lines'], by: ['by'], mod: ['mod'], 'panel-board': ['panel-board', 'icon-board'], compact: [], dot: ['icon-pin'] };
let kkCardsPv, kkBarPv, kkCardsSt = {}, kkBarSt = {}, kkLight = null, kkAsMod = true, kkBarWidth = 340, kkBarList;
const kkStage = el => {
  if (!el.shadowRoot){
    const root = el.attachShadow({ mode: 'open' }), sheet = new CSSStyleSheet();
    sheet.replaceSync(KICK_ISLAND_CSS); root.adoptedStyleSheets = [sheet];
  }
  return el.shadowRoot;
};
// The preview is drawn smaller (its CSS zoom): the island's own width, at its size in Kick
const cardsWidth = () => { const box = kkCardsPv.parentElement; return box.clientWidth ? Math.round((box.clientWidth - 10) / (parseFloat(getComputedStyle(kkCardsPv).zoom) || 1)) : 0; };
// The Cards & panels preview: what's on, with the part you're pointing at lit
function drawCardsPreview(act){
  if (!kkCardsPv) return;
  const now = Date.now(), cfg = islandCfg(), d = kkFakeData(now, kkAsMod, kkLight === 'card-poll');
  // pointing at a setting: what it's about, open (a fresh look, so your presses in the preview come back after)
  let st = kkCardsSt;
  if (kkLight){
    st = kkLight === 'panel-board' ? { ...JSON.parse(JSON.stringify(kkCardsSt)), panel: 'board', boardSel: null, menu: false } : {};
    if (['card-pin', 'lines', 'by', 'mod'].includes(kkLight)) cfg.auto.pin = true;
    if (kkLight === 'card-prediction' || kkLight === 'mod') cfg.auto.prediction = true;
    if (kkLight === 'card-poll') cfg.auto.poll = true;
    if (kkLight === 'gifts') cfg.auto.gifts = true;
    if (kkLight === 'by' || kkLight === 'mod') d.mod = true;
    if (kkLight === 'compact') cfg.compact = true;
    if (kkLight === 'dot'){   // the pin, seen and then hidden: its icon's dot as set
      cfg.auto.pin = cfg.auto.prediction = true;
      st = kickIslandModel(d, cfg, kickIslandModel(d, cfg, {}, now, cardsWidth() || 320, null).st, now, cardsWidth() || 320, { type: 'hide', arg: 'pin' }).st;
    }
  }
  const r = kickIslandModel(d, cfg, st, now, cardsWidth() || 320, kkLight ? null : act);
  if (!kkLight) kkCardsSt = r.st;
  const root = kkStage(kkCardsPv);
  kickIslandDraw(root, r.view, (type, arg) => { const a = kkPreviewAct(type, arg); if (a){ kkLight = null; drawCardsPreview(a); } }, KICK_ISLAND_ICONS);
  (KK_LIGHTS[kkLight] || []).forEach(p => root.querySelectorAll(`[data-part~="${p}"]`).forEach(e => e.classList.add('kmv-hl')));
}
// A press in a preview: what it does here (Kick's own pages and the prediction window aren't in the preview)
const kkPreviewAct = (type, arg) => type === 'unpinYes' ? { type: 'unpinDone' } : ['open', 'manage', 'gift', 'vote'].includes(type) ? null : { type, arg };
// The Bar icons preview: just the bar, at the slider's width
function drawBarPreview(act){
  if (!kkBarPv) return;
  const now = Date.now(), cfg = { ...islandCfg(), auto: {} };
  kkBarPv.style.width = kkBarWidth + 'px';
  const r = kickIslandModel({ ...kkFakeData(now, true, false), poll: kkFakeData(now, true, true).poll }, cfg, kkBarSt, now, kkBarWidth, act && act.type === 'icon' && act.arg !== 'board' && act.arg !== 'goals' ? null : act);
  kkBarSt = r.st;
  r.view.cards = []; r.view.gifts = null;
  [...r.view.bar.items, ...r.view.bar.menu].forEach(it => { it.dot = false; it.on = it.on && (it.k === 'board' || it.k === 'goals'); });
  r.view.bar.moreDot = false;
  kickIslandDraw(kkStage(kkBarPv), r.view, (type, arg) => { const a = kkPreviewAct(type, arg); if (a) drawBarPreview(a); }, KICK_ISLAND_ICONS);
}

let kkFields;
function renderKickPane(){
  if (!kkFields) return;
  KK_FIELDS.forEach(([k, kind, def]) => {
    const el = kkFields[k]; if (!el) return;
    if (kind === 'flag') el.checked = settings.flag(k, def); else el.value = settings.text(k, def);
  });
  const on = settings.flag('kickIsland', false);
  $('#kickIslandRest').classList.toggle('off', !on);
  $('#kickIslandOff').hidden = on;
  $('#kickIslandRest .kk-subrow').classList.toggle('st-dim', !settings.flag('kickIslandGifts', true));
  kkCardsSt = {};
  drawCardsPreview();
  if (kkBarList) kkBarList.render();
}

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  if (!$('#kickTabs')) return;
  kkFields = Object.fromEntries(KK_FIELDS.map(([k]) => [k, $('#' + k)]));
  KK_FIELDS.forEach(([k, kind]) => kkFields[k].addEventListener('change', () => {
    settings.set(k, kind === 'flag' ? kkFields[k].checked : kkFields[k].value);
    kkChanged();
  }));
  $('#kickIslandOn').addEventListener('click', () => { settings.set('kickIsland', true); kkChanged(); });
  wireTabs($('#kickTabs'), t => { document.querySelectorAll('#settingsDlg .kk-tab').forEach(p => { p.hidden = p.dataset.t !== t; }); renderKickPane(); });
  wireTabs($('#kickIslandTabs'), t => { document.querySelectorAll('#settingsDlg .kk-sub').forEach(p => { p.hidden = p.dataset.t !== t; }); renderKickPane(); });
  kkCardsPv = $('#kickIslandPreview'); kkBarPv = $('#kickBarPreview');
  // drawn at its width, once its tab shows (the chat box around it: its own height changes as it draws)
  let seenW = 0;
  new ResizeObserver(() => { const w = cardsWidth(); if (w !== seenW){ seenW = w; drawCardsPreview(); } }).observe(kkCardsPv.parentElement);
  // As a mod / Viewer
  $('#kickPreviewWho').addEventListener('click', e => {
    const b = e.target.closest('[data-who]'); if (!b) return;
    kkAsMod = b.dataset.who === 'mod';
    $('#kickPreviewWho').querySelectorAll('[data-who]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    drawCardsPreview();
  });
  // Pointing at a setting lights up what it changes
  document.querySelectorAll('#settingsDlg .kk-cols [data-hl]').forEach(row => {
    row.addEventListener('pointerenter', () => { kkLight = row.dataset.hl; drawCardsPreview(); });
    row.addEventListener('pointerleave', () => { if (kkLight === row.dataset.hl){ kkLight = null; drawCardsPreview(); } });
  });
  const width = $('#kickBarWidth');
  width.addEventListener('input', () => { kkBarWidth = +width.value; $('#kickBarWidthN').textContent = kkBarWidth + ' px'; drawBarPreview(); });
  // a press outside a preview closes its ⋯ menu or panel
  $('#settingsDlg').addEventListener('pointerdown', e => {
    if (kkBarSt.menu || kkBarSt.panel){ if (!e.composedPath().includes(kkBarPv)) drawBarPreview({ type: 'close' }); }
    if ((kkCardsSt.menu || kkCardsSt.panel) && !e.composedPath().includes(kkCardsPv)) drawCardsPreview({ type: 'close' });
  });
  kkBarList = orderList($('#kickBarList'), {
    keys: () => kkBarKeys(islandBar()),
    row: k => { const [, name, when] = KK_BAR.find(b => b[0] === k); return { name, sub: when, icon: KICK_ISLAND_ICONS[k] }; },
    choices: KK_BAR_CHOICES, choiceOf: k => kkBarChoice(islandBar(), k), pinned: k => islandBar().never.includes(k),   // (its line stays when it shows: a Never in ⋯ icon is on the bar only then)
    label: name => `${name}: in the ⋯ menu`, cmd: (k, v) => `kickbar.${k}.${v}`, choose: setBarChoice, move: moveBarIcon, preview: kkBarPv, drawPreview: () => drawBarPreview()
  });
  $('#kickBarReset').onclick = kkResetBar;
  settings.onChange(KK_KEYS, () => { store.changed('kickOptions'); applyKickChats(); });   // the other window, or Settings › Sync
  store.watch('kickOptions', () => renderKickPane());
  // each icon's choice, from the search box: "Never in ⋯: Pinned message"
  commands.provide('kickBar', () => KK_BAR.flatMap(([k, name]) => KK_BAR_CHOICES.map(([v, label]) => ({
    id: `kickbar.${k}.${v}`, kind: 'setting', group: 'Settings', title: `${label}: ${name}`, sub: `Settings › ${PLAT_NAME.kick} › Activity island › Bar icons`,
    words: ['activity island', 'island', 'icon', 'menu'], icon: 'kickK', disabled: () => kkBarChoice(islandBar(), k) === v && 'Already chosen', run: () => setBarChoice(k, v) }))));
  // Manage on a prediction's card: the app's own prediction window (sites/kick/prediction.js)
  fromSite('kick-island', (w, json) => {
    let m; try { m = JSON.parse(json); } catch { return; }
    if (m && m.manage === 'prediction' && w.kind === 'chat') openPredictionForm(w);
  });
  renderKickPane();
  window.kickIsland = { cfg: islandCfg, bar: islandBar, setBarChoice, KK_BAR_NAME };   // for the tests
}

export { applyKickChat, init };
