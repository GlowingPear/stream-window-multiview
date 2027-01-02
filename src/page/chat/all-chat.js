import { alerts, clearAlert } from '../alerts/alerts.js';
import { flaggedFrom, heldHandled } from '../alerts/flagged.js';
import { revealChat } from '../alerts/spam-alerts.js';
import { SmvSpam } from '../alerts/spam.js';
import { emoteBox } from './all-box.js';
import { SMILEY, addonEmotes, emoteCache, forgetEmotes, openEmotePicker, pastedEmotes, pickEmote, refreshEmotes,
  renderEmoteList, renderRecent, suggestEmote, useRecent, withEmotes } from './all-emotes.js';
import { chatLoaded, healthState, noteRaw, noteSend, reportHealth } from './all-health.js';
import { blowOn, blowUp } from './blow-up.js';
import { feedLoaded, fromFeed } from './chat-feed.js';
import { chatBoxName } from './chat-name.js';
import { chatZoom } from './chat-zoom.js';
import { sampleIn } from './event-samples.js';
import { feedParse } from './feed-parse.js';
import { botTargets } from './shoutout-text.js';
import { shoutHere, shoutOut, shoutTag, soHeard, soOutWhy, soPersonOf, soSentAt } from './shoutout.js';
import { autoTrFor, translateChat } from './translate.js';
import { saveEmote } from './view-menu.js';
import { showWhy } from './why-alert.js';
import { wins } from '../core.js';
import { badgesAgent, feedAgent, lineProbe, messageHtml, modesAgent, pinAgent, profileAgent, shownAgent } from '../in-site/feed.js';
import { heldAgent, modAgent } from '../in-site/mod.js';
import { sendAgent, sentAgent } from '../in-site/send.js';
import { addParsed } from '../layout/placement.js';
import { mentMuted, mentOn, mentWords, myNameOn, readChat, syncAtBtn } from '../panels/bell/bell.js';
import { infoFor, isSaved, toggleSaved } from '../panels/channels/channels.js';
import { copyWinState, devOn, inspectWin } from '../panels/developer/developer.js';
import { openExtMenu } from '../panels/extensions/extensions.js';
import { accountsOf, chBadge, chanOpt, nameOf, optFor, setChanOpt, siteName, siteNo, siteNum, streamerBots,
  streamerOf } from '../platforms/linked.js';
import { PLAT_NAME, chLabel, heldByOf, heldWho, isVideo, modIs, modUrl, openModView, platOf, platform, popUp,
  rememberName, shoutSites, siteBadge, siteNames, siteWith } from '../platforms/platforms.js';
import { ask } from '../shared/ask.js';
import { element } from '../shared/element.js';
import { DESKTOP, keyName } from '../shared/env.js';
import { flash } from '../shared/flash.js';
import { flyouts } from '../shared/flyout.js';
import { icon } from '../shared/icons.js';
import { fromSite } from '../shared/incoming.js';
import { closeOnOutside } from '../shared/popover.js';
import { settings } from '../shared/settings.js';
import { store } from '../shared/store.js';
import { soon, winTimer } from '../shared/timers.js';
import { emoteLook, inSiteCall, inSiteOf, modesJs, sendSpec } from '../sites/in-site.js';
import { KICK_PAGE_CMDS, kickCmdHeard } from '../sites/kick/commands.js';
import { askKick, openInBrowser } from '../sites/kick/panel.js';
import { PLATFORMS } from '../sites/sites.js';
import { sendFoundNoBox } from '../toolbar/login-lost.js';
import { addTab, cycleTabs, drawTab, frameOf, leaderOf, renderSiteTabs, showTab, syncFrameAlert, tabChannels } from '../windows/frames.js';
import { likeHelp, toggleLike } from '../windows/likes.js';
import { askIn, pressIn, runIn, viewId, zoomOf } from '../windows/view.js';
import { copyEmote, emoteOn, freshEmotes, newEmotesOn, reloadWin } from '../windows/views.js';
import { syncModBtn } from '../windows/windows.js';

/* ---- ALL: a linked streamer's Kick, Twitch, YouTube and Rumble chats as one list (issue #203) ----
   An ALL tab before the site tabs of a linked streamer's chat window. It covers the chat you watched with the app's
   own list; the site tabs stay as they are (loaded, playing their part), and clicking one shows that site's chat
   again. The messages come from each site's own connection, heard inside its chat page (in-site/feed.js, read by
   chat/feed-parse.js): while the window has an ALL tab (also while a site's tab shows, so going back to ALL misses
   nothing), and only from the tabs that are open (an offline site's isn't loaded).
   Each line has its site's icon and the sender's badges. Messages to you are marked (an @ green, a reply blue),
   bots on the app's chat bot list or the streamer's own are a line each with the text hidden (Show opens one),
   and a deleted message stays struck through with who or what deleted it (Kick's AI moderation and its rule). */
const MAX = 400;                       // lines kept for each streamer
const feeds = new Map();               // streamer id -> { msgs: [], byId: Map }
let botsShown = false;                 // "Bots: shown" (the chip; a saved setting)
let hypeShown = true;                  // Twitch's hype train strip (the filter menu; a saved setting)
let hiddenSites = {};                  // the sites each streamer's ALL hides (its K / T / Y switches): { [streamer id]: ['kick', …] }
let eventsMode = 'short';              // subs, gifts, raids, Super Chats: 'short' (one line), 'full' (the site's words) or 'hidden'

// Whose ALL a chat is in: its linked streamer, or, for a channel that isn't linked with its own ALL on (Channel settings),
// a streamer of one ('c:<channel>'), the same one each time it's asked for
const solos = new Map();
function ownerOf(ch){
  const s = streamerOf(ch); if (s || !ch || chanOpt(ch, 'allTab') !== true || isVideo(ch)) return s;
  if (!solos.has(ch)) solos.set(ch, { id: 'c:' + ch, name: '', main: ch, accounts: [ch], solo: true });
  return solos.get(ch);
}
// Whether a window has an ALL tab: a chat window of a linked streamer with tabs for more than one site, or of a channel
// with its own ALL on
function allTabFor(w){
  if (!w || w.kind !== 'chat' || !ownerOf(w.channel)) return false;
  const lead = leaderOf(w);
  if (ownerOf(w.channel).solo) return !lead.split && !lead.sbs;   // (its own choice: on)
  return optFor(w.channel, 'allTab') !== false && !lead.split && !lead.sbs && tabChannels(w).length > 1;   // (Settings › Linked channels, or their own choice on their card)
}
const allOpen = () => { const l = settings.json('allOpen', []); return Array.isArray(l) ? l : []; };
// Whether ALL is what the window shows (remembered for each streamer)
const allOn = w => allTabFor(w) && allOpen().includes(ownerOf(w.channel).id);
// Channel settings › ALL tab of a channel that isn't linked: on shows it in its window straight away; off forgets it
function setSoloAll(ch, on){
  const id = 'c:' + ch, list = allOpen().filter(x => x !== id);
  settings.set('allOpen', on ? [...list, id] : list);
  setChanOpt(ch, 'allTab', !!on);
}
function setAll(w, on){
  const s = ownerOf(w.channel); if (!s) return;
  const list = allOpen().filter(id => id !== s.id);
  settings.set('allOpen', on ? [...list, s.id] : list);
  syncAll();
  frameOf(w).forEach(renderSiteTabs);
  store.changed('tabs');
  if (on) leaderOf(w).el.querySelector('.all-list')?.focus({ preventScroll: true });
}
const feedOf = s => { let f = feeds.get(s.id); if (!f){ f = { msgs: [], byId: new Map(), pins: [] }; feeds.set(s.id, f); } return f; };

/* ---- what the chats hand over ---- */
// Your name on that site: messages to it are marked
const meOn = site => myNameOn(site).toLowerCase();
// What a site's chat has that ALL reads beyond its messages (its module's `chat`)
const chatHas = site => (PLATFORMS[site] || {}).chat || {};
const appBots = ch => [...(alerts.mention.bots || SmvSpam.BOTS), ...streamerBots(ch)];
const isBot = m => SmvSpam.ignored(m.sender, appBots(m.ch));
// The chat bot lists changed (Settings › Chat › Chat bots, a streamer's own): the messages already here checked again
function botsChanged(){
  let any = false;
  feeds.forEach(f => f.msgs.forEach(m => { if (m.kind !== 'message') return; const b = isBot(m); if (b !== !!m.bot){ m.bot = b; any = true; } }));
  if (any) redrawAll();
}
// A line one chat relays from the streamer's chat on another site (Antislave's carries the streamer's Kick and
// Twitch chat): left out when ALL reads that site's chat itself, which has its real id, badges and mod actions
const relayedHere = (w, m) => { const from = (m.kind === 'message' || m.kind === 'event') && (m.relaySite || m.relay);
  return !!from && from !== m.site && !!PLATFORMS[from] && tabChannels(w).some(c => platOf(c) === from); };
// shown: the messages the chat already showed as ALL started reading it (shownAgent): put in among the others by time
function ingest(w, json, quiet = false, shown = false){
  const s = ownerOf(w.channel); if (!s) return;
  let batch; try { batch = JSON.parse(json); } catch { return; }
  const f = feedOf(s), view = viewFor(s); let added = 0;
  (Array.isArray(batch && batch.raw) ? batch.raw : []).forEach(raw => { const got = feedParse.parseFeed({ s: batch.s, raw: [raw] }); if (!shown && (got.length || !feedParse.leftOut(batch.s, raw))) noteRaw(w.channel, typeof raw === 'string' ? raw : JSON.stringify(raw), got.length > 0, got.map(m => m.id)); got.forEach(m => {
    if (shown && m.kind !== 'message' && m.kind !== 'event') return;
    if (relayedHere(w, m)) return;   // (the streamer's chat on another site, relayed, when ALL reads that chat itself)
    if (devOn) m.raw = raw;   // (Developer tools: the line's Copy message data)
    if (!quiet) flaggedFrom(w, m);   // (Settings › Flagged)
    const out = soHeard(w.channel, m);   // (a ban or timeout: no shoutouts for them, chat/shoutout.js)
    if (out && view) f.msgs.forEach(x => { const p = x.ch === w.channel && shoutWho(x); if (p && p.login === out) redrawLine(x); });
    if (m.kind === 'delete' || m.kind === 'clear' || m.kind === 'clearall') return removed(f, view, m, w.channel);
    if (m.kind === 'unban') return unbanned(f, view, m, w.channel);
    if (m.kind === 'modaction') return modAction(f, view, m, w.channel);
    if (m.kind === 'pin' || m.kind === 'unpin') return setPin(f, s, w.channel, m, quiet);
    if (m.kind === 'modes'){ if (m.room) twRooms.set(w.channel, m.room); return setModes(w.channel, { modes: m.modes }); }
    if (m.kind === 'raid') return raidNews(f, view, m, w);
    if (m.kind === 'hype') return hypeNews(s, w.channel, m);
    if (m.kind === 'poll') return pollNews(s, w.channel, m);
    if (m.kind === 'automod') return heldMine(f, m);
    if (m.kind === 'moderated') return moderatedMine(f, m);
    if (m.kind === 'marks') return markLine(f, m);
    if (m.kind === 'held') return heldNews(f, view, m, w.channel);
    if (m.kind === 'flags'){ if (!m.msg || f.byId.has('twitch:' + m.msgId) || notMod(w.channel)) return flagLine(f, m); m = { ...m.msg, flags: m.flags }; }   // (a restricted user's: its line is the flags' message)
    if (m.room && twRooms.has(w.channel) && twRooms.get(w.channel) !== m.room) return;   // (your own reward redeemed in another channel: Twitch sends it to every chat page)
    const hold = m.id && m.kind === 'message' && f.byId.get(m.site + ':' + m.id);
    if (hold && hold.kind === 'held') return heldAllowed(hold, '', m);   // (a held message let through: its line becomes the message)
    if (m.id && f.byId.has(m.site + ':' + m.id)) return;   // (one it has: YouTube sends its recent ones again when its chat is rebuilt or switches view)
    if (m.sourceId && f.msgs.some(x => chatHas(x.site).shared && x.sourceId === m.sourceId)) return;
    if (m.event === 'unraid' && raidOff(f, w.channel)) return;   // (its raid's line says it's called off; without one, its own line)   // (a shared chat's message, read from two of its chats)
    m.ch = w.channel;
    if (m.sentIn) sharedAsk(w, m.sentIn);
    sharedNow(f, w, m);
    const mk = m.id && f.marks && f.marks.get(m.site + ':' + m.id); if (mk){ m.marks = mk; f.marks.delete(m.site + ':' + m.id); }   // (its marks came first)
    waitingFlags(f, m);
    if (m.giftTo && giftTo(f, m)) return;   // (one of the gifted subs announced just before: its name goes on that line)
    if (m.gift) m.gift.me = m.gift.to.some(r => r.login && r.login === meOn(m.site));
    mentionOf(m, w.channel);
    if (m.kind === 'message' && isBot(m)) m.bot = true;
    if (m.kind === 'message') mineSeen(f, m);
    if (!quiet && !shown) fromFeed(w, m);   // (the alerts, chat over the stream, counts: its page may not draw it while ALL shows)
    f.msgs.push(m); if (m.id) f.byId.set(m.site + ':' + m.id, m);
    if (chatHas(m.site).look && m.kind === 'message') ytLookSoon(w, m);
    if (shown){ added++; if (chatHas(m.site).ownIcons && m.pics && m.pics.some(p => (!p.url || p.icon) && !kickIcons.has(kickIconKey(p)))) kickIconsSoon(w); return; }
    if (f.msgs.length > MAX){ const old = f.msgs.shift(); if (old.id) f.byId.delete(old.site + ':' + old.id); }
    if (view) addLine(view, m);
    if (m.kind === 'message' && !m.bot && autoTrFor(w.channel)) translateSoon(m);
    if (chatHas(m.site).ownIcons && m.pics && m.pics.some(p => (!p.url || p.icon) && !kickIcons.has(kickIconKey(p)))) kickIconsSoon(w);
  }); });
  if (!added) return;
  // (in time order, the oldest past MAX let go; the list drawn again, at its newest)
  f.msgs.sort((a, b) => a.t - b.t);
  f.msgs.splice(0, Math.max(0, f.msgs.length - MAX)).forEach(old => { if (old.id) f.byId.delete(old.site + ':' + old.id); });
  if (view){ view.list.replaceChildren(...f.msgs.map(lineEl).filter(Boolean)); view.empty.hidden = view.list.children.length > 0; view.list.scrollTop = view.list.scrollHeight; }
}
const reEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const textOf = m => m.parts.map(p => p.text || p.name || '').join('');
// Messages to you, as the mention alerts read them (Settings › Mentions): a reply to you, your @name, or a word you
// watch for. Not with mentions off, or muted in that chat.
let wordList = null, wordReC = null;
const wordRe = () => {
  if (wordList !== mentWords){ wordList = mentWords; wordReC = mentWords.length ? new RegExp('(^|[^\\p{L}\\p{N}_])(' + [...mentWords].sort((a, b) => b.length - a.length).map(reEsc).join('|') + ')(?![\\p{L}\\p{N}_])', 'iu') : null; }
  return wordReC;
};
function mentionOf(m, ch){
  if (!mentOn || mentMuted.has(ch)) return;
  const me = meOn(m.site), text = m.parts.map(p => p.text || '').join('');
  if (me && m.reply && m.reply.login === me) m.toMe = 'reply';
  else if (me && new RegExp(`(^|[^\\w])@${reEsc(me)}${(PLATFORMS[m.site] || {}).mentionEnd || '\\b'}`, 'iu').test(text)) m.toMe = 'at';
  else if (m.kind === 'message' && !(me && m.login === me)){ const hit = wordRe() && text.match(wordRe()); if (hit){ m.toMe = 'word'; m.word = hit[2]; } }
}
// You're in ALL (pressed in it, or typing): its sites' chats are seen, as pressing into one of them is: their alerts
// stop (the window's and its tabs' glow) and their mentions are read under the bell
function allSeen(w){
  const chs = tabChannels(w);
  frameOf(w).forEach(o => { if (o.kind !== 'chat' || !chs.includes(o.channel)) return; if (o.alert){ clearAlert(o); syncFrameAlert(o); } readChat(o.channel); });
}
// Whether you're in the ALL that shows this chat's messages (alerts/alerts.js: then an alert only glows a moment)
function allLooking(w){
  const v = w && w.channel && ownerOf(w.channel) ? viewFor(ownerOf(w.channel)) : null;
  return !!v && document.hasFocus() && v.el.contains(document.activeElement);
}
// Twitch's line for each gifted sub: on the "gifted 5 subs" line it belongs to (the same gift id), not a line of its own
function giftTo(f, m){
  const g = m.giftTo; if (!g.group) return false;
  const line = [...f.msgs].reverse().find(x => x.gift && x.site === m.site && x.ch === m.ch && x.gift.id === g.group);
  if (!line) return false;
  if (!line.gift.to.some(r => r.login === g.login && r.name === g.name)) line.gift.to.push({ name: g.name, login: g.login });
  if (g.login && g.login === meOn(m.site)) line.gift.me = true;
  redrawLine(line);
  return true;
}
/* ---- the chats' modes: slow mode, followers only, subscribers only, … above the box, for the site it sends on ---- */
const badgePics = new Map();   // channel -> its badges' pictures, as badgesAgent read them (in-site/feed.js), or null (none); while it has a chat open
const sharedFrom = new Map();   // a shared chat's channel, this one or another (Twitch's room id) -> { login, name, pic, color } as channelsAgent read it (in-site/feed.js), or null (being asked)
let twBadges = null;           // Twitch's own badges' pictures (the same in every chat: kept once)
const twRooms = new Map();     // a Twitch channel -> its id (Twitch's room id), from its ROOMSTATE or twRoomAgent (in-site/feed.js); while it has a chat open
const kickIcons = new Map();   // Kick's own badge icons as its chat draws them (kickIconsAgent), cleaned: '<type>' | 'Gift25' | 'Level24' -> <svg>
let ytLook = null;             // how a YouTube chat draws names and badges (ytLookAgent): { dark, names, icons: { moderator: { svg, color } } }, cleaned
const modesOf = new Map();   // channel -> { modes: { slow, followers, subs, emotes, verified }, me: { … }, blocked, signIn, until (slow mode: when you can send again) }
// r: modesAgent's whole answer (its modes and you, or why you can't chat), or a change the chat's messages said (modes alone).
// A whole answer says whether you're blocked: one without a block clears the last one (signed in since, the chat open to you again).
function setModes(ch, r){
  const was = modesOf.get(ch) || {}, whole = 'me' in r || 'blocked' in r;
  modesOf.set(ch, { ...was, ...r, modes: { ...(was.modes || {}), ...(r.modes || {}) }, me: r.me || was.me, ...(whole ? { blocked: r.blocked || '', signIn: !!r.signIn } : {}) });
  const v = viewFor(ownerOf(ch)); if (v) renderCmp(v, v.w);
}
const modeDur = s => { const d = +(s / 86400).toFixed(1); return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${+(s / 3600).toFixed(1)} h` : `${d} day${d === 1 ? '' : 's'}`; };
// What a chat's modes mean for you there: its chips, why you can't send (followers only, subscribers only, a ban), and
// slow mode's wait after you sent. Moderators and the streamer (and Twitch's VIPs) aren't held to them.
function chatRules(ch){
  const st = modesOf.get(ch); if (!st) return { chips: [], block: '', wait: 0, free: false };
  if (st.blocked) return { chips: [], block: st.signIn ? `Not signed in to ${PLAT_NAME[platOf(ch)]} · sign in from Settings › Accounts to chat` : st.blocked, wait: 0, free: false };
  const m = st.modes || {}, me = st.me || {}, site = PLAT_NAME[platOf(ch)];
  const free = !!(me.mod || me.host || me.vip || youMod(ch));
  const chips = [
    m.slow > 0 && { k: 'slow', t: `Slow ${modeDur(m.slow)}`, tip: `Slow mode: one message every ${modeDur(m.slow)}` },
    m.followers != null && { k: 'followers', t: m.followers ? `Followers ${modeDur(m.followers * 60)}` : 'Followers only', tip: m.followers ? `Followers only: followed for at least ${modeDur(m.followers * 60)}` : 'Followers only' },
    m.subs && { k: 'subs', t: 'Subscribers only', tip: 'Subscribers only' },
    m.emotes && { k: 'emotes', t: 'Emotes only', tip: 'Emotes only: messages of emotes alone' },
    m.verified && { k: 'verified', t: 'Verified only', tip: `Verified accounts only (${site} asks for a phone or email)` }].filter(Boolean);
  let block = '', blockK = '';   // (blockK: the mode it's because of: its chip goes, the bar says it)
  if (me.banned) block = `You’re banned from this ${site} chat`;
  else if (!free && me.signedIn){
    const left = m.followers && me.followedAt ? m.followers * 60000 - (Date.now() - me.followedAt) : 0;
    if (m.subs && !me.sub){ block = `Subscribers only · subscribe on ${site} to chat`; blockK = 'subs'; }
    else if (m.followers != null && !me.follower){ block = `Followers only · follow on ${site}${m.followers ? ` for ${modeDur(m.followers * 60)}` : ''} to chat`; blockK = 'followers'; }
    else if (left > 0){ block = `Followers only · you can chat in ${modeDur(Math.ceil(left / 1000))}`; blockK = 'followers'; }
  }
  const wait = !free && st.until ? Math.max(0, Math.ceil((st.until - Date.now()) / 1000)) : 0;
  return { chips, block, blockK, wait, free, slow: m.slow || 0, me };
}
// Why you can't chat, on every site in the same two lines: what's in the way, then what to do ("Followers only ·
// follow on Twitch…"); a reason of one sentence is one line. Too long for the window: each line ends in …, all of it on hover.
function blockEl(text){
  const [what, ...todo] = text.split(' · '), rest = todo.join(' · ');
  return element('span', { class: 'all-mb', title: text }, element('i', { html: icon.lock }),
    element('span', 'all-mbt', element('b', null, what), rest && element('small', null, rest[0].toUpperCase() + rest.slice(1))));
}
// Reload on a window showing ALL: every site chat it reads for them (their hidden tabs too), each reading your sign-in and
// its modes again as it loads (feedReady), and their emotes asked for again
function reloadAll(w){
  const chs = tabChannels(w), open = frameOf(w).filter(o => o.kind === 'chat' && chs.includes(o.channel));
  open.forEach(reloadWin);
  open.forEach(o => refreshEmotes(o.channel, redrawAll));   // (its emotes too: the streamer's new ones, on its lines and in the picker)
}
// The bar above the box: the send site's modes (yours to ignore as a mod), slow mode's countdown, or why you can't chat
function renderModes(view, w){
  const ch = sendSite(w), r = ch ? chatRules(ch) : { chips: [] }, bar = view.modes, p = ch && platOf(ch);
  bar.hidden = !r.chips.length && !r.block && !r.wait;
  if (bar.hidden) return;
  const why = r.free && (r.me && r.me.host ? 'Your chat: they don’t apply to you' : r.me && r.me.vip && !r.me.mod ? 'You’re a VIP: they don’t apply to you' : 'You’re a moderator: they don’t apply to you');
  bar.className = 'all-modes all-modes-' + p + (r.block ? ' blocked' : r.wait ? ' waiting' : '') + (r.free ? ' free' : '');
  bar.replaceChildren(...[
    r.block ? blockEl(r.block)
      : r.wait ? element('span', { class: 'all-mw', style: { '--p': String(r.wait / Math.max(1, r.slow)) } }, element('i', { html: TIMER }), element('span', null, 'Slow mode · you can send in ', element('b', null, `${r.wait}s`)))
      : '',
    ...r.chips.filter(c => !(r.wait && c.k === 'slow') && c.k !== r.blockK).map(c => element('span', { class: 'all-mc all-mc-' + c.k, title: c.tip }, c.t)),   // (counting down, or why you can't chat: that says it)
    why && element('span', { class: 'all-mfree', title: why }, element('i', { html: icon.check }), r.me && r.me.host ? 'yours' : 'exempt')].filter(Boolean));
  if (r.wait){ clearTimeout(view.modeT); view.modeT = setTimeout(() => { if (view.el.isConnected){ renderModes(view, w); syncSendB(view, w); } }, 250); }
}
// A message of yours went on a chat in slow mode: the wait starts
function slowStart(ch){
  const st = modesOf.get(ch), r = chatRules(ch);
  if (!st || !r.slow || r.free) return;
  st.until = Date.now() + r.slow * 1000;
  const v = viewFor(ownerOf(ch)); if (v){ renderModes(v, v.w); syncSendB(v, v.w); }
}

// A line drawn again after something about it changed (a tag, its translation)
function redrawLine(m){
  const view = viewFor(ownerOf(m.ch)), el = view && view.list.querySelector(`[data-key="${CSS.escape(m.site + ':' + m.id)}"]`);
  if (el){ const n = lineEl(m); if (n) el.replaceWith(n); else el.remove(); return n; }
}
// A shared chat's channel (Twitch's Stream Together), this one or another in the session: its name and picture, asked of
// the chat it came through once, and its lines drawn again when they come (no answer: asked again a minute later)
function sharedAsk(w, id){
  if (sharedFrom.has(id) || !w.view) return;
  sharedFrom.set(id, null);
  const channels = inSiteOf(platOf(w.channel)).channels;
  (channels ? askIn(w.view, inSiteCall(channels, [id])) : Promise.resolve(null)).catch(() => null).then(r => {
    const u = r && r.find(x => x.id === id);
    if (!u){ setTimeout(() => { if (sharedFrom.get(id) === null) sharedFrom.delete(id); }, 60000); return; }
    sharedFrom.set(id, u);
    feeds.forEach(f => f.msgs.filter(x => x.sentIn === id || x.sharedAs === id).forEach(redrawLine));
  });
}
// Twitch in a shared chat (its latest message says the channel it was sent in): the streamer's own Kick and YouTube
// lines get their Twitch channel's picture too, so all of their own chat lines up. Twitch's next message without it: over.
function sharedNow(f, w, m){
  if (m.kind !== 'message') return;
  if (chatHas(m.site).shared) f.shared = m.sentIn ? (m.from ? twRooms.get(w.channel) || f.shared || '' : m.sentIn) : '';
  else if (f.shared) m.sharedAs = f.shared;
}
// Its badge on each of the session's lines, before the others, as Twitch's chat has it: the picture of the channel it was
// sent in, its name on hover (a dot until it's known). This chat's own channel's has a ring in its colour, as Twitch's has.
function sharedEl(m){
  const c = sharedFrom.get(m.sentIn || m.sharedAs);
  const title = m.sharedAs ? `${PLAT_NAME[m.site]} chat · in ${c ? c.name + '’s' : 'this'} shared chat` : c ? `Sent from ${c.name}` : m.from ? 'Sent from another channel in this shared chat' : 'Sent in this shared chat';
  const cls = 'al-from' + (m.from ? '' : ' al-own'), style = c && c.color ? { '--ring': c.color } : null;
  return c && c.pic ? element('img', { class: cls, style, src: c.pic, alt: '', title, referrerPolicy: 'no-referrer', loading: 'lazy' }) : element('span', { class: cls, style, title });
}
// Spam alerts › Tag the message in chat (where you moderate: alerts/spam-alerts.js): the same message here gets it too
function spamTag(ch, sender, body, why, abuse){
  const s = ownerOf(ch); if (!s) return;
  const norm = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(), b = norm(body), who = norm(sender);
  const m = [...feedOf(s).msgs].reverse().find(x => x.kind === 'message' && x.ch === ch && norm(x.sender) === who && !!norm(textOf(x)) && (norm(textOf(x)) === b || b.includes(norm(textOf(x)))));
  if (!m) return;
  m.spam = { why: String(why || ''), abuse: !!abuse };
  redrawLine(m);
}
// Translating (chat/translate.js): new messages from a chat that translates them (Settings › Chat › Translate new
// messages in every chat, or that chat's Translate new messages too), or one from its menu. The badge shows the original.
const trQueue = [];
let trSoon;
function translateSoon(m){
  if (!window.kmv || !window.kmv.translate || !/\p{L}{3}/u.test(textOf(m)) || trQueue.includes(m)) return;
  trQueue.push(m); trSoon();
}
async function translateNow(){
  const ms = trQueue.splice(0, 25); if (!ms.length) return;
  const got = await window.kmv.translate(ms.map(textOf)).catch(() => null);
  ms.forEach((m, i) => { const g = Array.isArray(got) && got[i]; if (g && g.text && g.text.trim() !== textOf(m).trim()){ m.tr = { text: String(g.text), from: String(g.fromName || g.from || '') }; redrawLine(m); } });
  if (trQueue.length) trSoon();
}
// A site's chat translated (or its new messages too, or back as sent): in its own chat, and its lines in ALL with it.
// ALL's line menu and the search box both use it (windows/window-commands.js).
function translateSite(ch, how, on){
  const cw = wins.find(o => o.kind === 'chat' && o.channel === ch), s = ownerOf(ch), f = s && feeds.get(s.id);
  if (cw) translateChat(cw, how === 'stop' ? { do: 'translateStop' } : how === 'auto' ? { do: 'translateAuto', on } : { do: 'translateChat' });
  if (!f) return;
  if (how === 'chat') f.msgs.filter(x => x.ch === ch && x.kind === 'message' && !x.tr && !x.bot).forEach(translateSoon);
  if (how === 'stop') f.msgs.forEach(x => { if (x.ch === ch && x.tr){ x.trOrig = true; redrawLine(x); } });
}
// ALL translating a site's chat's lines (its line menu's Stop translating shows only then)
const trShown = ch => { const s = ownerOf(ch), f = s && feeds.get(s.id); return !!f && f.msgs.some(x => x.ch === ch && x.tr && !x.trOrig); };
// A deleted message, or all of one person's (a timeout or ban), or the whole chat cleared. Where you're a mod it stays,
// struck through, saying why, and a line says what was done (who did it where the site says); otherwise it goes, as
// the site doesn't show it to you either.
let logN = 0;
function removed(f, view, d, ch){
  const held = d.kind === 'delete' && f.byId.get(d.site + ':' + d.target);
  if (held && held.kind === 'held') return heldEnd(held, 'DENIED', '');   // (YouTube's Hide: the held message taken away)
  const mod = youMod(ch), site = PLAT_NAME[d.site];
  const hit = d.kind === 'delete' ? [f.byId.get(d.site + ':' + d.target)].filter(Boolean)
    : f.msgs.filter(m => m.site === d.site && m.ch === ch && m.kind === 'message' && (d.kind === 'clearall' || (d.login ? m.login === d.login : m.userId === d.userId)));
  const lineOf = m => view && view.list.querySelector(`.al-m[data-key="${CSS.escape(m.site + ':' + m.id)}"]`);
  if (!mod) hit.forEach(m => { f.msgs.splice(f.msgs.indexOf(m), 1); f.byId.delete(m.site + ':' + m.id); lineOf(m)?.remove(); });
  else hit.forEach(m => {
    const secs = d.until ? Math.round((d.until - d.t) / 1000) : 0;
    m.deleted = d.ai ? { ai: true, rules: d.rules || [] } : { by: d.kind === 'clear' ? (d.until ? 'timeout' : 'ban') : d.kind === 'clearall' ? 'clear' : '', secs };
    lineOf(m)?.replaceWith(lineEl(m));
  });
  // what was done, as a line: for mods, and a cleared chat for everyone (who did it: Kick says; Twitch tells moderators
  // apart, as a moderation action, before or after: modAction)
  if (d.kind === 'delete'){ const by = chatHas(d.site).modByLater && takeModBy('msg:' + d.target); if (by && hit[0] && hit[0].deleted){ hit[0].deleted.who = by; lineOf(hit[0])?.replaceWith(lineEl(hit[0])); } return; }
  if (!mod && d.kind !== 'clearall') return;
  if (d.kind === 'clear' && !d.until && stillBanned(f, d.site, ch, d.login)){ if (chatHas(d.site).modByLater) takeModBy('user:' + d.login); return; }   // (the same ban again: one line)
  const who = hit[0] ? hit[0].sender : d.login;
  if (!d.by && chatHas(d.site).modByLater) d.by = takeModBy(d.kind === 'clearall' ? 'clear' : 'user:' + d.login) || '';
  const m = { kind: 'modlog', site: d.site, ch, id: 'log' + (++logN), t: d.t, d, who, words: logWords(d, who, site) };
  f.msgs.push(m); if (view) addLine(view, m);
}
// Banned, as their last moderation line here says (not timed out, and not lifted since): Twitch can send the same ban
// twice (a shared chat's), well after the first
function stillBanned(f, site, ch, login){
  const last = login && [...f.msgs].reverse().find(x => x.kind === 'modlog' && x.site === site && x.ch === ch && x.d && x.d.login === login);
  return !!last && !last.lift && last.d.kind === 'clear' && !last.d.until;
}
// A moderation line's words: who did it (where known), to whom, how long
function logWords(d, who, site){
  const secs = d.until ? Math.round((d.until - d.t) / 1000) : 0;
  return d.kind === 'clearall' ? [d.by ? element('b', null, d.by) : 'A moderator', ` cleared ${site}'s chat`]
    : d.until ? [...(d.by ? [element('b', null, d.by), ' timed out '] : []), element('b', null, who), d.by ? '' : ' was timed out', element('span', 'al-amt', ` · ${durText(secs)}`)]
    : [...(d.by ? [element('b', null, d.by), ' banned '] : []), element('b', null, who), d.by ? '' : ' was banned'];
}
// They raided another channel (windows/raids.js): a line in their ALL, with Open (unless it's open already). Twitch's
// countdown for it (raidNews) already has its line: that one says it, so there's one line for one raid.
function allRaid(from, to, opened){
  const s = ownerOf(from); if (!s) return;
  const f = feedOf(s), view = viewFor(s), same = sameRaid(f, from, to);
  if (same){ if (same.soon) raided(same); same.opened = same.opened || opened; redrawLine(same); return; }
  const m = { kind: 'raidout', site: platOf(from), ch: from, id: 'raid' + (++logN), t: Date.now(), to, opened };
  f.msgs.push(m); if (view) addLine(view, m);
}
// The line of their raid to that channel in the last few minutes (counting down, or raided), if there is one
const sameRaid = (f, from, to) => [...f.msgs].reverse().find(x => x.kind === 'raidout' && x.ch === from && x.to === to && !x.off && Date.now() - (x.wentAt || x.t) < 300000);
/* Twitch's raid countdown (its other connection, for the channel getting ready to raid): one line for each raid, the
   same line kept up to date as Twitch sends it again (more viewers in it), counting down to when Twitch sends it on
   its own: a timer of the chat's window, a tick a second (Twitch's own news comes only as viewers join). Going, it's
   the raid's line (Open ›; the raid followed later, allRaid, finds it); called off, it says so. Kick says only that it
   went (its chat moved to the raided channel): straight to the raid's line. */
function raidNews(f, view, r, w){
  if (r.toName) rememberName(r.to, r.toName);   // (its target's name as the raid says it: Rumble's is a stream's page)
  let m = f.byId.get(r.site + ':' + r.id);
  if (!m){
    if (r.state === 'cancel') return;
    // (the raid followed first, windows/raids.js: its line is this one's; go says nothing new)
    const same = sameRaid(f, w.channel, r.to); if (same && !same.soon && r.state === 'go'){ same.viewers = same.viewers || r.viewers; redrawLine(same); return; }
    m = { kind: 'raidout', site: r.site, ch: w.channel, id: r.id, t: r.t, to: r.to, soon: true };
    f.msgs.push(m); f.byId.set(r.site + ':' + r.id, m); if (view) addLine(view, m);
  }
  if (!m.soon) return;   // (gone or called off: what came after says nothing new)
  m.viewers = r.viewers || m.viewers; m.at = r.at || m.at;
  if (r.state === 'go'){ raided(m); m.opened = wins.some(o => o.channel === m.to); }
  if (r.state === 'cancel'){ m.soon = false; m.off = true; }
  redrawLine(m);
  if (m.soon) raidTick(m, w);
}
function raided(m){ m.soon = false; m.wentAt = Date.now(); }
// The channel called off its raid (Twitch's chat says so without the raid's id): its newest raid still getting ready
function raidOff(f, ch){
  const m = [...f.msgs].reverse().find(x => x.kind === 'raidout' && x.ch === ch && x.soon); if (!m) return false;
  m.soon = false; m.off = true; redrawLine(m);
  return true;
}
const raidLeft = m => (m.at ? Math.max(0, Math.ceil((m.at - Date.now()) / 1000)) : -1);
function raidTick(m, w){
  const left = raidLeft(m);
  if (left > 0) winTimer(w, 'raid:' + m.id, () => { if (!m.soon) return; redrawLine(m); raidTick(m, w); }, Math.min(1000, (m.at - Date.now()) % 1000 || 1000));
}
/* Twitch's moderation actions (to moderators): who timed out, banned, deleted or cleared, and who changed a mode. Its chat
   says what happened without who: the two meet whichever comes first (kept a little while for the other). */
const modBy = new Map();   // "user:<login>" | "msg:<id>" | "clear" -> { by, t }
function takeModBy(key){ const x = modBy.get(key); modBy.delete(key); return x && Date.now() - x.t < 15000 ? x.by : ''; }
const MODE_SAID = { slow: ['turned on slow mode', 's'], slowoff: ['turned off slow mode'], followers: ['turned on followers-only', 'm'], followersoff: ['turned off followers-only'],
  subscribers: ['turned on subscribers-only'], subscribersoff: ['turned off subscribers-only'], emoteonly: ['turned on emotes-only'], emoteonlyoff: ['turned off emotes-only'],
  uniquechat: ['turned on unique chat'], uniquechatoff: ['turned off unique chat'] };
function modAction(f, view, a, ch){
  const site = PLAT_NAME[a.site], recent = x => x.kind === 'modlog' && x.site === a.site && x.ch === ch && !x.d.by && a.t - x.t < 15000;
  if (/^(timeout|ban|clear)$/.test(a.action)){
    const line = [...f.msgs].reverse().find(x => recent(x) && (a.action === 'clear' ? x.d.kind === 'clearall' : x.d.login === a.target));
    if (!line){ modBy.set(a.action === 'clear' ? 'clear' : 'user:' + a.target, { by: a.by, t: a.t }); return; }
    line.d.by = a.by; line.words = logWords(line.d, line.who, site); redrawLine(line);
    return;
  }
  if (a.action === 'delete'){
    const m = a.msgId && f.byId.get(a.site + ':' + a.msgId);
    if (m && m.deleted){ m.deleted.who = a.by; redrawLine(m); } else if (a.msgId) modBy.set('msg:' + a.msgId, { by: a.by, t: a.t });
    return;
  }
  if (/^un(ban|timeout)$/.test(a.action)){   // (its own line, as in Twitch's chat; their name as their lines have it)
    const last = a.target && [...f.msgs].reverse().find(x => x.kind === 'message' && x.site === a.site && x.ch === ch && x.login === a.target);
    if (a.target) unbanned(f, view, { site: a.site, by: a.by, login: a.target, who: last ? last.sender : a.target, t: a.t, timeout: a.action === 'untimeout' }, ch);
    return;
  }
  const said = MODE_SAID[a.action]; if (!said) return;
  const words = [element('b', null, a.by), ' ' + said[0], said[1] && a.arg ? element('span', 'al-amt', ` · ${said[1] === 's' ? modeDur(a.arg) : a.arg ? modeDur(a.arg * 60) : ''}`) : ''];
  const m = { kind: 'modlog', site: a.site, ch, id: 'log' + (++logN), t: a.t, d: { by: a.by }, who: '', words };
  f.msgs.push(m); if (view) addLine(view, m);
}
// A ban or timeout lifted (Kick says so; Twitch's moderation actions, which say which): for mods, a line says who lifted
// it, in green rather than a ban's red; their struck lines stay as they were
function unbanned(f, view, d, ch){
  if (!youMod(ch)) return;
  const what = d.timeout ? 'timeout' : 'ban';
  const words = [...(d.by ? [element('b', null, d.by), ` lifted the ${what} on `] : []), element('b', null, d.who), d.by ? '' : `'s ${what} was lifted`];
  const m = { kind: 'modlog', site: d.site, ch, id: 'log' + (++logN), t: d.t, d: { by: d.by || '', login: d.login }, words, lift: true };
  f.msgs.push(m); if (view) addLine(view, m);
}

/* ---- pins: the pill (📌 and how many) shows and hides one compact strip, however many sites have one ---- */
// A chat's pin (each chat has one at a time), or its pin taken down. A new one makes the pill ping; one already up when
// the chat opens (quiet: read by pinAgent) goes in without.
function setPin(f, s, ch, d, quiet = false){
  if (d.kind === 'unpin' && d.id && !f.pins.some(p => p.ch === ch && p.id === d.id)) return;   // (another pin's)
  if (d.kind === 'pin' && quiet && f.pins.some(p => p.ch === ch && p.id === d.id)) return;   // (heard already)
  f.pins = f.pins.filter(p => p.ch !== ch);
  if (d.kind === 'pin'){ d.msg.ch = ch; f.pins.unshift({ site: d.site, ch, id: d.id, msg: d.msg, t: d.t, by: d.by || '' }); }
  const view = viewFor(s); if (!view) return;
  if (d.kind === 'pin') view.pinAt = ch;
  renderPins(view);
  if (d.kind === 'pin' && !quiet) pingPill(view, d.site);
}
// The pill's ping: it bounces and glows in the site's colour for a few seconds (a new pin, yours or a moderator's; on the polls' pill, a new poll)
function pingPill(view, site, c = view.pinChip){   // (or the polls' pill: a new poll)
  c.classList.remove('ping', 'ping-kick', 'ping-twitch', 'ping-youtube'); void c.offsetWidth;   // (again from the start)
  c.classList.add('ping', 'ping-' + site);
  clearTimeout(c.pingT); c.pingT = setTimeout(() => c.classList.remove('ping', 'ping-' + site), 3200);
}
const pinAgo = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
function renderPins(view){
  const f = feedOf(view.s), n = f.pins.length;
  view.pinChip.hidden = !n;
  view.pinChip.replaceChildren(element('i', { html: icon.pin }), String(n));
  view.pinChip.setAttribute('aria-pressed', String(!!view.pinsShown && !!n));
  view.pinChip.title = view.pinsShown ? 'Hide the pinned messages' : `Show the pinned message${n > 1 ? 's' : ''}`;
  view.pins.hidden = !n || !view.pinsShown;
  if (n < 2) view.pinsOpen = false;
  if (view.pins.hidden) return;
  // one line each: site, name, the message, and when (or 1 of 2). A press on the message shows all of it (and again: one line)
  const row = (p, sub, ...end) => {
    const text = p.msg.parts.map(x => x.text || x.name).join('');
    return element('div', { class: 'all-pin-row' + (view.pinFull ? ' full' : ''), title: `${p.msg.sender}: ${text}${p.by ? `\nPinned by ${p.by}` : ''}` }, siteBadge(p.site, {}, siteNum(p.ch)),
      element('div', { class: 'all-pin-t', role: 'button', tabindex: '0', 'aria-expanded': String(!!view.pinFull), dataset: { cmd: 'all.pinFull' },
        onclick: () => { view.pinFull = !view.pinFull; renderPins(view); }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); e.target.click(); } } },
        (st => element('b', { class: pillCls(st).trim(), style: st }, p.msg.sender))(nameStyle(p.msg, p.ch)), ' ', ...partsEl(p.msg.parts, p.ch)), element('small', 'all-pin-s', sub), ...end);
  };
  if (view.pinsOpen){
    view.pins.replaceChildren(...f.pins.map((p, i) => row(p, pinAgo(p.t), !i && element('button', { type: 'button', class: 'all-pin-open', title: 'Only the newest', 'aria-label': 'Only the newest', 'aria-expanded': 'true', html: CHEVRON, dataset: { cmd: 'all.pinsOpen' }, onclick: () => { view.pinsOpen = false; renderPins(view); } }))));
    return;
  }
  const cur = f.pins.find(p => p.ch === view.pinAt) || f.pins[0];
  view.pins.replaceChildren(row(cur, pinAgo(cur.t),
    n > 1 && element('span', 'all-pin-sw', ...f.pins.map(p => siteBadge(p.site, { tag: 'button', type: 'button', class: p === cur && 'on', title: `${siteName(p.ch)}'s pin`, 'aria-pressed': String(p === cur), dataset: { cmd: 'all.pinSite' },
      onclick: () => { view.pinAt = p.ch; renderPins(view); } }, siteNum(p.ch)))),
    n > 1 && element('button', { type: 'button', class: 'all-pin-open', title: `All ${n}`, 'aria-label': `All ${n} pins`, 'aria-expanded': 'false', html: CHEVRON, dataset: { cmd: 'all.pinsOpen' }, onclick: () => { view.pinsOpen = true; renderPins(view); } })));
}

/* ---- the view ---- */
const viewFor = s => {
  const lead = wins.find(o => o.kind === 'chat' && !o.hiddenTab && ownerOf(o.channel) === s && allOn(o));
  return lead && lead.allView || null;
};
const SITE_CLASS = { kick: 'k', twitch: 't', youtube: 'y' };
const BADGE_TIP = { host: 'Streamer', mod: 'Moderator', vip: 'VIP', sub: 'Subscriber', og: 'OG', verified: 'Verified', staff: 'Staff', gifter: 'Sub gifter', founder: 'Founder' };
// A name as its site's own chat shows it (the site's nameStyle: its colour, and YouTube's streamer on a pill), in the
// theme's light or dark; else a readable colour from the name. -> a style for it; .background: on a pill (pillCls)
const lightTheme = () => document.body.classList.contains('theme-light');
function nameStyle(m, ch = m.ch){
  const s = ch && platform(ch) && platform(ch).nameStyle(m, { light: lightTheme(), look: ytLook });
  if (s && s.color) return s.bg ? { color: s.color, background: s.bg } : { color: s.color };
  let h = 0; for (const c of m.login || m.sender || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { color: `hsl(${h % 360} 70% ${lightTheme() ? 36 : 68}%)` };
}
const pillCls = st => st.background ? ' al-pill' : '';
// A message's text and emotes; with its channel (ch), the 7TV, BetterTTV and FrankerFaceZ emotes in its words too (as the
// site's chat shows them with those add-ons), and the emotes new since you last opened the chat glowing (Settings ›
// Chat › Highlight new emotes) until you point at one
function partsEl(parts, ch){
  const add = ch ? addonEmotes(ch, redrawAll) : null, fresh = ch && newEmotesOn ? freshEmotes.get(ch) : null, out = [];
  parts.forEach(p => {
    if (p.emote) return out.push(emoteEl(p.emote, p.name, '', ch, fresh, p.send));
    if (!add || !add.size) return out.push(...linkify(p.text));
    String(p.text).split(/(\s+)/).forEach(t => { const e = t && add.get(t); if (e) out.push(emoteEl(e.url, t, e.src, ch, fresh)); else if (t) out.push(...linkify(t)); });
  });
  return out;
}
// Web links in a message: they open in your browser (right-click: copy it). Also without https:// (www.…, or a
// name with a usual ending: kick.com/someone, youtu.be/…), opened as https://
const LINK_TLDS = 'com|net|org|io|gg|tv|me|co|be|fyi|ly|to|app|dev|ai|xyz|live|link|shop|store|site|online|info|uk|de|fr|es|it|nl|eu|us|ca|au|jp|br';
const URL_RE = new RegExp(`(?:\\bhttps?:\\/\\/|(?<![\\w@.-])www\\.|(?<![\\w@.\\/-])(?=(?:[a-z0-9-]+\\.)+(?:${LINK_TLDS})(?![\\w-])))[^\\s<>"]*[^\\s<>".,!?:;)\\]'"]`, 'gi');
function linkify(t){
  const s = String(t || ''), out = []; let i = 0, x;
  URL_RE.lastIndex = 0;
  while ((x = URL_RE.exec(s))){
    if (x.index > i) out.push(s.slice(i, x.index));
    const shown = x[0], url = /^https?:\/\//i.test(shown) ? shown : 'https://' + shown;
    out.push(element('a', { class: 'al-link', href: url, title: url, rel: 'noreferrer', onclick: e => { e.preventDefault(); e.stopPropagation(); openInBrowser(url); } }, shown.length > 60 ? shown.slice(0, 57) + '…' : shown));
    i = x.index + shown.length;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}
// An emote's bigger picture (the card, Save, Copy image): each site's and add-on's larger size
const bigEmote = u => String(u).replace(/(static-cdn\.jtvnw\.net\/emoticons\/v2\/[^/]+\/[^/]+\/[^/]+\/)1\.0$/, '$13.0').replace(/(7tv\.app\/emote\/[^/]+\/)1x\.webp$/, '$14x.webp')
  .replace(/(betterttv\.net\/emote\/[^/]+\/)1x$/, '$13x').replace(/(frankerfacez\.com\/emote\/\d+\/)1$/, '$14');
function emoteEl(src, name, from, ch, fresh, send){
  const isNew = !!(fresh && fresh.has(name));
  const img = element('img', { class: 'al-e' + (isNew ? ' al-new' : ''), src, alt: name, title: emoteOn ? '' : isNew ? `${name} · new` : from ? `${name} · ${from}` : name, loading: 'lazy', referrerPolicy: 'no-referrer',
    dataset: { send: send || name, from: from || PLAT_NAME[platOf(ch || '')] || '', site: ({ '7TV': '7TV', BetterTTV: 'BTTV', FrankerFaceZ: 'FFZ' })[from] || PLAT_NAME[platOf(ch || '')] || PLATFORMS[SmvSites.DEFAULT].name } });
  img.onerror = () => img.replaceWith(document.createTextNode(name));
  img.onpointerenter = () => { if (isNew) emoteSeen(ch, name); if (emoteOn) emoteCard(img); };
  return img;
}
// An emote, big: its picture in a frame, its name with its site's badge (or Add-on), and where it's from, as the sites'
// chats show it (in-site/emote-preview.js's card, the emote's right-click menu: sites/in-site.js emoteLook)
function emotePreview(img){
  const s = emoteLook(img.dataset.site) || emoteLook(PLATFORMS[SmvSites.DEFAULT].name), addOn = /^(7TV|BTTV|FFZ)$/.test(img.dataset.site);
  const pic = element('img', { src: bigEmote(img.src), alt: '', referrerPolicy: 'no-referrer' });
  pic.onerror = () => { if (pic.src !== img.src) pic.src = img.src; };
  return element('div', 'all-epre', element('div', 'all-epic', pic),
    element('div', null, element('div', 'all-etop', element('span', 'all-enm', img.alt), element('span', { class: 'all-ebadge', style: { background: s[0], color: s[1] } }, addOn ? 'Add-on' : img.dataset.site)),
      element('div', 'all-esub', s[2])));
}
// Settings › Chat › Emote preview on hover (as in the sites' chats): the emote big, Copy name, Copy image and Download
function emoteCard(img){
  const host = wins.find(o => o.allView && o.allView.el.contains(img)), view = host && host.allView; if (!view) return;
  const card = view.ecard, name = img.alt, url = bigEmote(img.src);
  clearTimeout(card.hideT);
  const said = (b, text, back) => { b.textContent = text; setTimeout(() => { b.textContent = back; }, 1200); };
  const btn = (label, cmd, run) => { const b = element('button', { type: 'button', dataset: { cmd } }, label); b.onclick = () => run(b); return b; };
  card.replaceChildren(emotePreview(img), element('div', 'all-eacts',
    btn('Copy name', 'all.emoteCopyName', b => navigator.clipboard?.writeText(img.dataset.send || name).then(() => said(b, 'Copied', 'Copy name'))),
    btn('Copy image', 'all.emoteCopyImage', b => { copyEmote(JSON.stringify({ url, name })); said(b, 'Copied', 'Copy image'); }),
    btn('Download', 'all.emoteSave', b => { saveEmote(JSON.stringify({ url, name })); said(b, 'Saving…', 'Download'); })),
    element('span', 'all-etip'));
  card.hidden = false; card.classList.remove('show');
  placeAt(view, card, img);
  // above the emote when there's room, so the line stays readable; its little pointer at the emote
  const z = parseFloat(view.el.style.zoom) || 1, vr = view.el.getBoundingClientRect(), r = img.getBoundingClientRect(), up = (r.top - vr.top) / z - card.offsetHeight - 10;
  if (up >= 6) card.style.top = up + 'px'; else card.style.top = Math.max(6, Math.min((r.bottom - vr.top) / z + 10, vr.height / z - card.offsetHeight - 6)) + 'px';   // (below it, inside ALL)
  const tip = card.querySelector('.all-etip'); tip.className = 'all-etip ' + (up >= 6 ? 'down' : 'up');
  tip.style.left = Math.max(10, Math.min(card.offsetWidth - 22, (r.left + r.width / 2 - vr.left) / z - parseFloat(card.style.left) - 6)) + 'px';
  requestAnimationFrame(() => card.classList.add('show'));
  const hide = () => { card.hideT = setTimeout(() => { card.hidden = true; card.classList.remove('show'); }, 220); };
  img.onpointerleave = hide; card.onpointerenter = () => clearTimeout(card.hideT); card.onpointerleave = hide;
}
// A new emote pointed at: not new any more, here and in that channel's chats (as pointing at it there does)
function emoteSeen(ch, name){
  const fresh = freshEmotes.get(ch); if (!fresh || !fresh.delete(name)) return;
  if (window.kmv && window.kmv.emotesSeen) window.kmv.emotesSeen(ch, name).catch(() => {});
  wins.forEach(o => { if (o.kind === 'chat' && o.channel === ch && o.ready) runIn(o.view, `window.__kmvNew && window.__kmvNew.set(window.__kmvNew.list().filter(n => n !== ${JSON.stringify(name)}))`); });
  const view = viewFor(ownerOf(ch));
  if (view) view.el.querySelectorAll('img.al-new').forEach(i => { if (i.alt === name){ i.classList.remove('al-new'); i.title = name; } });
}
// A Twitch badge's tooltip as Twitch says it: a sub's months, and the badge they have if it's another ("27-Month
// Subscriber (2-Year Badge)")
function twitchTip(p, title){
  if (p.set !== 'subscriber' || !p.months) return title;
  const now = `${p.months}-Month Subscriber`, badge = /^(.+?) Subscriber$/.exec(title);
  return badge && `${badge[1]} Subscriber` !== now ? `${now} (${badge[1]} Badge)` : now;
}
// A line's badges: the site's own pictures, in its order (the channel's sub badge for their months, the bits badge they
// have…), or ALL's icon for one without a picture (Kick's roles, YouTube's, any before the pictures came)
// Kick's icon for a badge: a gift by how many were gifted (its thresholds: Gift1 under 5, Gift5, Gift10, Gift25 … Gift5000),
// a level's own, or its type's
const GIFT_TIERS = [1, 5, 10, 25, 50, ...Array.from({ length: 18 }, (_, i) => 100 + i * 50), 1000, 2000, 3000, 4000, 5000];
const kickIconKey = p => p.icon || (p.set === 'sub_gifter' ? 'Gift' + GIFT_TIERS.filter(n => n <= Math.max(1, +p.v || 1)).pop() : p.set);
// A Kick icon kept as shapes and colours only: its drawing elements and their drawing attributes (no scripts, links, styles
// or handlers), so nothing from the site's page runs here. A shape it draws again (<use>, as its OG and moderator badges
// do) only from inside the icon (#id)
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'use']);
const SVG_HREF = /^(xlink:)?href$/;
const ownRef = use => { const refs = [...use.attributes].filter(a => SVG_HREF.test(a.name.toLowerCase())); return refs.length > 0 && refs.every(a => /^#[\w-]+$/.test(a.value.trim())); };
const SVG_ATTRS = /^(viewbox|xmlns|d|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-miterlimit|fill-rule|clip-rule|fill-opacity|stroke-opacity|opacity|cx|cy|r|rx|ry|x|y|x1|x2|y1|y2|width|height|points|transform|id|offset|stop-color|stop-opacity|gradientunits|gradienttransform|clip-path|mask)$/;
function cleanSvg(text){
  // (the site's page writes xlink:href without saying what xlink is, which an SVG file must)
  const src = String(text || '').replace(/^(\s*<svg\b)(?![^>]*\sxmlns:xlink=)(?=[\s\S]*\sxlink:)/, '$1 xmlns:xlink="http://www.w3.org/1999/xlink"');
  const doc = new DOMParser().parseFromString(src, 'image/svg+xml'), root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return '';
  const walk = el => {
    [...el.children].forEach(c => { if (SVG_TAGS.has(c.nodeName.toLowerCase()) && (c.nodeName.toLowerCase() !== 'use' || ownRef(c))) walk(c); else c.remove(); });
    [...el.attributes].forEach(a => { if (SVG_HREF.test(a.name.toLowerCase())){ if (!/^#[\w-]+$/.test(a.value.trim())) el.removeAttribute(a.name); return; }   // (from inside the icon only)
      if (!SVG_ATTRS.test(a.name.toLowerCase()) || /^\s*(javascript|data):/i.test(a.value) || (/url\(/i.test(a.value) && !/^url\(#[\w-]+\)$/.test(a.value.trim()))) el.removeAttribute(a.name); });
  };
  walk(root);
  ['width', 'height'].forEach(a => root.removeAttribute(a));   // (its size: ALL's)
  return new XMLSerializer().serializeToString(root);
}
// The icons a Kick chat drew that ALL doesn't have yet, asked a moment after its messages (its chat has drawn them by then)
function gotKickIcons(r){
  let any = false;
  Object.entries(r || {}).forEach(([k, svg]) => { const c = /^[\w-]{1,40}$/.test(k) && !kickIcons.has(k) && cleanSvg(svg); if (c){ kickIcons.set(k, c); any = true; } });
  if (any) redrawAll();
}
// What a YouTube chat said about its names and badges: colours only if they're colours, icons cleaned as Kick's
const cssColor = c => typeof c === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%]+\))$/i.test(c.trim()) && !/^rgba\([^)]*,\s*0\s*\)$/.test(c.trim()) ? c.trim() : '';
function gotYtLook(r){
  if (!r || typeof r !== 'object') return;
  const names = {}, icons = {};
  Object.entries(r.names || {}).forEach(([k, c]) => { if (/^(viewer|mod|member|owner|ownerBg)$/.test(k) && cssColor(c)) names[k] = cssColor(c); });
  Object.entries(r.icons || {}).forEach(([k, x]) => { const svg = /^(moderator|verified|owner)$/.test(k) && x && cleanSvg(x.svg); if (svg) icons[k] = { svg, color: cssColor(x.color) }; });
  const next = { dark: !!r.dark, names, icons };
  if (JSON.stringify(next) === JSON.stringify(ytLook)) return;
  ytLook = next;
  redrawAll();
}
// Asked once a YouTube chat has drawn its first messages, and again (at most every half a minute) for a badge it hasn't
// drawn yet: its moderator's or streamer's, the first time one says something
const YT_ICON = { mod: 'moderator', verified: 'verified', host: 'owner' };
const askYtLook = new Map();   // YouTube chat -> { ask (debounced), at (when last asked) }
function ytLookSoon(w, m){
  const want = !ytLook || m.badges.some(b => YT_ICON[b] && !ytLook.icons[YT_ICON[b]]);
  if (!want) return;
  if (!askYtLook.has(w.channel)) askYtLook.set(w.channel, { at: 0, ask: soon(() => { const look = inSiteOf(platOf(w.channel)).look; if (look && w.view && w.ready) askIn(w.view, inSiteCall(look)).then(gotYtLook).catch(() => {}); }, 1200) });
  const a = askYtLook.get(w.channel);
  if (ytLook && Date.now() - a.at < 30000) return;
  a.at = Date.now(); a.ask();
}
const askKickIcons = new Map();   // Kick chat -> its debounced ask
function kickIconsSoon(w){
  if (!askKickIcons.has(w.channel)) askKickIcons.set(w.channel, soon(() => { const icons = inSiteOf(platOf(w.channel)).icons; if (icons && w.view && w.ready) askIn(w.view, inSiteCall(icons, [...kickIcons.keys()])).then(gotKickIcons).catch(() => {}); }, 800));
  askKickIcons.get(w.channel)();
}
const OWN_ICON = { founder: 'founder' };   // (a badge with an icon of its own, not its kind's: Kick's founder coin)
const badgeIcon = b => element('i', { class: 'al-b al-b-' + b, title: BADGE_TIP[b] || b, html: BADGE_SVG[b] || '' });
function badgeEls(m){
  if (!m.pics) return m.badges.map(badgeIcon);
  const got = badgePics.get(m.ch) || {}, kick = got.kick, own = (!m.from && got.twitch) || {}, out = [], icons = new Set();   // (another channel's in a shared chat: its sub badges aren't this channel's)
  m.pics.forEach(p => {
    if (Array.isArray(p.turn)) return out.push(turningBadge(p));
    let pic = p.url ? p : null;
    if (!pic && chatHas(m.site).globalBadges){ const b = own[p.set + '/' + p.v] || (twBadges && twBadges[p.set + '/' + p.v]); if (b) pic = { url: b.url, title: twitchTip(p, b.title) }; }   // (the channel's sub and bits badges first)
    const ytIcon = chatHas(m.site).look && !p.url && ytLook && ytLook.icons[p.set];   // (as its chat draws it: a moderator's shield)
    if (ytIcon) return out.push(element('i', { class: 'al-bk al-by', style: ytIcon.color ? { color: ytIcon.color } : {}, title: p.title || BADGE_TIP[feedParse.BADGES[p.set]] || '', html: ytIcon.svg }));
    // the channel's own sub badges first: Kick's plain sub icon (kept from a chat whose channel has none) is for those only
    if (!pic && kick && p.set === 'subscriber'){ const b = kick.subs.filter(x => x.months <= +p.v).pop() || kick.subs[0]; if (b) pic = { url: b.url, title: `${p.v}-Month Subscriber` }; }
    const kickIcon = chatHas(m.site).ownIcons && !(p.set === 'subscriber' && pic) && !(p.url && !p.icon) && kickIcons.get(kickIconKey(p));
    if (kickIcon) return out.push(element('i', { class: 'al-bk', title: p.title || BADGE_TIP[feedParse.BADGES[String(p.set).toLowerCase()]] || '', html: kickIcon }));
    if (pic) return out.push(element('img', { class: 'al-bi', src: pic.url, alt: '', title: pic.title || '', referrerPolicy: 'no-referrer', loading: 'lazy' }));
    const k = OWN_ICON[p.set] || feedParse.BADGES[p.set.toLowerCase()];
    if (k && !icons.has(k)){ icons.add(k); const i = badgeIcon(k); if (p.title) i.title = p.title; out.push(i); }
  });
  return out;
}
// A badge's place that takes turns between several (Velora's: its chat turns through a line's other badges every few
// seconds): one shown at a time, every line's in step (badgeTurn, moved on by turnBadges), its tip naming them all
let badgeTurn = 0;
const turningBadge = p => element('span', { class: 'al-brot', title: p.title || '' }, ...p.turn.slice(0, 8).map((x, i, all) =>
  element('img', { class: 'al-bi' + (i === badgeTurn % all.length ? ' on' : ''), src: x.url, alt: '', referrerPolicy: 'no-referrer', loading: 'lazy' })));
function turnBadges(){
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;   // (still: the first)
  const els = document.querySelectorAll('.al-brot');
  if (!els.length) return;
  badgeTurn++;
  els.forEach(el => [...el.children].forEach((c, i, all) => c.classList.toggle('on', i === badgeTurn % all.length)));
}
// An event line cut off with … (its words or its message): a click opens it in place, both wrapped onto as many lines as
// they need, and another click closes it (m.open, so it stays open when redrawn). Only while something is cut off: a
// line that fits does nothing. -> whether a click opens or closes it now
function evOpenable(m, el){
  const open = el.classList.contains('al-open'), can = open || [...el.querySelectorAll('.al-evw, .al-evm')].some(e => e.scrollWidth > e.clientWidth);
  el.classList.toggle('al-can', can);
  if (can){ el.setAttribute('aria-expanded', String(open)); el.title = open ? 'Back to one line' : 'Show all of it'; }
  else { el.removeAttribute('aria-expanded'); el.removeAttribute('title'); }
  return can;
}
function evToggle(m, e){
  // (its buttons, links and emotes do what they do; selecting its text doesn't toggle it)
  if (e.target.closest('button, a, img, .al-gl') || String(getSelection()) || !evOpenable(m, e.currentTarget)) return;
  m.open = !e.currentTarget.classList.contains('al-open');
  const n = redrawLine(m); if (n) evOpenable(m, n);   // (still under the pointer: it can close again)
}
// Shoutouts (chat/shoutout.js): who a line can shout out (someone else's message on Kick or Twitch, not banned or timed
// out in that chat), or null
function shoutable(m){
  const p = shoutWho(m);
  return p && !soOutWhy(p) ? p : null;
}
function shoutWho(m){
  if (!shoutHere(m.ch) || m.kind === 'mine' || m.deleted || !shoutSites().includes(m.site) || !m.login || m.login === meOn(m.site)) return null;
  // a chat bot's message ("Thanks for the follow Pixelfox"): who it's about, never the bot (none found: nothing)
  if (m.bot){
    const own = ownerOf(m.ch), name = botTargets(m.parts.map(x => x.text || '').join(''), [m.login, m.sender, meOn(m.site), ...(own ? own.accounts.map(chLabel) : [])])[0];
    const p = name && soPersonOf({ site: m.site, login: name.toLowerCase(), sender: name, named: !!PLATFORMS[m.site].shoutouts.tries });
    return p && { ...p, ch: m.ch, from: m.sender };
  }
  const p = soPersonOf(m);
  return p && { ...p, ch: m.ch };
}
// Shout out on a special line (a sub, gift, Kicks, a reward redeemed): a small button on its right, while the pointer's on it
function eventSo(m){
  const raid = (m.support && m.support.kind === 'raid') || m.event === 'raid', p = !raid && shoutable(m);
  return p && element('button', { type: 'button', class: 'al-so-ev', title: `Shout out ${m.sender} in ${PLAT_NAME[m.site]} chat`, 'aria-label': `Shout out ${m.sender}`, html: icon.megaphone, dataset: { cmd: 'all.eventShoutout' },
    onclick: e => { e.stopPropagation(); shoutOut(p); } });
}
// A gift's progress towards the channel's sub goal, as Twitch's chat shows it: where it is now / the goal, a bar under it
function goalEl(m){
  if (!m.goal) return null;
  const { now, of, what } = m.goal;
  return element('span', { class: 'al-goal' + (now >= of ? ' done' : ''), title: `${what ? what + ' goal' : 'Goal'}: ${now.toLocaleString('en-US')} of ${of.toLocaleString('en-US')}` },
    element('span', 'al-goal-n', element('b', null, now.toLocaleString('en-US')), ` / ${of.toLocaleString('en-US')}`),
    element('i', { style: `--p:${Math.min(100, Math.round(now / of * 100))}%` }));
}
// A raid's line: Shout out who raided, then ✓ Shouted out
function raidSo(m){
  const raid = m.kind === 'event' && ((m.support && m.support.kind === 'raid') || m.event === 'raid'), p = raid && shoutable(m);
  if (!p) return null;
  const t = soSentAt(p);
  if (t && Date.now() - t < 12 * 3600000) return element('span', { class: 'al-so done', title: 'You shouted them out' }, element('i', { html: icon.check }), 'Shouted out');
  return element('button', { type: 'button', class: 'al-so', title: `Shout out ${m.sender} in ${PLAT_NAME[m.site]} chat`, dataset: { cmd: 'all.raidShoutout' },
    onclick: e => { e.stopPropagation(); shoutOut(p); } }, element('i', { html: icon.megaphone }), 'Shout out');
}
// The line menu's Shout out (in its chat), and with a streamer's several sites you can send on, a submenu: in its chat or
// in every chat. Who it's for is the line's sender, named in the menu's top; a chat bot's message is about someone else: named
function shoutItems(m, view, item, group){
  const p = shoutable(m); if (!p) return [];
  const chs = sendSites(view.w), chip = t => element('em', null, t), label = p.from ? `Shout out ${p.name}` : 'Shout out';
  if (chs.length < 2){
    const one = item(label, icon.megaphone, () => shoutOut(p), { cmd: 'all.menuShoutout' });
    one.classList.add('so-li'); one.appendChild(element('span', 'so-on', chip(`${PLAT_NAME[m.site]} chat`)));
    return [one];
  }
  const every = item('In every chat', icon.megaphone, () => shoutOut(p, { chs }), { cmd: 'all.menuShoutoutAll' });
  every.appendChild(element('span', 'so-on', ...chs.map(ch => chip(PLAT_NAME[platOf(ch)]))));
  const row = group(label, icon.megaphone, 'all.menuShout', [item(`In ${PLAT_NAME[m.site]} chat`, icon.megaphone, () => shoutOut(p), { cmd: 'all.menuShoutout' }), every]);
  row.classList.add('so-li');
  return [row];
}
function lineEl(m){
  if (m.kind === 'mine') return m.state === 'seen' || m.state === 'dropped' || (m.cmd && m.state !== 'failed') ? null : mineEl(m);   // (a command: a line only if it couldn't be sent)
  if (m.ch && siteOff(ownerOf(m.ch), m.ch)) return null;   // (its site switched off in this ALL; your own lines stay)
  if (m.kind === 'held') return heldEl(m);
  if (m.kind === 'raidout'){
    // (Twitch's countdown: getting ready, then raided; or called off)
    const viewers = m.viewers ? ` · ${m.viewers.toLocaleString('en-US')} ${m.viewers === 1 ? 'viewer' : 'viewers'}` : '', left = m.soon ? raidLeft(m) : -1;
    return element('div', { class: `al-ev al-raidout al-${SITE_CLASS[m.site]}${m.soon ? ' al-raidsoon' : ''}${m.off ? ' al-raidoff' : ''}`, dataset: { key: m.site + ':' + m.id } },
      siteBadge(m.site, {}, siteNum(m.ch)), element('span', { class: 'al-evt', html: icon.raid }),
      m.soon ? element('span', 'al-evw', element('b', null, nameOf(m.ch)), ' is raiding ', element('b', null, chLabel(m.to)), element('span', 'al-amt', viewers))
        : m.off ? element('span', 'al-evw', element('b', null, nameOf(m.ch)), ' called off the raid on ', element('b', null, chLabel(m.to)))
        : element('span', 'al-evw', element('b', null, nameOf(m.ch)), ' raided ', element('b', null, chLabel(m.to)), element('span', 'al-amt', ` on ${PLAT_NAME[m.site]}${viewers}`)),
      m.soon ? left >= 0 && element('span', { class: 'al-tag al-tag-raid al-raidin', title: `${PLAT_NAME[m.site]} sends the raid by then, or sooner` }, left ? `in ${left >= 60 ? `${Math.floor(left / 60)}m ${left % 60}s` : `${left}s`}` : 'any moment')
        : m.off ? ''
        : m.opened ? element('span', 'al-tag al-tag-raid', 'Opened') : element('button', { type: 'button', class: 'al-go', dataset: { cmd: 'all.raidOpen' }, title: `Open ${chLabel(m.to)} in a window of its own`,
          onclick: () => { addParsed({ channel: m.to, only: null }); m.opened = true; redrawLine(m); } }, 'Open ›'));
  }
  if (m.kind === 'modlog') return element('div', { class: `al-ev al-log al-${SITE_CLASS[m.site]}` + (m.lift ? ' al-lift' : ''), dataset: { key: m.site + ':' + m.id } },
    siteBadge(m.site, {}, siteNum(m.ch)), element('span', { class: 'al-evt', html: SHIELD }), element('span', 'al-evw', ...m.words.map(x => x instanceof Node ? x.cloneNode(true) : x)));
  const site = PLAT_NAME[m.site] || m.site;
  const who = element('span', 'al-who', siteBadge(m.site, { title: site }, siteNum(m.ch)), (m.sentIn || m.sharedAs) && sharedEl(m), ...badgeEls(m));
  const can = m.kind === 'message' && !whyNot(m, 'delete'), canAll = can && !whyNot(m);
  const st = nameStyle(m);
  const name = element('b', { class: 'al-n' + (can ? ' can' : '') + pillCls(st), style: st, role: 'button', tabindex: '-1', dataset: { cmd: 'all.profile' },
    title: `${m.sender}'s card on ${site}` + (canAll ? `\n${kShift()}-click: delete · ${kCtrl()}-click: time out (${durText(lastTimeout())}) · ${kCtrl()}+${kShift()}-click: ban` : can ? `\n${kShift()}-click: delete` : ''),
    onclick: e => nameClick(m, e) }, m.sender);
  // (a reward redeemed with text, its reward named (Kick's): the card one without text is, its text as the card's message;
  // with events hidden, still their message, with the reward's tag)
  const redeemCard = m.kind === 'message' && m.redeem && m.redeem.title && eventsMode !== 'hidden';
  if (m.kind === 'event' || redeemCard){
    if (eventsMode === 'hidden') return null;
    const summary = redeemCard ? [{ strong: m.sender }, { text: ' redeemed ' }, { strong: m.redeem.title }] : m.summary;
    const full = eventsMode === 'full' || !summary;
    const words = full ? [redeemCard ? `${m.sender} redeemed ${m.redeem.title}` : m.text || m.sender] : summary.map((x, i) => x.strong ? element('b', i ? 'al-amt' : null, x.strong) : x.text);
    const to = m.gift ? m.gift.to : [], me = meOn(m.site);
    const open = m.open && !full;
    return element('div', { class: `al-ev al-${SITE_CLASS[m.site]}${full ? ' al-full' : ''}${open ? ' al-open al-can' : ''}${to.length ? ' al-gift' : ''}${m.gift && m.gift.me ? ' al-gift-me' : ''}`, dataset: { key: m.site + ':' + m.id },
      'aria-expanded': open && 'true', title: open && 'Back to one line', onpointerenter: e => evOpenable(m, e.currentTarget), onclick: e => evToggle(m, e) }, siteBadge(m.site, {}, siteNum(m.ch)),
      element('span', 'al-evt', element('span', 'al-evw', ...words), m.parts.length ? element('span', 'al-evm', ...partsEl(m.parts, m.ch)) : ''),
      // (a raid: shout out who raided, Settings › Shoutouts; then that it's done)
      raidSo(m), eventSo(m), goalEl(m),
      // (a shoutout: open the channel it points to, as a raid's line does)
      m.shoutout && element('button', { type: 'button', class: 'al-go', dataset: { cmd: 'all.shoutoutOpen' }, title: `Open ${chLabel(m.shoutout)} in a window of its own`, onclick: () => addParsed({ channel: m.shoutout, only: null }) }, 'Open ›'),
      // (who got them: a row under it, its button first, their names after it while open)
      to.length > 0 && element('div', 'al-gl',
        element('button', { type: 'button', class: 'al-gto', 'aria-expanded': String(!!m.giftOpen), dataset: { cmd: 'all.giftTo' }, title: m.giftOpen ? 'Hide who got them' : 'Who got them',
          onclick: () => { m.giftOpen = !m.giftOpen; redrawLine(m); } }, `${to.length} ${to.length === 1 ? 'recipient' : 'recipients'}`, element('i', { html: CHEVRON })),
        m.gift.me && element('span', { class: 'al-tag al-tag-at', title: 'You got one of them' }, 'To you'),
        ...(m.giftOpen ? to.map(r => element('span', { class: 'al-gc' + (me && r.login === me ? ' me' : '') }, r.name)) : [])));
  }
  // (someone's first message in this chat: Twitch's tag on it, to everyone, or its mark, to moderators; marked once)
  const first = m.first || (m.marks || []).some(x => x.type === 'first_time_chatter'), marks = (m.marks || []).filter(x => x.type !== 'first_time_chatter');
  const cls = ['al-m', m.toMe === 'reply' ? 'al-rep' : m.toMe === 'at' || m.toMe === 'word' ? 'al-me' : '', m.spam ? 'al-spam' : '', m.bot ? 'al-bot' : '', m.deleted ? 'al-del' : '', m.highlight ? 'al-hl' : '', m.animated ? 'al-anim' : '',
    m.announce ? 'al-ann al-ann-' + m.announce : '', m.redeem ? 'al-rw' : '', m.streak ? 'al-streak' : '', first ? 'al-first' : ''].filter(Boolean).join(' ');
  const hideBot = m.bot && !botsShown && !m.open;
  const body = hideBot ? element('span', 'al-hid', 'hidden') : m.tr && !m.trOrig ? element('span', 'al-txt', m.tr.text)
    : m.streak && !m.parts.length ? element('span', 'al-txt al-quiet', `watched ${m.streak} streams in a row`)
    : m.giant ? element('span', 'al-txt al-giant', ...partsEl(m.parts.map(p => (p.emote ? { ...p, emote: bigEmote(p.emote) } : p)), m.ch))   // (a giant emote: under the name, big)
    : element('span', 'al-txt', ...partsEl(m.parts, m.ch));
  const tags = [
    m.toMe === 'at' && element('span', 'al-tag al-tag-at', '@YOU'),
    shoutTag(m),
    m.toMe === 'word' && element('span', { class: 'al-tag al-tag-at', title: 'A word you watch for (Settings › Mentions)' }, m.word),
    m.spam && element('span', { class: 'al-tag al-tag-spam' + (m.spam.abuse ? ' abuse' : ''), title: m.spam.why }, m.spam.abuse ? 'Abuse?' : 'Spam?'),
    m.tr && !hideBot && element('button', { type: 'button', class: 'al-tag al-tag-tr', title: m.trOrig ? 'Show the translation' : 'Show the original', dataset: { cmd: 'all.translation' },
      onclick: () => { m.trOrig = !m.trOrig; redrawLine(m); } }, `${m.trOrig ? 'Original' : 'Translated'}${m.tr.from ? ' · ' + m.tr.from.toUpperCase() : ''}`),
    m.toMe === 'reply' && element('span', { class: 'al-tag al-tag-rp' + (m.bot ? ' soft' : '') }, m.bot ? 'TO YOU' : 'REPLY'),
    m.toMe === 'at' && m.bot && element('span', 'al-tag al-tag-rp soft', 'TO YOU'),
    m.highlight && element('span', 'al-tag al-tag-hl', 'Highlighted'),
    m.animated && element('span', { class: 'al-tag al-tag-anim', title: 'Sent with a message effect (a power-up)' }, 'Animated'),
    first && element('span', { class: 'al-tag al-tag-first', title: MARKS.first_time_chatter[1]() }, MARKS.first_time_chatter[0]),
    ...flagTags(m),
    m.allowed && element('span', { class: 'al-held-end ok', title: `A moderator let it through after ${heldWho(m.site)} held it${heldByOf(m.site) ? '' : ' for review'}` }, '✓ allowed' + resolvedBy(m.allowed)),
    ...marks.map(x => { const k = MARKS[x.type]; return element('span', { class: 'al-tag al-tag-mark', title: k ? k[1](x) : `${PLAT_NAME[m.site]} marks it: ${x.type.replace(/_/g, ' ')}` }, k ? k[0] : x.type.replace(/_/g, ' ')); }),
    m.streak && element('span', { class: 'al-tag al-tag-streak', title: `Watched ${m.streak} streams in a row` }, `Watch streak · ${m.streak}`),
    m.announce && element('span', 'al-tag al-tag-ann', 'Announcement'),
    m.bits && element('span', 'al-tag al-tag-bits', `${m.bits} bits`),
    m.redeem && element('span', { class: 'al-tag al-tag-rw', title: 'A reward redeemed with channel points', style: m.redeem.color ? { '--rw': m.redeem.color } : {} }, m.redeem.title || 'Channel points'),
    m.deleted && element('span', { class: 'al-tag al-tag-del' + (m.deleted.ai ? ' ai' : ''), dataset: { copy: removedNote(m.deleted) } },
      m.deleted.ai ? ['Deleted', 'AI moderation', ...m.deleted.rules].join(' · ') : m.deleted.by === 'ban' ? 'Banned' : m.deleted.by === 'timeout' ? 'Timed out' + (m.deleted.secs ? ` · ${durText(m.deleted.secs)}` : '') : m.deleted.by === 'clear' ? 'Chat cleared' : 'Deleted' + (m.deleted.who ? ` by ${m.deleted.who}` : '')),
    m.bot && !botsShown && element('button', { type: 'button', class: 'al-show linkish', dataset: { cmd: 'all.showBot' }, onclick: e => { m.open = !m.open; e.target.closest('.al-m').replaceWith(lineEl(m)); } }, m.open ? 'Hide' : 'Show')
  ].filter(Boolean);
  if (m.toMe === 'at' && m.bot) tags.splice(0, 1);   // (a bot's @: marked as to you, softly)
  const so = shoutable(m);   // (Settings › Shoutouts on, someone else's message: chat/shoutout.js)
  const hover = !m.deleted && element('span', 'al-hb',
    so && element('button', { type: 'button', class: 'al-so-b', title: so.from ? `Shout out ${so.name} on ${site} (from ${so.from}'s message)` : `Shout out ${m.sender} on ${site}`, 'aria-label': `Shout out ${so.from ? so.name : m.sender} on ${site}`, html: icon.megaphone, dataset: { cmd: 'all.shoutout' }, onclick: () => shoutOut(so) }),
    element('button', { type: 'button', title: `Reply on ${site}`, 'aria-label': `Reply to ${m.sender} on ${site}`, html: icon.reply, dataset: { cmd: 'all.reply' }, onclick: () => startReply(m) }),
    can && element('button', { type: 'button', title: `Delete on ${site} (${kShift()}-click the name)`, 'aria-label': `Delete ${m.sender}'s message on ${site}`, html: icon.bin, dataset: { cmd: 'all.delete' }, onclick: () => modAct(m, 'delete') }),
    element('span', 'al-hb-div'),
    element('button', { type: 'button', title: 'More', 'aria-label': 'More', html: DOTS, dataset: { cmd: 'all.more' }, onclick: e => openLineMenu(m, e.currentTarget) }));
  return element('div', { class: cls, dataset: { key: m.site + ':' + m.id }, oncontextmenu: e => { e.preventDefault(); openLineMenu(m, e); } }, hover,
    m.reply && element('span', 'al-q', '↩ replying to ', element('b', null, m.reply.login && m.reply.login === meOn(m.site) ? 'you' : m.reply.sender), m.reply.body ? ': ' + m.reply.body : ''),
    element('div', 'al-line', who, name, m.action ? ' ' : ': ', body, ...tags),
    m.flags && m.flags.includes('restricted') && element('div', 'al-only', 'Only mods see this message'));
}
// What a removed message says when copied, as Kick's own chat has it: (Deleted) AI Mod [Sexual]
const removedNote = d => !d ? '' : d.ai ? ['(Deleted) AI Mod', ...d.rules.map(r => `[${r.charAt(0).toUpperCase()}${r.slice(1)}]`)].join(' ')
  : `(${d.by === 'ban' ? 'Banned' : d.by === 'timeout' ? 'Timed out' + (d.secs ? ` · ${durText(d.secs)}` : '') : d.by === 'clear' ? 'Chat cleared' : 'Deleted' + (d.who ? ` by ${d.who}` : '')})`;
// Lines selected in ALL, as text to paste: emotes as their names, a removed message with why (removedNote) and no other
// tags, buttons or site badge; a line each (and what it replies to on a line of its own)
function selectedText(sel){
  if (!sel || !sel.rangeCount) return '';
  const box = element('div');
  for (let i = 0; i < sel.rangeCount; i++) box.append(sel.getRangeAt(i).cloneContents());
  box.querySelectorAll('img.al-e').forEach(e => e.replaceWith(e.dataset.send || e.alt));
  box.querySelectorAll('.al-tag-del').forEach(e => e.replaceWith(' ' + e.dataset.copy));
  box.querySelectorAll('.al-hb, .al-tag, .al-who .pi, button').forEach(e => e.remove());
  box.querySelectorAll('.al-q').forEach(e => e.append('\n'));
  const rows = box.querySelectorAll('.al-m, .al-ev');
  return (rows.length ? [...rows] : [box]).map(r => r.textContent).join('\n').split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
function addLine(view, m){
  const list = view.list, stick = atEnd(view);
  const el = lineEl(m); if (!el) return;
  view.empty.hidden = true;
  list.append(el);
  while (list.children.length > MAX) list.firstChild.remove();
  if (stick){ list.scrollTop = list.scrollHeight; view.atEnd = true; } else view.more.hidden = false;
}
// The list at its newest lines (or nearly): measured with its height as last drawn, so a list made shorter a moment ago
// (the row of emotes, a bar, before its ResizeObserver puts it back at the bottom) still counts as at its newest lines
const atEnd = view => view.list.scrollHeight - view.list.scrollTop - (view.listH ?? view.list.clientHeight) < 60;
function buildView(w){
  const s = ownerOf(w.channel), f = feedOf(s);
  const list = element('div', { class: 'all-list', tabindex: '-1', role: 'log', 'aria-label': `${nameOf(w.channel)}'s chats together`, 'aria-live': 'off' });
  const empty = element('div', 'all-empty');
  const more = element('button', { type: 'button', class: 'all-more', hidden: true, dataset: { cmd: 'all.latest' }, onclick: () => { list.scrollTop = list.scrollHeight; more.hidden = true; } }, 'New messages ↓');
  list.addEventListener('copy', e => { const t = selectedText(getSelection()); if (!t || !e.clipboardData) return; e.preventDefault(); e.clipboardData.setData('text/plain', t); });
  list.addEventListener('scroll', () => { view.atEnd = atEnd(view); if (view.atEnd) more.hidden = true; });
  // The list at its newest lines stays there when it gets shorter or taller (the row of emotes, the modes, the reply or
  // lock bar over the box come and go, the window is resized): as a new line keeps it there (addLine). Scrolled up, it stays put.
  const ends = new ResizeObserver(() => { fitRoom(view); if (view.atEnd) list.scrollTop = list.scrollHeight; view.listH = list.clientHeight; });
  ends.observe(list);
  const filt = element('button', { type: 'button', class: 'all-filt', 'aria-label': 'What ALL shows', 'aria-haspopup': 'menu', html: FILTER, dataset: { cmd: 'all.filters' } });
  const fm = element('div', { class: 'pop all-lm all-fm', role: 'menu', 'aria-label': 'What ALL shows', hidden: true });
  const modes = element('div', { class: 'all-modes', hidden: true, role: 'status', 'aria-live': 'polite' });
  const health = element('div', { class: 'all-health', hidden: true, role: 'alert' });
  const ecard = element('div', { class: 'pop all-ecard', hidden: true, role: 'tooltip' });
  const pick = element('button', { type: 'button', class: 'all-pick', dataset: { cmd: 'all.sendSite' }, 'aria-haspopup': 'menu' });
  const input = emoteBox({ 'aria-label': 'Message', dataset: { cmd: 'all.message' } }, () => view.emotePics, t => pastedEmotes(view, view.w, t));
  const menu = element('div', { class: 'pop all-menu', role: 'menu', hidden: true });
  const bar = element('div', { class: 'all-rb', hidden: true });
  const at = element('div', { class: 'pop all-at', role: 'listbox', hidden: true });
  const lm = element('div', { class: 'pop all-lm', role: 'menu', hidden: true });
  const lmSub = element('div', { class: 'pop all-lm all-lm-sub', role: 'menu', hidden: true });
  const sendB = element('button', { type: 'button', class: 'all-send-b', 'aria-label': 'Send', html: SEND, disabled: true, dataset: { cmd: 'all.send' } });
  const emo = element('button', { type: 'button', class: 'all-emo-b', title: 'Emotes', 'aria-label': 'Emotes', 'aria-haspopup': 'dialog', html: SMILEY, dataset: { cmd: 'all.emotes' } });
  const ep = element('div', { class: 'pop all-ep', role: 'dialog', 'aria-label': 'Emotes', hidden: true });
  const recent = element('div', { class: 'all-re', role: 'toolbar', 'aria-label': 'Emotes you used last', hidden: true });
  const pins = element('div', { class: 'all-pins', hidden: true, role: 'region', 'aria-label': 'Pinned messages' });
  const hype = element('div', { class: 'all-hype', hidden: true, role: 'status', 'aria-label': 'Hype train' });
  const poll = element('div', { class: 'all-poll', hidden: true, role: 'region', 'aria-label': 'Poll' });
  const pollChip = element('button', { type: 'button', class: 'all-pinchip all-pollchip', hidden: true, dataset: { cmd: 'all.polls' },
    onclick: () => { view.pollsShown = !view.pollsShown; renderPoll(view); fitRoom(view); } });
  const pinChip = element('button', { type: 'button', class: 'all-pinchip', hidden: true, dataset: { cmd: 'all.pins' },
    onclick: () => { view.pinsShown = !view.pinsShown; renderPins(view); } });
  const heldChip = element('button', { type: 'button', class: 'all-heldchip', hidden: true, dataset: { cmd: 'all.held' }, title: 'Go to the oldest message waiting for a moderator',
    onclick: () => jumpHeld(view) });
  const mv = element('div', { class: 'pop all-lm all-mv', role: 'menu', 'aria-label': 'Mod views', hidden: true });
  const el = element('div', { class: 'all-view' }, element('div', 'all-top', element('span', 'all-sites'), heldChip, pinChip, pollChip, filt), hype, health, pins, poll, element('div', 'all-lw', list, more), empty,
    element('div', 'all-cmp', bar, modes, recent, element('div', 'all-box', pick, input, emo, sendB)), menu, at, lm, lmSub, mv, ep, fm, ecard);
  const view = { el, list, empty, more, filt, fm, modes, health, ecard, hype, pins, poll, pollChip, pollsShown: true, pollAt: '', pinChip, heldChip, pinsShown: false, pinsOpen: false, pinFull: false, pinAt: '', s, pick, input, menu, bar, at, lm, lmSub, mv, ep, emo, recent, sendB, w, ends, atEnd: true, lock: null, atList: [], atSel: 0, atMode: '' };
  view.fly = flyouts(lm, lmSub, { zoom: () => parseFloat(el.style.zoom) || 1 });
  closeOnOutside(lm, { button: lmSub });
  closeOnOutside(fm, { button: filt });
  el.addEventListener('pointerdown', () => allSeen(w));
  el.addEventListener('click', e => { if (blowOn && !e.target.closest('a, button, input, img, .all-in, .al-n, .pop')) blowUp(w); });   // (Blow up chat: clicking into ALL, as into a site's chat; not on what you clicked to use)
  el.addEventListener('focusin', () => allSeen(w));
  filt.onclick = () => { if (fm.hidden) openFilters(view); else fm.hidden = true; };
  closeOnOutside(ep, { button: emo });
  emo.onclick = () => openEmotePicker(view, w);
  sendB.onclick = () => { sendNow(view, w); input.focus(); };
  closeOnOutside(mv, { button: () => mv.btn });   // (whichever title bar button opened it)
  closeOnOutside(menu, { button: pick });
  pick.onclick = () => { if (view.lock) return flash('Locked to this site · Esc or ✕ unlocks'); if (menu.hidden) openPickMenu(view, w); else menu.hidden = true; };
  input.addEventListener('keydown', e => {
    if (!at.hidden && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)){
      e.preventDefault();
      if (e.key === 'Escape') at.hidden = true;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){ view.atSel = (view.atSel + (e.key === 'ArrowDown' ? 1 : -1) + view.atList.length) % view.atList.length; (view.atMode === 'emote' ? renderEmoteList : view.atMode === 'cmd' ? renderCmds : renderAt)(view); }
      else (view.atMode === 'emote' ? pickEmote : view.atMode === 'cmd' ? pickCmd : pickAt)(view, w, view.atList[view.atSel]);
      return;
    }
    if (e.key === 'Escape' && view.lock){ e.preventDefault(); setLock(view, w, null); }
    else if (e.key === 'Enter' && !e.isComposing){ e.preventDefault(); sendNow(view, w); }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey){
      e.preventDefault();
      if (view.lock) flash(`Locked to ${PLAT_NAME[platOf(view.lock.ch)]} while ${LOCK_WHY[view.lock.kind]} · Esc unlocks`);
      else if (e.shiftKey) cycleTabs(w); else stepSend(view, w, 1);
    }
  });
  input.addEventListener('input', () => { syncSendB(view, w); if (suggestCmd(view, w)) return; suggestAt(view, w); if (view.at.hidden || view.atMode === 'emote') suggestEmote(view, w); if (!input.value.trim() && view.lock && (view.lock.kind === 'at' || view.lock.kind === 'emote')) setLock(view, w, null); });
  list.append(...f.msgs.map(lineEl).filter(Boolean));
  // the chat's text size: Chat text size, times this chat's own (Chat Stage, Chat Rail and Blow up make one bigger, on its view)
  view.sizeObs = new MutationObserver(() => fitSize(view));
  view.sizeObs.observe(w.el, { attributes: true, attributeFilter: ['style'], subtree: true });
  fitSize(view);
  return view;
}
// In a short chat, what's over and under the list gives way so the list keeps at least ROOM_LINES lines: first the row
// of emotes you used last, then the pins' strip (the pill still says how many), then the health line (its site's badge
// still says so, amber). Each is measured while it shows; the list's room without them is the same either way.
const ROOM_LINES = 3, LINE_H = 27, LIST_PAD = 14;   // (a line: 14px text, 1.5 high, 3px over and under; the list's own padding)
const YIELDS = [['health', 'all-no-health'], ['poll', 'all-no-poll'], ['pins', 'all-no-pins'], ['recent', 'all-no-re']];   // (the last gives way first)
function fitRoom(view){
  const el = view.el, sizes = view.yieldH || (view.yieldH = {});
  const own = YIELDS.map(([k, cls]) => {
    const x = view[k], off = x.hidden || (k === 'recent' && el.classList.contains('all-blocked'));   // (not there anyway)
    if (!off && x.offsetHeight){ const c = getComputedStyle(x); sizes[k] = x.offsetHeight + (parseFloat(c.marginTop) || 0) + (parseFloat(c.marginBottom) || 0); }
    return { k, cls, h: off ? 0 : sizes[k] || 0, shown: !off && !!x.offsetHeight };
  });
  let room = view.list.clientHeight + own.reduce((n, y) => n + (y.shown ? y.h : 0), 0);   // (the list without any of them)
  const need = ROOM_LINES * LINE_H + LIST_PAD;
  own.forEach(y => { const keep = room - y.h >= need; if (keep) room -= y.h; el.classList.toggle(y.cls, !keep && y.h > 0); });
}
// ALL's text the size of the chat's: Chat text size, times the bigger size Chat Stage, Chat Rail or Blow up give this chat
function fitSize(view){
  const own = view.w.view && view.w.view.style ? parseFloat(view.w.view.style.zoom) || 1 : 1;
  const z = Math.round(chatZoom() * own * 100) / 100, was = view.el.style.zoom;
  if (String(z === 1 ? '' : z) !== was) view.el.style.zoom = z === 1 ? '' : String(z);
}
// A site's part of ALL that stopped working (chat/all-health.js): one line above the list, what isn't working, with See
// it on … (its own chat, where nothing is lost) and Report for a fix; ✕ hides it until it changes
function renderHealth(view, w, chs){
  const bad = chs.map(ch => [ch, healthState(ch)]).filter(([, h]) => h && !h.hidden);
  view.health.hidden = !bad.length;
  view.health.replaceChildren(...bad.map(([ch, h]) => element('div', 'all-hl',
    element('i', { class: 'all-hl-ic', html: icon.alert }), chBadge(ch),
    element('span', 'all-hl-t', h.why),
    element('button', { type: 'button', class: 'all-hl-x', 'aria-label': 'Hide', title: 'Hide (it comes back if it changes)', html: icon.close, dataset: { cmd: 'all.healthHide' }, onclick: () => { h.hidden = true; renderHealth(view, w, chs); } }),
    element('div', 'all-hl-acts',
      element('button', { type: 'button', class: 'all-hl-rep', dataset: { cmd: 'all.healthReport' }, title: 'Saves what\'s needed to fix it, without names, ids or words', onclick: () => reportHealth([ch]) }, 'Report for a fix'),
      element('button', { type: 'button', class: 'linkish', dataset: { cmd: 'all.healthSee' }, onclick: () => seeIt(ch) }, `See it on ${PLAT_NAME[platOf(ch)]} ›`)))));
}
// The sites it hears, the filter pill, and what it says while it has nothing yet
function renderTop(view, w){
  const chs = tabChannels(w), heard = chs.filter(ch => frameOf(w).some(o => o.channel === ch && o.kind === 'chat'));
  // each site's switch: shown in ALL or hidden (faded and crossed), and whether it's offline or ALL has trouble reading it
  view.el.querySelector('.all-sites').replaceChildren(...chs.map(ch => { const bad = healthState(ch), p = platOf(ch), off = siteOff(view.s, ch), name = siteName(ch);
    const state = bad ? bad.why : `${name}${heard.includes(ch) ? '' : ': offline'}`;
    return chBadge(ch, { tag: 'button', type: 'button', class: [heard.includes(ch) ? '' : 'dim', bad ? 'warn' : '', off ? 'off' : ''].filter(Boolean).join(' '), 'aria-pressed': String(!off), dataset: { cmd: 'all.site' },
      title: `${state}\n${off ? `Show ${name} in ALL` : `Hide ${name} in ALL`}`, 'aria-label': `${name} in ALL`, onclick: () => toggleSite(view.s, ch) }); }));
  renderHealth(view, w, chs);
  view.filt.title = `What ALL shows · bots ${botsShown ? 'shown' : 'hidden'}, events ${eventsMode}`;
  view.filt.classList.toggle('set', botsShown || eventsMode !== 'short' || !hypeShown);   // (a dot: not as it starts)
  if (!view.fm.hidden) openFilters(view);
  const names = heard.map(ch => PLAT_NAME[platOf(ch)]), off = chs.filter(ch => !heard.includes(ch)).map(ch => PLAT_NAME[platOf(ch)]);
  renderCmp(view, w);
  view.empty.replaceChildren(element('b', null, names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.slice(-1)} chats together` : `${names[0] || 'Their'} chat`),
    off.length ? element('span', null, `${off.join(' and ')} ${off.length > 1 ? 'are' : 'is'} offline`) : '', element('small', null, 'New messages show here as they arrive.'));
  view.empty.hidden = !!view.list.children.length;
  renderPins(view);
  renderHype(view);
  renderPoll(view);
  renderHeld(view);
}

/* ---- Twitch's hype train: a strip under ALL's top bar while one runs in a chat it reads ----
   Its level, how far it is towards the next (filled), and the time left (a ring and the minutes): amber in the last
   minute, a soft pulse in the last 30 seconds. A level up flashes its new level for a moment; a Golden Kappa train is
   gold. Ended, it says how far it got for 10 seconds. One strip a train (newest first), each its chat's when ALL reads
   two Twitch chats. The strips are drawn again when news comes, and their times every second (hypeTick). */
const hypes = new Map();   // streamer id -> Map(channel -> { id, level, value, goal, expires, golden, started, upAt, over })
const HYPE_UP = 3000, HYPE_OVER = 10000, HYPE_LATE = 15000, HYPE_LEVEL = 5 * 60000;
let hypeTimer = 0;
function hypeNews(s, ch, m){
  if (!s) return;
  const all = hypes.get(s.id) || new Map(); hypes.set(s.id, all);
  const was = all.get(ch), same = was && was.id === m.id;
  if (m.state === 'end'){ if (!same || was.over) return; was.over = Date.now(); }
  else {
    if (same && was.over) return;   // (news after its end)
    all.set(ch, { ...(same ? was : { started: Date.now(), upAt: 0 }), id: m.id, level: m.level, value: m.value, goal: m.goal || (same ? was.goal : 0),
      expires: m.expires || (same ? was.expires : 0), golden: m.golden || (same && was.golden), upAt: same && m.level > was.level ? Date.now() : same ? was.upAt : 0, over: 0 });
  }
  const view = viewFor(s); if (view) renderHype(view);
  if (!hypeTimer) hypeTimer = setInterval(hypeTick, 1000);
}
// The trains a streamer's ALL shows now (ended ones gone after a while, one Twitch never said ended once well past its time)
function hypeTrains(s){
  const all = hypes.get(s.id); if (!all) return [];
  const now = Date.now();
  all.forEach((t, ch) => { if ((t.over && now - t.over > HYPE_OVER) || (!t.over && t.expires && now - t.expires > HYPE_LATE)) all.delete(ch); });
  if (!all.size) hypes.delete(s.id);
  return [...all.entries()].map(([ch, t]) => ({ ...t, ch })).filter(t => hypeShown && !siteOff(s, t.ch)).sort((a, b) => b.started - a.started);
}
const mmss = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
// what a strip shows that changes by the second: its classes, the ring and the time
function hypeLook(t, now = Date.now()){
  const left = t.expires ? Math.max(0, t.expires - now) : 0, up = !t.over && t.upAt && now - t.upAt < HYPE_UP;
  return { left, up, cls: 'all-ht' + (t.golden ? ' gold' : '') + (t.over ? ' done' : '') + (up ? ' up' : '') + (!t.over && t.expires && left < 60000 ? ' soon' : '') + (!t.over && t.expires && left < 30000 ? ' last' : ''),
    ring: Math.round(Math.min(1, left / HYPE_LEVEL) * 100) + '%' };
}
function renderHype(view){
  const trains = hypeTrains(view.s), twitchChs = tabChannels(view.w).filter(ch => chatHas(platOf(ch)).hypeTrains).length;
  view.hype.hidden = !trains.length;
  view.hype.replaceChildren(...trains.map(t => {
    const L = hypeLook(t), pct = t.goal ? Math.min(100, Math.round(t.value / t.goal * 100)) : 0;
    const name = t.over ? 'Hype Train over' : L.up ? `Level ${t.level}!` : t.golden ? 'Golden Kappa Train' : 'Hype Train';
    return element('div', { class: L.cls, dataset: { ch: t.ch }, style: { '--left': L.ring },
      title: t.over ? `It reached level ${t.level}` : `Level ${t.level} · ${pct}% of the way to level ${t.level + 1}${t.expires ? ` · ${mmss(L.left)} left` : ''}` },
      !t.over && element('span', { class: 'all-ht-fill', style: { width: pct + '%' } }),
      element('i', { class: 'all-ht-i', html: TRAIN }), element('span', 'all-ht-lv', `LV ${t.level}`), element('span', 'all-ht-nm', name),
      element('span', 'all-ht-who', twitchChs > 1 ? '· ' + nameOf(t.ch) : ''),
      t.over ? element('span', 'all-ht-ok', `Reached level ${t.level}`) : element('span', 'all-ht-pc', pct + '%'),
      !t.over && t.expires && element('span', 'all-ht-cd', element('i'), element('b', null, mmss(L.left))));
  }));
}
// Every second while a train runs: the times, and the strips drawn again when one's look changes (a level up's flash
// over, the last minute, ended, gone)
function hypeTick(){
  if (!hypes.size){ clearInterval(hypeTimer); hypeTimer = 0; return; }
  const now = Date.now();
  wins.forEach(w => {
    const view = w.allView; if (!view || !hypes.has(view.s.id)) return;
    const trains = hypeTrains(view.s), strips = [...view.hype.children];
    if (strips.length !== trains.length || trains.some((t, i) => strips[i].dataset.ch !== t.ch || strips[i].className !== hypeLook(t, now).cls)) return renderHype(view);
    trains.forEach((t, i) => { const L = hypeLook(t, now), cd = strips[i].querySelector('.all-ht-cd b'); strips[i].style.setProperty('--left', L.ring); if (cd) cd.textContent = mmss(L.left); });
  });
}

/* ---- sending: Send on [K ▾] (in-site/send.js types it into that site's own chat box) ---- */
// The sites you can send on: their chat is open in this window and loaded; YouTube only once its live chat is found
function sendSites(w){
  return tabChannels(w).filter(ch => {
    const m = frameOf(w).find(o => o.kind === 'chat' && o.channel === ch);
    return !!m && !!m.ready && (platform(ch).offlineChat || !!infoFor(ch)?.live);
  });
}
const sendSaved = () => { const o = settings.json('allSend', {}); return o && typeof o === 'object' ? o : {}; };
// The site it sends on: the last one used for this streamer, else their main channel, else the first that can
function sendSite(w){
  const lock = w.allView && w.allView.lock; if (lock) return lock.ch;
  const s = ownerOf(w.channel), ok = sendSites(w), was = sendSaved()[s.id];
  return ok.includes(was) ? was : ok.includes(s.main) ? s.main : ok[0] || null;
}
function setSendSite(view, w, ch){
  settings.set('allSend', { ...sendSaved(), [ownerOf(w.channel).id]: ch });
  renderCmp(view, w);
}
function stepSend(view, w, d){
  const ok = sendSites(w), cur = sendSite(w);
  if (ok.length < 2) return flash(ok.length ? `Only ${PLAT_NAME[platOf(ok[0])]} can be sent on right now` : 'No chat to send on right now');
  setSendSite(view, w, ok[(ok.indexOf(cur) + d + ok.length) % ok.length]);
}
// The send button: in the send site's colour, there to press once there's something to send (a spinner while sending)
function syncSendB(view, w){
  const b = view.sendB, ch = sendSite(w), p = ch && PLAT_NAME[platOf(ch)];
  const r = ch ? chatRules(ch) : {};
  b.disabled = !p || !view.input.value.trim() || !!view.sending || !!r.wait || !!r.block;
  b.classList.toggle('busy', !!view.sending);
  b.classList.toggle('wait', !!r.wait); b.dataset.wait = r.wait ? String(r.wait) : '';
  b.title = view.sending ? 'Sending…' : r.wait ? `Slow mode: ${r.wait}s` : p ? `Send on ${p} (Enter)` : 'No chat to send on right now';
}
function renderCmp(view, w){
  const ch = sendSite(w), p = ch && platOf(ch);
  view.pick.replaceChildren(p ? chBadge(ch) : element('i', { class: 'pi dim' }, '–'),
    view.lock ? element('i', { class: 'all-lock', html: icon.lock, title: 'Locked to this site' }) : element('span', 'all-caret', '▾'));
  view.pick.classList.toggle('locked', !!view.lock);
  renderLock(view, w);
  view.pick.title = view.lock ? `Locked to ${siteName(ch)} while ${LOCK_WHY[view.lock.kind]} (Esc unlocks)` : p ? `Sending on ${siteName(ch)} (Tab: the next site)` : 'No chat to send on right now';
  // Settings › Chat › Channel name in chat boxes: its text, as the sites' boxes say it (the picker beside it shows the site)
  // (its modes say why you can't chat there: that, instead of the name)
  const rules = ch ? chatRules(ch) : null;
  view.input.placeholder = !p ? 'No chat to send on right now' : (rules.block ? `Can’t send on ${PLAT_NAME[p]}` : '') || chatBoxName(ch) || `Send a message on ${PLAT_NAME[p]}`;
  view.input.disabled = !p || !!rules.block;
  view.el.classList.toggle('all-blocked', !!(rules && rules.block));
  renderModes(view, w);
  view.input.maxLength = p ? PLATFORMS[p].chatMax : 500;
  view.el.dataset.send = p || '';
  syncSendB(view, w);
  renderRecent(view, w);
}
// The picker's menu: each of their sites, the ones you can't send on with why
function openPickMenu(view, w){
  const ok = sendSites(w), cur = sendSite(w), main = ownerOf(w.channel).main;
  const why = ch => { const i = infoFor(ch); return !platform(ch).offlineChat && !(i && i.live) ? 'no live chat found' : i && !i.live ? 'offline' : 'not open'; };
  view.menu.replaceChildren(
    ...tabChannels(w).map(ch => { const p = platOf(ch), can = ok.includes(ch);
      return element('button', { type: 'button', role: 'menuitemradio', class: 'all-mi' + (ch === cur ? ' on' : ''), disabled: !can, 'aria-checked': String(ch === cur), dataset: { cmd: 'all.sendOn' },
        onclick: () => { setSendSite(view, w, ch); view.menu.hidden = true; view.input.focus(); } },
        chBadge(ch), element('span', null, siteName(ch) + (can ? '' : ' · ' + why(ch))), ch === main ? element('small', null, 'Main') : ''); }),
    element('div', 'all-mh', element('kbd', null, 'Tab'), ' next site · ', element('kbd', null, '⇧Tab'), ' its own tab'));
  view.menu.hidden = false;
}
const SEND = '<svg viewBox="0 0 24 24"><path d="M4.5 12 3.2 5.1a1 1 0 0 1 1.4-1.1l15.6 7.1a1 1 0 0 1 0 1.8L4.6 20a1 1 0 0 1-1.4-1.1z"/><path d="M4.5 12h7"/></svg>';
const SEND_FAIL = {
  'no-box': p => `Can't chat on ${p} from here: you may need to sign in to ${p} (Settings › Accounts)`,
  disabled: p => `${p} isn't letting you chat right now (followers-only, slow mode or similar)`,
  'not-filled': p => `Couldn't type into ${p}'s chat box`,
  'not-sent': p => `${p} didn't send it: it's still in its chat box`,
  'no-answer': p => `${p}'s chat didn't answer in time`
};
// How long a send may take before its line says so (sendAgent takes about 3 s at most; YouTube's real press 1.5 s more):
// a chat page that never answers can't leave it on Sending…, and Retry works. ms: for the tests.
const SEND_LIMIT = { ms: 10000 };
const inTime = work => new Promise(done => { const t = setTimeout(() => done('no-answer'), SEND_LIMIT.ms); work.then(r => { clearTimeout(t); done(r); }, () => { clearTimeout(t); done('error'); }); });
// Once the chat's page has drawn a frame since drawTab (its next one can be a second away while it wasn't drawn), so the
// site's send runs at its usual pace. At most a second; a view that can't be asked: at once.
const drawn = m => Promise.race([askIn(m.view, 'new Promise(r => requestAnimationFrame(() => r(1)))').catch(() => 0), new Promise(r => setTimeout(r, 1000))]);
const sender = {
  mod: (m, action, id) => askIn(m.view, `(${modAgent})(${JSON.stringify(action)}, ${JSON.stringify(id)})`),
  // allow or deny a held message: by its chat page's own request where the site has one (its inSite.heldDecide: 'done',
  // 'gone' or 'failed'), else the site's button on its card (in-site/mod.js heldAgent: 'done', 'no-line' or 'no-button')
  held: (m, action, id) => { const own = inSiteOf(platOf(m.channel)).heldDecide;
    return askIn(m.view, own ? inSiteCall(own, action, id) : inSiteCall(heldAgent, action, id, inSiteOf(platOf(m.channel)).heldCard)); },
  send: (m, text) => askIn(m.view, inSiteCall(sendAgent, sendSpec(platOf(m.channel)), text)),
  // a site's own request (its modRequest) from the chat's page, with its login: { ok, status, message, data } (kickApi)
  request: (m, { url, method, body }) => askKick(m, url, method, body),
  reply: (m, id, text, who) => platform(m.channel).threadedReplies === 'pointer' ? pointerReply(m, id, text, who)
    : askIn(m.view, `(async () => (await ${inSiteCall(inSiteOf(platOf(m.channel)).reply, id)}) ? ${inSiteCall(sendAgent, sendSpec(platOf(m.channel)), text)} : 'no-reply')()`),
  // YouTube's Send button can ignore a script's press: sendAgent then says where it is ({ press: { x, y }, start }), the
  // app presses it for real there (in the chat's hidden tab too: it's laid out, only see-through), and asks whether it sent
  press: async (m, r, text) => {
    if (!pressIn(m.view, r.press.x, r.press.y)) return 'not-sent';
    return askIn(m.view, inSiteCall(sentAgent, sendSpec(platOf(m.channel)), text, Number(r.start) || 0));
  }
};
// Sends a message in a chat window as ALL's box does: its hidden tab drawn while it sends, given its time, then slow mode
// started. Shoutouts send this way too (chat/shoutout.js). -> sendAgent's answer, 'no-answer', or 'gone' (no chat there)
async function sendInChat(c, text){
  if (!c || !c.view) return 'gone';
  return inTurn(c.channel, async () => {
    drawTab(c, true);
    const r = await inTime((async () => { await drawn(c); return pressed(c, await sender.send(c, text), text); })());
    drawTab(c, false);
    if (r === 'sent') slowStart(c.channel);
    return r;
  });
}
// One send at a time in a chat: ALL's box and shoutouts (a run's too) take turns, so neither types over the other in the
// site's chat box. -> work's answer
const turns = new Map();   // channel -> the send going on there (its promise)
function inTurn(ch, work){
  const next = (turns.get(ch) || Promise.resolve()).catch(() => {}).then(work);
  turns.set(ch, next);
  next.finally(() => { if (turns.get(ch) === next) turns.delete(ch); }).catch(() => {});
  return next;
}
// Puts a text in ALL's box, on that site, for you to send (a shoutout with Send straight away off: chat/shoutout.js).
// -> whether it could (ALL shows in a window that can send on that site)
function fillAll(ch, text){
  const w = wins.find(o => o.kind === 'chat' && o.allView && allOn(o) && sendSites(o).includes(ch)), view = w && w.allView;
  if (!view || view.lock) return false;
  setSendSite(view, w, ch);
  view.input.value = text; syncSendB(view, w);
  view.input.focus(); view.input.setSelectionRange?.(text.length, text.length);
  return true;
}
// What sendAgent answered, after the real press it asked for (if it did)
const pressed = async (m, r, text) => r && typeof r === 'object' && r.press ? sender.press(m, r, text) : r;
// Where the site's Reply only shows under a real pointer (Twitch): the line found and scrolled to, the pointer moved over
// it in that (hidden) chat, its Reply pressed, then the text sent as the reply. No Reply on it (your own message): as an @.
async function pointerReply(m, id, text, who){
  const send = t => askIn(m.view, inSiteCall(sendAgent, sendSpec(platOf(m.channel)), t)), part = inSiteOf(platOf(m.channel));
  const at = await askIn(m.view, inSiteCall(part.replyAt, id));
  if (!at) return 'no-reply';
  const z = zoomOf(m.view);
  if (!await window.kmv.viewHover(viewId(m.view), at.x * z, at.y * z)) return 'no-reply';
  const r = await askIn(m.view, inSiteCall(part.replyPress, id));
  return r === 'ok' ? send(text) : r === 'cant' ? 'disabled' : who ? send(`@${who.replace(/^@/, '')} ${text}`) : 'no-reply';
}
// Whether a reply on that site threads (its own Reply), or is an @ of them
const threads = ch => { const t = platform(ch).threadedReplies; return t === true || (t === 'pointer' && DESKTOP && !!window.kmv?.viewHover); };

/* ---- replies, @ and names: the box locks to one site until it's sent or cancelled ---- */
function startReply(m){
  const view = viewFor(ownerOf(m.ch)); if (!view) return;
  if (!sendSites(view.w).includes(m.ch)) return flash(`Can't send on ${PLAT_NAME[m.site]} right now`);
  setLock(view, view.w, { kind: 'reply', ch: m.ch, msg: m });
  view.input.focus();
}
const LOCK_WHY = { reply: 'replying', at: 'mentioning', emote: 'using its emotes' };
function setLock(view, w, lock){
  view.lock = lock;
  if (!lock){   // (emotes picked: words again, in the box too)
    const had = view.emotePics; view.emoteSends = view.emotePics = null;
    if (had && view.input.value){ const at = view.input.selectionStart, v = view.input.value; view.input.value = v; if (document.activeElement === view.input) view.input.selectionStart = at; }
  }
  view.at.hidden = true;
  renderCmp(view, w);
}
// The bar over the box: what it's locked to, and ✕
function renderLock(view, w){
  const l = view.lock, bar = view.bar;
  bar.hidden = !l; if (!l) return bar.replaceChildren();
  const p = PLAT_NAME[platOf(l.ch)];
  const words = l.kind === 'reply'
    ? [element('span', 'all-rb-t', 'Replying to ', element('b', null, l.msg.sender), ' on ', element('b', { class: 'all-rb-site' }, p), threads(l.ch) ? '' : ', as an @mention'),
       element('span', 'all-rb-q', '· ' + l.msg.parts.map(x => x.text || x.name).join(''))]
    : l.kind === 'emote' ? [element('span', 'all-rb-t', 'Emotes from ', element('b', { class: 'all-rb-site' }, p), ` · sends on ${p} only`)]
    : [element('span', 'all-rb-t', 'Mentioning on ', element('b', { class: 'all-rb-site' }, p), ` · ${p} names only`)];
  bar.replaceChildren(element('i', { class: 'all-rb-i', html: l.kind === 'reply' ? icon.reply : l.kind === 'emote' ? SMILEY : icon.at }), ...words,
    element('button', { type: 'button', class: 'all-rb-x', title: 'Cancel (Esc)', 'aria-label': 'Cancel', html: icon.close, dataset: { cmd: 'all.unlock' }, onclick: () => { setLock(view, w, null); view.input.focus(); } }));
}
// / at the start of the box: the commands of the site it sends on (or is locked to) that you can use there (the site
// module's chatCommands: mods' where you moderate, a lead moderator's where your last message there had that badge, the
// streamer's in your own channel), the ones starting with what's typed
const CMD_SHOWN = 5;
// A chat's commands as its own page has them now (its site module's liveCommands: Twitch's, which differ a little by
// channel: /pin where you can pin), asked as its page loads (and once more a few seconds on, its list may not be there
// yet); without them its module's copy (chatCommands)
const liveCmds = new Map();   // channel -> its commands
function askCommands(w, view, again = true){
  askIn(view, inSiteCall(inSiteOf(platOf(w.channel)).commands)).then(r => { const l = platform(w.channel).liveCommands(r); if (l && l.length) liveCmds.set(w.channel, l); else if (again) setTimeout(() => { if (w.view === view) askCommands(w, view, false); }, 5000); }).catch(() => {});
}
function suggestCmd(view, w){
  const v = view.input, upto = v.value.slice(0, v.selectionStart ?? v.value.length), mm = /^\/([a-z]*)$/i.exec(upto);
  const ch = mm && ((view.lock && view.lock.ch) || sendSite(w)), cmds = ch ? liveCmds.get(ch) || platform(ch).chatCommands || [] : [];
  if (!mm || !cmds.length){ if (view.atMode === 'cmd'){ view.at.hidden = true; view.atMode = ''; } return false; }
  const me = meOn(platOf(ch)), host = !!me && platform(ch).handle(ch).toLowerCase() === me, mod = host || youMod(ch), q = mm[1].toLowerCase();
  const lead = host || (mod && (youOn(feedOf(view.s), platOf(ch), ch).myPics || []).some(p => p && p.set === 'lead_moderator'));
  const list = cmds.filter(c => (c.who === 'all' || (c.who === 'mod' && mod) || (c.who === 'lead' && lead) || (c.who === 'host' && host)) && c.name.startsWith(q));
  view.atList = list; view.atSel = 0; view.atQ = q; view.atMode = 'cmd'; view.cmdCh = ch;
  if (!list.length){ view.at.hidden = true; return true; }
  renderCmds(view);
  view.at.hidden = false; overBox(view);
  return true;
}
function renderCmds(view){
  const site = platOf(view.cmdCh), q = view.atQ, from = Math.max(0, Math.min(view.atSel - CMD_SHOWN + 1, view.atList.length - CMD_SHOWN));
  // headings where the site's own order keeps each group together (Twitch's: channel management, then everyone's); Kick's
  // is by name, with none
  const group = c => c.who === 'all' ? 'Everyone' : 'Channel management', rows = [];
  const heads = view.atList.filter((c, i, l) => i && group(l[i - 1]) !== group(c)).length <= 1;
  view.atList.slice(from, from + CMD_SHOWN).forEach((c, k) => {
    const i = from + k, prev = view.atList[i - 1];
    if (heads && (!k || !prev || group(prev) !== group(c))) rows.push(element('div', 'all-cmd-g', group(c)));
    rows.push(element('button', { type: 'button', role: 'option', class: 'all-ati all-cmd' + (i === view.atSel ? ' on' : ''), 'aria-selected': String(i === view.atSel), dataset: { cmd: 'all.cmdPick' },
      onmousedown: e => e.preventDefault(), onclick: () => pickCmd(view, view.w, c) },
      element('span', 'all-cmd-n', element('b', null, '/' + c.name.slice(0, q.length)), c.name.slice(q.length)), c.args && element('span', 'all-cmd-a', c.args), element('small', { class: 'all-cmd-d', title: c.does }, c.does)));
  });
  view.at.classList.add('all-at-cmds');
  view.at.replaceChildren(element('div', 'all-at-h', siteBadge(site), element('span', null, `${PLAT_NAME[site]} commands`)), ...rows,
    element('div', 'all-mh', element('kbd', null, '↑'), element('kbd', null, '↓'), ' pick · ', element('kbd', null, 'Tab'), ' fills it in', view.atList.length > CMD_SHOWN ? ` · ${view.atList.length} in all, keep typing` : ''));
}
function pickCmd(view, w, c){
  if (!c) return;
  const v = view.input, rest = v.value.slice(v.selectionStart ?? v.value.length).replace(/^\S*\s*/, '');
  v.value = '/' + c.name + ' ' + rest;
  v.selectionStart = v.selectionEnd = c.name.length + 2;
  view.at.hidden = true; view.atMode = '';
  v.focus();
}
// @ in the box: names seen in their chats, newest first (only the locked site's while locked)
function suggestAt(view, w){
  const v = view.input, upto = v.value.slice(0, v.selectionStart ?? v.value.length), mm = /(^|\s)@([\w.]*)$/.exec(upto);
  if (!mm){ view.at.hidden = true; return; }
  const q = mm[2].toLowerCase(), lockSite = view.lock && platOf(view.lock.ch), seen = new Set(), list = [];
  for (const m of [...feedOf(view.s).msgs].reverse()){
    if (m.kind !== 'message' || m.bot || !m.sender) continue;
    const key = m.site + ':' + m.login;
    if (seen.has(key) || (lockSite && m.site !== lockSite) || !m.sender.toLowerCase().replace(/^@/, '').startsWith(q)) continue;
    if (!sendSites(w).includes(m.ch)) continue;
    seen.add(key); list.push(m);
    if (list.length >= 6) break;
  }
  view.atList = list; view.atSel = 0; view.atQ = mm[2]; view.atMode = 'at';
  if (!list.length){ view.at.hidden = true; return; }
  renderAt(view);
  view.at.hidden = false; overBox(view);
}
// The box's lists (/ commands, @ names, :emotes) sit right on the box, over the emote row and the bars above it
function overBox(view){
  const z = parseFloat(view.el.style.zoom) || 1, box = view.input.closest('.all-box');
  if (!box || !box.offsetParent) return;
  view.at.style.bottom = Math.round((view.el.getBoundingClientRect().bottom - box.getBoundingClientRect().top) / z + 4) + 'px';
}
function renderAt(view){
  view.at.classList.remove('all-at-cmds');   // (the same popup as / commands')
  view.at.replaceChildren(element('div', 'all-at-h', view.lock ? `${PLAT_NAME[platOf(view.lock.ch)]} names` : 'Names in chat'),
    ...view.atList.map((m, i) => element('button', { type: 'button', role: 'option', class: 'all-ati' + (i === view.atSel ? ' on' : ''), 'aria-selected': String(i === view.atSel), dataset: { cmd: 'all.atPick' },
      onmousedown: e => e.preventDefault(), onclick: () => pickAt(view, view.w, m) },
      siteBadge(m.site, {}, siteNum(m.ch)), element('span', null, element('b', null, m.sender.slice(0, view.atQ.length + (m.sender.startsWith('@') ? 1 : 0))), m.sender.slice(view.atQ.length + (m.sender.startsWith('@') ? 1 : 0))),
      element('small', null, PLAT_NAME[m.site]))),
    element('div', 'all-mh', element('kbd', null, '↑'), element('kbd', null, '↓'), ' pick · ', element('kbd', null, 'Tab'), ' or ', element('kbd', null, 'Enter'), ' adds it and locks to its site'));
}
function pickAt(view, w, m){
  if (!m) return;
  const v = view.input, at = v.selectionStart ?? v.value.length, before = v.value.slice(0, at).replace(/@[\w.]*$/, ''), after = v.value.slice(at);
  const name = '@' + m.sender.replace(/^@/, '') + ' ';
  v.value = before + name + after.replace(/^\s+/, '');
  v.selectionStart = v.selectionEnd = (before + name).length;
  view.at.hidden = true;
  if (!view.lock) setLock(view, w, { kind: 'at', ch: m.ch });
  v.focus();
}
/* ---- mod actions: the hover's Delete, ⋯ and the right-click menu, and a click on a name with keys held ---- */
// the keys' names, as this computer shows them (⌘ and ⇧ on a Mac)
const kCtrl = () => keyName('Ctrl+').slice(0, -1);
const kShift = () => kCtrl() === 'Ctrl' ? 'Shift' : '⇧';
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
const modKnown = new Map();   // channel -> whether you moderate it, set by the tests (else the sites' answer, platforms.js modIs)
const youMod = ch => modKnown.has(ch) ? modKnown.get(ch) : modIs.get(ch) === true;
const notMod = ch => modKnown.has(ch) ? !modKnown.get(ch) : modIs.get(ch) === false;   // (the site said so: not while it's still asking)
// The sites of this window's streamer whose mod view you can open
const modViewChs = w => tabChannels(w).filter(ch => modUrl(ch) && youMod(ch));
// Why you can't do that to them here (nothing: you can): 'delete', or else a timeout or ban. A mod's message can be
// deleted where the site lets another mod do it (deleteMods); a mod is never timed out or banned from here
function whyNot(m, action = 'ban'){
  const site = PLAT_NAME[m.site];
  if (!modsHere(m.ch)) return `From ${site}'s own tab`;
  if (!youMod(m.ch)) return `You're not a mod on ${site}`;
  if (m.login && m.login === meOn(m.site)) return 'That\'s you';
  if (m.badges.includes('host')) return `${m.sender} is the streamer`;
  if (m.badges.includes('staff') || m.badges.includes('mod') && !(action === 'delete' && platform(m.ch).deleteMods)) return `${m.sender} is a mod on ${site}`;
  return '';
}
const TIMEOUTS = [60, 600, 3600, 86400];
const durText = secs => secs >= 86400 ? `${secs / 86400}d` : secs >= 3600 ? `${secs / 3600}h` : `${Math.round(secs / 60)}m`;
const lastTimeout = () => TIMEOUTS.includes(settings.num('allTimeout')) ? settings.num('allTimeout') : 600;
const chatFor = m => wins.find(o => o.kind === 'chat' && o.channel === m.ch);
// Whether ALL can moderate on a channel's site: its chat commands, or its own chat page's requests (inSite.modAction)
const modsHere = ch => !!(platform(ch).timeoutCmd || inSiteOf(platOf(ch)).modAction);
// A mod action on m's sender. quick: from the keys on a name, so a ban doesn't ask first
async function modAct(m, action, secs, { quick } = {}){
  const c = chatFor(m), site = PLAT_NAME[m.site], who = m.sender; if (!c) return;
  const why = action === 'pin' ? (youMod(m.ch) && modsHere(m.ch) ? '' : whyNot(m) || `You're not a mod on ${site}`) : whyNot(m, action);
  if (why) return flash(why);
  if (action === 'ban' && !quick && !await ask(`Ban ${who} on ${site}?`, `They can't chat on ${site} until they're unbanned.`, { ok: 'Ban', danger: true })) return;
  if (action === 'timeout') settings.set('allTimeout', secs);
  let r, said = '';
  try {
    const own = inSiteOf(platOf(m.ch)).modAction;
    if (own) r = await askIn(c.view, inSiteCall(own, action, { id: m.id, name: m.sender || m.login, userId: m.userId || '', secs: action === 'timeout' ? secs : 0 }));
    else if (action === 'delete' || action === 'pin') r = await sender.mod(c, action, m.id);
    else if (platform(m.ch).modRequest){ const a = await sender.request(c, platform(m.ch).modRequest(m.ch, m.sender || m.login, action === 'ban' ? 0 : secs)); r = a.ok ? 'done' : 'failed'; said = a.message; }
    else { const cmd = action === 'ban' ? platform(m.ch).banCmd(m.login) : platform(m.ch).timeoutCmd(m.login, secs); r = (await pressed(c, await sender.send(c, cmd), cmd)) === 'sent' ? 'done' : 'failed'; }
  } catch { r = 'failed'; }
  flash(r === 'done' ? { delete: `Deleted ${who}'s message on ${site}`, pin: `Pinned ${who}'s message on ${site}`, timeout: `Timed out ${who} on ${site} for ${durText(secs)}`, ban: `Banned ${who} on ${site}` }[action]
    : r === 'no-line' ? `That message has gone from ${site}'s chat` : r === 'no-button' ? `${site} doesn't offer that there: try from its own tab`
    : said ? `${site} didn't take it: ${said}` : `${site} didn't take it: try from its own tab`);
}
// A click on a name: their card; with Shift delete, Ctrl / ⌘ time out (the last length), both ban (as Kick's own chat does),
// none of them asking first
function nameClick(m, e){
  const ctrl = e.ctrlKey || e.metaKey;
  if (!ctrl && !e.shiftKey) return openSiteCard(m);
  e.preventDefault();
  if (ctrl && e.shiftKey) modAct(m, 'ban', 0, { quick: true }); else if (ctrl) modAct(m, 'timeout', lastTimeout()); else modAct(m, 'delete');
}
// A menu of ALL's, under (or beside) what opened it, inside ALL (its size: ALL follows the chat's text size)
// Under a button it stays under it: in too short an ALL it scrolls rather than covering what opened it (at a point, a
// right-click, it moves up to fit)
function placeAt(view, pop, at, top = null){
  const z = parseFloat(view.el.style.zoom) || 1, vr = view.el.getBoundingClientRect();
  const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.clientX, right: at.clientX, top: at.clientY, bottom: at.clientY };
  pop.style.maxHeight = ''; pop.style.overflowY = '';
  const w = pop.offsetWidth, h = pop.offsetHeight, below = (r.bottom - vr.top) / z + 4, room = vr.height / z - below - 6;
  pop.style.left = Math.max(6, Math.min(vr.width / z - w - 6, (r.right - vr.left) / z - w)) + 'px';
  if (top === null && at.getBoundingClientRect && h > room && room >= 80){ pop.style.top = below + 'px'; pop.style.maxHeight = room + 'px'; pop.style.overflowY = 'auto'; return; }
  pop.style.top = (top !== null ? top : Math.max(6, Math.min(vr.height / z - h - 6, below))) + 'px';
}
// The filter pill's menu: bots' messages hidden or shown; events (subs, gifts, raids, Super Chats) short, full or hidden
function openFilters(view){
  const seg = (label, sub, opts, cur, set, cmd) => element('div', 'all-fmr', element('div', 'all-fml', element('b', null, label), element('small', null, sub)),
    element('div', { class: 'all-durs all-seg', role: 'group', 'aria-label': label }, ...opts.map(([v, t]) => element('button', { type: 'button', class: v === cur ? 'on' : '', 'aria-pressed': String(v === cur), dataset: { cmd }, onclick: () => set(v) }, t))));
  view.fm.replaceChildren(element('div', 'all-mvh', 'Show in ALL'),
    seg('Bots', 'Their messages, or one line to open', [[false, 'Hidden'], [true, 'Shown']], botsShown, setBotsShown, 'all.bots'),
    seg('Events', 'Subs, gifts, raids and Super Chats', [['short', 'Short'], ['full', 'Full'], ['hidden', 'Hidden']], eventsMode, setEventsMode, 'all.events'),
    seg('Hype train', `${siteNames('and', 'chat.hypeTrains')}’s, over the chat`, [[true, 'Shown'], [false, 'Hidden']], hypeShown, setHypeShown, 'all.hype'));
  view.fm.hidden = false;
  placeAt(view, view.fm, view.filt);
}
// Developer tools: a site's chat's last 30 messages and what's around them, as HTML for an issue (in-site/chat-message.js)
async function copyChatHtml(cw){
  const r = await askIn(cw.view, 'window.__kmvMsg && window.__kmvMsg.chatHtml ? window.__kmvMsg.chatHtml(30) : null').catch(() => null);
  if (!r || typeof r.html !== 'string') return flash('Couldn’t find the chat’s messages');
  const text = `<!-- Stream Multiview · ${PLAT_NAME[platOf(cw.channel)]} · the last ${r.n} of ${r.total} messages · ${new Date().toISOString()} -->\n${r.html}`;
  navigator.clipboard?.writeText(text).then(() => flash(`Copied the chat’s HTML (${r.n} message${r.n === 1 ? '' : 's'}, ${Math.max(1, Math.round(text.length / 1024))} KB)`), () => flash('Couldn\'t copy it'));
}
// Developer tools: what ALL made of the message, and what the site sent (while they're on)
function copyData(m){
  const data = JSON.stringify(m, (k, v) => (v instanceof Node || typeof v === 'function' ? undefined : k === 'raw' && typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return v; } })() : v), 2);
  navigator.clipboard?.writeText(data).then(() => flash('Copied the message\'s data'), () => flash('Couldn\'t copy it'));
}
// ⋯ and the right-click: the line's menu (the mod part only where you're a mod). What's used most is in it; the rest of
// copying, translating and the developer tools in submenus (shared/flyout.js)
function openLineMenu(m, at){
  const view = viewFor(ownerOf(m.ch)); if (!view) return;
  const site = PLAT_NAME[m.site], why = whyNot(m), whyDel = whyNot(m, 'delete'), mod = youMod(m.ch) && modsHere(m.ch), lm = view.lm;
  const item = (label, ic, run, more = {}) => element('button', { type: 'button', role: 'menuitem', class: 'all-li' + (more.red ? ' red' : ''), disabled: !!more.off, title: more.off || '', dataset: { cmd: more.cmd },
    onclick: () => { lm.hidden = true; run(); } }, element('i', { html: ic }), element('span', null, label), more.kb ? element('small', null, more.kb) : '');
  const modBtn = (label, what, ic, run, more = {}) => element('button', { type: 'button', role: 'menuitem', class: 'all-modb' + (more.red ? ' red' : ''), disabled: !!more.off, 'aria-label': what,
    title: more.off || (more.kb ? `${what} · ${more.kb}` : what), dataset: { cmd: more.cmd }, onclick: () => { lm.hidden = true; run(); } }, element('i', { html: ic }), element('span', null, label));
  // a submenu's row (one item: just that item)
  const group = (label, ic, cmd, items) => {
    const list = items.filter(x => x instanceof Node); if (list.length < 2) return list[0] || null;
    return view.fly.row(element('button', { type: 'button', role: 'menuitem', class: 'all-li all-sub', dataset: { cmd, sub: cmd } },
      element('i', { html: ic }), element('span', null, label), element('b', { class: 'all-subx', 'aria-hidden': 'true' }, '›')), () => list);
  };
  const text = m.parts.map(x => x.text || x.name).join(''), plain = m.parts.map(x => x.text || '').join('').replace(/\s+/g, ' ').trim();
  // what was right-clicked: a link, an emote, words selected in ALL (as the sites' chats' menu has them: src/main/context-menu.js)
  const t = at && at.target && at.target.closest ? at.target : null, link = t && t.closest('a.al-link'), em = t && t.closest('img.al-e');
  const sel = String(window.getSelection ? window.getSelection() : '').trim(), selIn = sel && view.list.contains(window.getSelection().anchorNode);
  const copy = (x, said = 'Copied') => navigator.clipboard?.writeText(x).then(() => flash(said), () => flash('Couldn\'t copy it'));
  const tl = (navigator.language || 'en').split('-')[0], lang = (() => { try { return new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(tl); } catch { return tl; } })();
  const short = x => `“${x.length > 24 ? x.slice(0, 23) + '…' : x}”`;
  const cw = chatFor(m), trAuto = autoTrFor(m.ch), tr = window.kmv && window.kmv.translate;
  view.fly.close();
  lm.replaceChildren(...[em && emotePreview(em), element('div', 'all-lh', siteBadge(m.site, { title: site }, siteNum(m.ch)), element('b', null, m.sender)),   // (its site: the badge)
    link && item('Open link in your browser', icon.pop, () => openInBrowser(link.href), { cmd: 'all.menuLink' }),
    link && item('Copy link address', icon.link, () => copy(link.href, 'Copied the link'), { cmd: 'all.menuLinkCopy' }),
    selIn && item('Copy', icon.copy, () => copy(selectedText(window.getSelection()) || sel), { cmd: 'all.menuSelCopy' }),
    selIn && item(`Translate ${short(sel)} to ${lang}`, TRANSLATE, () => openInBrowser(`https://translate.google.com/?sl=auto&tl=${encodeURIComponent(tl)}&text=${encodeURIComponent(sel)}&op=translate`), { cmd: 'all.menuSelTranslate' }),
    selIn && item(`Search Google for ${short(sel)}`, icon.search, () => openInBrowser(`https://www.google.com/search?q=${encodeURIComponent(sel)}`), { cmd: 'all.menuSelSearch' }),
    (link || selIn) && element('hr'),
    sendSites(view.w).includes(m.ch) && item('Reply', icon.reply, () => startReply(m), { cmd: 'all.menuReply' }),
    ...shoutItems(m, view, item, group),
    item(`Open profile on ${site}`, icon.user, () => openSiteCard(m), { cmd: 'all.menuProfile' }),
    mod && element('hr'),
    // moderating: a row of buttons (what each does, its key on the name, or why it can't, on hover), and a row of
    // timeout lengths (the last one lit: the one ⌃/⌘-click on the name uses)
    mod && element('div', { class: 'all-modrow', role: 'group', 'aria-label': 'Moderate' },
      modBtn('Pin', 'Pin message', icon.pin, () => modAct(m, 'pin'), { cmd: 'all.menuPin' }),
      modBtn('Delete', 'Delete message', icon.bin, () => modAct(m, 'delete'), { kb: `${kShift()}-click name`, off: whyDel, cmd: 'all.menuDelete' }),
      modUrl(m.ch) && modBtn('Mod view', `Open ${site} mod view`, icon.mod, () => openModView(m.ch), { cmd: 'all.menuModView' }),
      modBtn('Ban', 'Ban', BAN, () => modAct(m, 'ban'), { kb: `${kCtrl()}+${kShift()}-click name`, off: why, red: true, cmd: 'all.menuBan' })),
    mod && element('div', { class: 'all-durs all-tdurs', role: 'group', 'aria-label': 'Time out for', title: why || `Time out · ${kCtrl()}-click name: the lit one` },
      element('i', { html: TIMER, 'aria-hidden': 'true' }),
      ...TIMEOUTS.map(sec => element('button', { type: 'button', class: sec === lastTimeout() ? 'on' : '', disabled: !!why, 'aria-label': `Time out for ${durText(sec)}`, dataset: { cmd: 'all.timeoutFor' },
        onclick: () => { lm.hidden = true; modAct(m, 'timeout', sec); } }, durText(sec)))),
    element('hr'),
    em && item('Copy image', icon.copy, () => copyEmote(JSON.stringify({ url: bigEmote(em.src), name: em.alt })), { cmd: 'all.menuEmoteCopy' }),   // (what you right-clicked: first)
    item('Copy message', icon.copy, () => copy(plain), { cmd: 'all.menuCopyPlain', off: plain ? '' : 'Only emotes' }),
    group('Copy', icon.copy, 'all.menuCopyMore', [
      item('Copy message with emotes', icon.copy, () => copy(text), { cmd: 'all.menuCopy' }),
      item('Copy with @name', icon.copy, () => copy(`@${m.sender.replace(/^@/, '')}: ${text.trim()}${m.deleted ? ' ' + removedNote(m.deleted) : ''}`), { cmd: 'all.menuCopyName' }),
      em && element('hr'),
      em && item('Copy emote text', icon.copy, () => copy(em.dataset.send || em.alt), { cmd: 'all.menuEmoteText' }),
      em && item('Copy image address', icon.link, () => copy(bigEmote(em.src)), { cmd: 'all.menuEmoteAddr' }),
      em && window.kmv && window.kmv.emoteOpen && item('Open image in new window', icon.pop, () => window.kmv.emoteOpen(bigEmote(em.src)), { cmd: 'all.menuEmoteOpen' }),
      em && item('Save image as…', icon.download, () => saveEmote(JSON.stringify({ url: bigEmote(em.src), name: em.alt })), { cmd: 'all.menuEmoteSave' })]),
    // translating: this message, or all of its site's chat (here and in its own chat), and its new messages too
    tr && group('Translate', TRANSLATE, 'all.menuTranslateMore', [
      !m.tr && item('Translate this message', TRANSLATE, () => translateSoon(m), { cmd: 'all.menuTranslate' }),
      cw && item(`Translate ${site}'s chat to ${lang}`, TRANSLATE, () => translateSite(m.ch, 'chat'), { cmd: 'all.menuTranslateChat' }),
      cw && item(trAuto ? 'Stop translating new messages' : 'Translate new messages too', TRANSLATE, () => translateSite(m.ch, 'auto', !trAuto), { cmd: 'all.menuTranslateAuto' }),
      cw && trShown(m.ch) && item('Stop translating', TRANSLATE, () => translateSite(m.ch, 'stop'), { cmd: 'all.menuTranslateStop' })]),
    devOn && group('Developer', icon.code, 'all.menuDev', [
      item('Copy message data', icon.code, () => copyData(m), { cmd: 'all.menuData' }),
      cw && m.id && item('Why didn\'t this alert?', icon.alert, () => showWhy(cw, `(${messageHtml})(${JSON.stringify(m.id)}, true)`, m), { cmd: 'all.menuWhy' }),
      cw && item(`Copy ${site}'s chat HTML`, icon.code, () => copyChatHtml(cw), { cmd: 'all.menuChatHtml' }),
      cw && m.id && item('Copy message HTML', icon.code, () => askIn(cw.view, `(${messageHtml})(${JSON.stringify(m.id)})`).then(h => (h ? copy(h, 'Copied the message\'s HTML') : flash(`Couldn't find it in ${site}'s chat (it may have scrolled out)`))).catch(() => flash('Couldn\'t copy it')), { cmd: 'all.menuHtml' })])
  ].filter(x => x instanceof Node));   // (only what applies: a hidden item is false)
  view.ecard.hidden = true; clearTimeout(view.ecard.hideT);   // (an emote's card: the menu instead)
  lm.hidden = false;
  placeAt(view, lm, at);
}
/* ---- the title bar's buttons in ALL, for a streamer's several sites: each one's menu asks which site (a site's tab
   does it to that site, with no menu). They share one menu, under the button that opened it. ---- */
function siteMenu(w, at, btn, head, items){
  const view = w.allView; if (!view) return;
  const mv = view.mv;
  if (!mv.hidden && mv.head === head){ mv.hidden = true; return; }
  mv.head = head; mv.btn = btn;
  mv.replaceChildren(element('div', 'all-mvh', head), ...items.filter(x => x instanceof Node));
  mv.hidden = false;
  placeAt(view, mv, at, 6);
}
// One site's row: its badge, what it does (or why it can't), and what it opens at the end
function siteRow(ch, text, run, { off = '', title = '', cmd, end = icon.pop, keep = false, on = null } = {}){
  const p = platOf(ch);
  return element('button', { type: 'button', role: on === null ? 'menuitem' : 'menuitemcheckbox', class: 'all-li all-mvi' + (on ? ' on' : ''), disabled: !!off, title: off ? title : title || '', 'aria-checked': on === null ? null : String(on), dataset: { cmd },
    onclick: e => { const mv = e.currentTarget.closest('.all-mv'); if (!keep) mv.hidden = true; run(); } },
    chBadge(ch), element('span', null, off || text), off ? '' : element('i', { class: 'all-mvx', html: end }));
}
const chatOf = ch => wins.find(o => o.kind === 'chat' && o.channel === ch);
// The mod button: each site's mod view (where you're a mod), or all of them at once
function openModViews(w, at, btn = at){
  const chs = modViewChs(w);
  siteMenu(w, at, btn, 'Mod views', [...tabChannels(w).map(ch => {
    const site = PLAT_NAME[platOf(ch)];
    return siteRow(ch, `${site} mod view`, () => openModView(ch), { cmd: 'all.modView', off: !modUrl(ch) ? `${site} · no mod view` : !youMod(ch) ? `${site} · you're not a mod` : '',
      title: !modUrl(ch) ? `${site} has no mod view for each channel` : !youMod(ch) ? `You don't moderate their ${site} channel` : 'Opens in a window of its own' });
  }),
  chs.length > 1 && element('hr'),
  chs.length > 1 && element('button', { type: 'button', role: 'menuitem', class: 'all-li', dataset: { cmd: 'all.modViewsAll' }, onclick: () => { w.allView.mv.hidden = true; chs.forEach(openModView); } },
    element('i', { html: icon.mod }), element('span', null, 'Open all'), element('small', null, `${chs.length} windows`))]);
}
// The pop-up buttons: a site's channel page ('page'), or just its chat ('chat')
function openPopUps(w, what, at, btn = at){
  const page = what === 'page';
  siteMenu(w, at, btn, page ? 'Channel page in a pop-up' : 'Chat in a pop-up', tabChannels(w).map(ch => {
    const site = PLAT_NAME[platOf(ch)];
    return siteRow(ch, page ? `${site} channel page` : `${site} chat`, () => popUp(chatOf(ch) || { channel: ch, kind: 'chat' }, what),
      { cmd: page ? 'all.popPage' : 'all.popChat', end: page ? icon.pop : icon.chatpop, title: page ? `Their ${site} page, in a window of its own` : `Just their ${site} chat, in a window of its own` });
  }));
}
// The star: each site saved or not (the menu stays open), and all of them at once
function openSaves(w, at, btn = at){
  const chs = tabChannels(w), off = chs.filter(ch => !isSaved(ch));
  siteMenu(w, at, btn, 'Saved channels', [...chs.map(ch => siteRow(ch, PLAT_NAME[platOf(ch)], () => { toggleSaved(ch); w.allView.mv.hidden = true; openSaves(w, at, btn); },
    { cmd: 'all.save', keep: true, on: isSaved(ch), end: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/></svg>',
      title: isSaved(ch) ? `Saved: click to remove their ${PLAT_NAME[platOf(ch)]} channel` : `Save their ${PLAT_NAME[platOf(ch)]} channel` })),
  off.length && chs.length > 1 && element('hr'),
  off.length && chs.length > 1 && element('button', { type: 'button', role: 'menuitem', class: 'all-li', dataset: { cmd: 'all.saveAll' }, onclick: () => { off.forEach(toggleSaved); w.allView.mv.hidden = true; } },
    element('i', { html: icon.star }), element('span', null, 'Save all'), element('small', null, `${off.length} not saved`))]);
}
// The ⋯ menu in ALL, grouped by site (windows/window-bar.js): what a title bar button does to one site
const SITE_BUTTONS = ['pop', 'popchat', 'mod', 'star', 'ext', 'state', 'inspect'];
function siteAction(a, ch){
  const cw = chatOf(ch), chat = cw || { channel: ch, kind: 'chat' }, site = PLAT_NAME[platOf(ch)], saved = isSaved(ch);
  const modOff = !modUrl(ch) ? `${site} has no mod view for each channel` : !youMod(ch) ? `You don't moderate their ${site} channel` : '';
  return {
    pop: { label: 'Page', icon: icon.pop, title: `Their ${site} channel page, in a pop-up`, run: () => popUp(chat, 'page') },
    popchat: { label: 'Chat', icon: icon.chatpop, title: `Just their ${site} chat, in a pop-up`, run: () => popUp(chat, 'chat') },
    mod: !modUrl(ch) && platform(ch).likes ? likeAction(ch)   // (a site with no mod view, YouTube: its like in that place)
      : { label: 'Mod', icon: icon.mod, title: modOff || `${site} mod view, in a window of its own`, off: !!modOff, run: () => openModView(ch) },
    star: { label: saved ? 'Saved' : 'Save', icon: icon.star, on: saved, keep: true, title: saved ? `Saved: remove their ${site} channel` : `Save their ${site} channel`, run: () => toggleSaved(ch) },
    ext: { label: 'Ext', icon: icon.ext, off: !cw, title: cw ? `Extensions in their ${site} chat` : `Their ${site} chat isn't open`, run: at => openExtMenu(cw, at) },
    state: { label: 'State', icon: icon.copy, off: !cw, dev: true, title: `Copy what the app knows about their ${site} chat, for a report`, run: () => copyWinState(cw) },
    inspect: { label: 'Inspect', icon: icon.code, off: !(cw && cw.view), dev: true, title: `Chrome's developer tools for their ${site} chat's page`, run: () => inspectWin(cw) }
  }[a] || null;
}
// Liking their stream on a site that has likes (YouTube): its stream window's like button does it
function likeAction(ch){
  const sw = wins.find(o => o.kind === 'stream' && o.channel === ch), site = PLAT_NAME[platOf(ch)], on = !!(sw && sw.like && sw.like.signedIn && sw.like.liked);
  return { key: 'like', label: 'Like', icon: icon.like, on, off: !sw,
    title: !sw ? `Their ${site} stream isn't open: like it from there` : likeHelp(sw) || (on ? `You like their ${site} stream: click to remove your like` : `Like their ${site} stream`), run: () => toggleLike(sw) };
}
// Developer tools' Inspect: which site's chat page
function openInspects(w, at, btn = at){
  siteMenu(w, at, btn, 'Inspect', tabChannels(w).map(ch => {
    const cw = chatOf(ch), site = PLAT_NAME[platOf(ch)];
    return siteRow(ch, `${site} chat's page`, () => inspectWin(cw), { cmd: 'all.inspect', end: icon.code, off: cw && cw.view ? '' : `${site} · not open`, title: cw && cw.view ? `Chrome's developer tools for it` : `Their ${site} chat isn't open` });
  }));
}
const SHIELD = '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.4 8.4-8 9-4.6-.6-8-4-8-9V6z"/></svg>';
const TIMER = '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg>';
const BAN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>';

// A name: their card on their own site (that site's tab, the site opens its card for them)
function openSiteCard(m){
  const c = wins.find(o => o.kind === 'chat' && o.channel === m.ch); if (!c) return;
  setAll(c, false);
  showTab(c);
  if (c.view && m.id) runIn(c.view, `(${profileAgent})(${JSON.stringify(m.id)})`);
}
/* ---- what you send: a line of yours straight away (sending…), replaced by the real one when the site's chat brings it
   back; if it fails, it stays, red, with why, Retry and Edit. One message at a time, so Enter can't send it twice. ---- */
let mineN = 0;
// (an emote typed as its code, ":Spin:" on Rumble, comes back as the emote "Spin": the same either way)
const sameText = (a, b) => {
  const norm = s => s.replace(/:([\w+-]+):/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase();
  return norm(a) === norm(b);
};
// Your line's words as ALL draws a message's: each emote you picked in the box as its picture, the rest text
function mineParts(text, pics, sends){
  const out = [];
  text.split(/(\s+)/).forEach(t => {
    if (pics && pics.has(t)) return out.push({ emote: pics.get(t), name: t, send: sends && sends.get(t) });
    const last = out[out.length - 1];
    if (last && !last.emote) last.text += t; else if (t) out.push({ text: t });
  });
  return out;
}
async function sendNow(view, w){
  let text = view.input.value.trim(); const ch = sendSite(w); if (!text || !ch) return;
  if (view.sending) return flash('Still sending the last one');
  // A site's commands that open a panel (Kick's /poll, /prediction, /clip: sites/kick/commands.js): its own chat opens it, so it shows
  const kcmd = platform(ch).pageCommands && new RegExp(`^\\s*/(${KICK_PAGE_CMDS.join('|')})(?:\\s|$)`, 'i').exec(text);
  if (kcmd){
    const k = frameOf(w).find(o => o.kind === 'chat' && o.channel === ch); if (!k) return;
    view.input.value = ''; syncSendB(view, w);
    setAll(k, false); showTab(k);
    kickCmdHeard(k, JSON.stringify({ cmd: kcmd[1].toLowerCase(), text: text.slice(kcmd[0].length).trim() }), k.view);
    return;
  }
  const held = heldBy(ch); if (held) return flash(held);
  const lock = view.lock, threaded = !!(lock && lock.kind === 'reply' && threads(ch));
  // a reply where the site has none from here: an @ of them, in front
  if (lock && lock.kind === 'reply' && !threaded && !new RegExp(`^@${lock.msg.login}\\b`, 'i').test(text)) text = `@${lock.msg.sender.replace(/^@/, '')} ${text}`;
  const send = withEmotes(view, text), sends = view.emoteSends && new Map(view.emoteSends), pics = view.emotePics && new Map(view.emotePics);
  view.input.value = ''; if (lock) setLock(view, w, null);   // (the emotes picked go with it)
  await post(view, w, { ch, text, send, emotes: sends, pics, lock, threaded });
}
// An emote from the row over the box: sent on its own at once, what's in the box left as it is
async function sendEmote(view, w, e){
  if (!e || !e.ch) return;
  if (view.sending) return flash('Still sending the last one');
  const held = heldBy(e.ch); if (held) return flash(held);
  useRecent(platOf(e.ch), [e.name]); renderRecent(view, w);
  await post(view, w, { ch: e.ch, text: e.name, send: e.send || e.name, emotes: new Map([[e.name, e.send]]), pics: e.url ? new Map([[e.name, e.url]]) : null, lock: null, threaded: false });
}
// Why nothing can be sent on the channel now (a message to show), or ''
function heldBy(ch){
  const rules = chatRules(ch);
  return rules.block || (rules.wait ? `Slow mode on ${PLAT_NAME[platOf(ch)]}: you can send in ${rules.wait}s` : '');
}
// Your line in ALL, then sent
async function post(view, w, { ch, text, send, emotes, pics, lock, threaded }){
  const site = platOf(ch), f = feedOf(view.s);
  const p = { kind: 'mine', site, ch, id: 'mine' + (++mineN), t: Date.now(), text, send, emotes, pics, parts: mineParts(text, pics, emotes), ...youOn(f, site, ch), lock, threaded, state: 'sending' };
  if (/^\/(?!me\b)[a-z]/i.test(text)) p.cmd = true;   // (a chat command: it never comes back as a line, so it shows none; /me does)
  f.msgs.push(p); addLine(view, p);
  await deliver(view, w, p);
}
async function deliver(view, w, p){
  const m = frameOf(w).find(o => o.kind === 'chat' && o.channel === p.ch), site = PLAT_NAME[p.site];
  view.sending = true; p.moderated = false; setMine(p, 'sending'); syncSendB(view, w);
  let r;
  if (!m) r = 'gone';
  else { const t = p.send || p.text; r = await inTurn(m.channel, async () => { drawTab(m, true); const x = await inTime((async () => { await drawn(m); return pressed(m, p.threaded ? await sender.reply(m, p.lock.msg.id, t, p.lock.msg.sender) : await sender.send(m, t), t); })()); drawTab(m, false); return x; }); }
  view.sending = false; syncSendB(view, w);
  if (p.state === 'seen') return;   // (its chat brought it back already)
  if (p.moderated) return;   // (the site's moderation took it while it was sending: its line says so)
  noteSend(p.ch, r, r === 'sent' ? '' : SEND_FAIL[r] ? SEND_FAIL[r](site) : '');   // (two failures in a row: ALL's health says so)
  if (r === 'sent' && p.cmd){ const f = feedOf(view.s), i = f.msgs.indexOf(p); if (i >= 0) f.msgs.splice(i, 1); p.state = 'dropped'; return flash(`Sent ${p.text.split(/\s/)[0]} on ${site}`); }
  if (r === 'sent' && p.state === 'held'){ slowStart(p.ch); return; }   // (AutoMod has it already: its line says so)
  if (r === 'sent'){ slowStart(p.ch); setMine(p, 'sent'); setTimeout(() => { if (p.state === 'sent') setMine(p, 'unseen'); }, 15000); return; }
  p.why = r === 'no-reply' ? `Couldn't start a reply on ${site}: the message may have scrolled out of its chat` : r === 'gone' ? `${site}'s chat isn't open`
    : (SEND_FAIL[r] || (x => `${x}'s chat didn't answer`))(site);
  p.late = r === 'no-answer';   // (it may still have gone: if its chat brings it back, the real line takes its place)
  setMine(p, 'failed');
  if (p.cmd) addLine(view, p);   // (a command shows a line only now: why, and Retry)
  flash(`Not sent: ${p.why}`);
  if (r === 'disabled' && m && m.view) askIn(m.view, modesJs(platOf(m.channel))).then(x => { if (x) setModes(p.ch, x); }).catch(() => {});   // (why: its modes again)
  if (r === 'no-box') sendFoundNoBox(p.site);   // (signed out by the site? it's asked: toolbar/login-lost.js)
}
// How you look in that chat: as in your last message there (name, colour, badges and their pictures: myPics, as p.pics
// is the emotes you picked), else as you looked there last time (saved), else your name, the streamer's badge in your
// own channel
function youOn(f, site, ch){
  const me = meOn(site), last = me && [...f.msgs].reverse().find(x => x.kind === 'message' && x.site === site && x.ch === ch && (x.login === me || x.sender.toLowerCase() === me));
  const saved = me && savedLooks()[ch], look = last ? lookOf(last) : saved && (saved.login === me || saved.sender.toLowerCase() === me) && saved;   // (saved: also you, not a name you used before)
  if (look) return { sender: look.sender, login: look.login, color: look.color, badges: look.badges, myPics: look.pics };
  const n = myNameOn(site), name = n && PLATFORMS[site].me.at ? '@' + n : n;
  return { sender: name || 'You', login: me, color: '', badges: me && platform(ch).handle(ch).toLowerCase() === me ? ['host'] : [] };
}
// Your look in each chat, kept for next time (allMyLook: channel -> look, the newest MY_LOOKS). Only what a line of
// yours draws; read back with a check on each part, as anything could be in storage
const MY_LOOKS = 50;
const lookStr = v => (typeof v === 'string' ? v.slice(0, 200) : '');
const cleanPic = p => {
  if (!p || typeof p !== 'object') return null;
  if (Array.isArray(p.turn)) return cleanPic(p.turn[0]);   // (badges that take turns: the first)
  const o = {};
  ['set', 'v', 'title', 'icon'].forEach(k => { if (typeof p[k] === 'string') o[k] = lookStr(p[k]); });
  if (typeof p.url === 'string' && /^https:\/\//.test(p.url)) o.url = lookStr(p.url);
  if (Number.isFinite(p.months) && p.months > 0) o.months = p.months;
  return o.set || o.url ? o : null;
};
const lookOf = m => ({ sender: lookStr(m.sender), login: lookStr(m.login), color: lookStr(m.color), badges: (Array.isArray(m.badges) ? m.badges : []).filter(b => typeof b === 'string').slice(0, 10),
  ...(Array.isArray(m.pics) ? { pics: m.pics.map(cleanPic).filter(Boolean) } : {}) });
let myLooks = null;   // (read once: what's saved)
function savedLooks(){
  if (!myLooks){
    const o = settings.json('allMyLook', {});
    myLooks = {};
    if (o && typeof o === 'object' && !Array.isArray(o)) Object.entries(o).forEach(([ch, l]) => { if (l && typeof l === 'object' && typeof l.sender === 'string' && l.sender) myLooks[ch] = lookOf(l); });
  }
  return myLooks;
}
// A message of yours came in: your look in its chat saved, only when it changed
function noteMyLook(m){
  const look = lookOf(m), all = savedLooks();
  if (!look.sender || JSON.stringify(all[m.ch]) === JSON.stringify(look)) return;
  delete all[m.ch]; all[m.ch] = look;   // (the newest last)
  const chs = Object.keys(all); chs.slice(0, Math.max(0, chs.length - MY_LOOKS)).forEach(ch => delete all[ch]);
  settings.set('allMyLook', all);
}
// AutoMod held a message of yours (Twitch tells only you, by its id): your line waiting in ALL says so, then it's sent (its
// chat brings it back) or not. (Its id is Twitch's own: the first hold goes to your newest line still waiting there.)
function heldMine(f, m){
  const p = f.msgs.find(x => x.kind === 'mine' && x.automod === m.msgId)
    || (m.status === 'PENDING' && [...f.msgs].reverse().find(x => x.kind === 'mine' && (PLATFORMS[x.site].held || {}).yours && !x.automod && /^(sending|sent|unseen)$/.test(x.state)));
  if (!p || !/^(sending|sent|unseen|held)$/.test(p.state)) return;
  p.automod = m.msgId;
  if (m.status === 'PENDING') return setMine(p, 'held');
  if (m.status === 'ALLOWED'){ setMine(p, 'sent'); setTimeout(() => { if (p.state === 'sent') setMine(p, 'unseen'); }, 15000); return; }
  p.why = m.status === 'DENIED' ? 'AutoMod held it, and a moderator didn\'t allow it' : 'AutoMod held it, and no moderator allowed it in time';
  p.late = false;
  setMine(p, 'failed');
}
// Kick's moderation took a message of yours (Kick tells only you, on every Kick chat you have open, so it can come more
// than once): its line, if its chat showed it, says it was deleted; else your newest line still on its way there says
// it wasn't sent. (Its client_ref is the one Kick's own chat box made up for it: ALL can't match it.)
function moderatedMine(f, m){
  const line = m.msgId && f.byId.get(m.site + ':' + m.msgId);
  if (line && line.kind === 'message'){ if (!line.deleted){ line.deleted = { by: '', secs: 0, who: `${PLAT_NAME[m.site]}’s moderation` }; redrawLine(line); } return; }
  const p = [...f.msgs].reverse().find(x => x.kind === 'mine' && x.site === m.site && !x.cmd && /^(sending|sent|unseen)$/.test(x.state));
  if (!p) return;
  p.moderated = true; p.late = false;
  p.why = `${PLAT_NAME[m.site]}’s moderation removed it`;
  setMine(p, 'failed');
}
// Twitch's marks on a message, to moderators (chat highlights): tags on its line. Marks that come before their message
// wait for it (the newest 50).
const MARKS = { raider: ['Raider', x => x.secs >= 60 ? `Came in with a raid ${Math.round(x.secs / 60)} min ago` : 'Came in with a raid'],
  first_time_chatter: ['First chat', () => 'Their first message in this chat'], returning_chatter: ['Returning', () => 'Back in this chat after a while'] };
function markLine(f, m){
  const k = 'twitch:' + m.msgId, line = f.byId.get(k);
  if (line){ line.marks = m.marks; redrawLine(line); return; }
  const w = f.marks || (f.marks = new Map());
  w.set(k, m.marks);
  if (w.size > 50) w.delete(w.keys().next().value);
}
/* ---- held for review (#221): a message Twitch's AutoMod or YouTube holds, to moderators: an amber card with Allow and
   Deny (the site's own buttons, in its tab: in-site/mod.js heldAgent), until it's let through (it becomes the message's
   line, allowed by whom), denied (faded, by whom) or, on Twitch, left until AutoMod lets it go (it says nothing:
   heldWait). The top bar's chip says how many are waiting and goes to the oldest. ---- */
const heldWait = { ms: 5 * 60000 };   // Twitch's AutoMod denies a hold no moderator handled within 5 minutes (ms: the tests' shorter wait)
// Who handled it, as its line says it: you (here, or the site names you), or the moderator the site names
const resolvedBy = x => x.byYou ? ' by you' : x.by ? ` by ${x.by}` : '';
const isMe = (site, by) => !!by && by.toLowerCase() === meOn(site);
function heldNews(f, view, m, ch){
  const k = m.site + ':' + m.id, was = f.byId.get(k);
  if (was && was.kind !== 'held'){   // (let through already: who did it, now that the site says)
    if (m.status === 'ALLOWED' && was.allowed && !was.allowed.by && !was.allowed.byYou && m.by){ if (isMe(m.site, m.by)) was.allowed.byYou = true; else was.allowed.by = m.by; redrawLine(was); }
    return;
  }
  if (was){
    if (m.status === 'ALLOWED') heldAllowed(was, m.by);
    else if (m.status === 'HANDLED' && was.status === 'PENDING') heldGone(was, 'handled', m.by);   // (gone from the site's list: how, it doesn't say)
    else if (m.status !== 'PENDING' && was.status === 'PENDING') heldEnd(was, m.status, m.by);
    return;
  }
  if (m.status !== 'PENDING') return;   // (handled before ALL heard it held: let through, its message comes)
  const h = { ...m, ch, msg: { ...m.msg, ch }, t: m.msg.t || m.t };
  waitingFlags(f, h);
  f.msgs.push(h); f.byId.set(k, h);
  if (f.msgs.length > MAX){ const old = f.msgs.shift(); if (old.id) f.byId.delete(old.site + ':' + old.id); }
  if (view){ addLine(view, h); renderHeld(view); }
  if ((PLATFORMS[h.site].held || {}).expires) setTimeout(() => { if (h.kind === 'held' && h.status === 'PENDING') heldEnd(h, 'EXPIRED', ''); }, heldWait.ms);
}
// Let through: its line becomes the message (msg: the message as its chat brought it), marked allowed. On a site whose
// let-through message comes again as a new one (its held.reposts), its card goes instead: that message is its line
function heldAllowed(h, by, msg){
  if ((PLATFORMS[h.site].held || {}).reposts && !msg) return heldGone(h, 'allowed', h.byYou || isMe(h.site, by) ? 'you' : by || '');
  const f = feedOf(ownerOf(h.ch)), k = h.site + ':' + h.id;
  const you = h.byYou || isMe(h.site, by), m = { ...h.msg, ...(msg || {}), ch: h.ch, allowed: { by: you ? '' : by || '', byYou: you } };
  if (h.flags) m.flags = h.flags;
  mentionOf(m, h.ch);
  if (isBot(m)) m.bot = true;
  h.kind = 'gone';
  const i = f.msgs.indexOf(h); if (i >= 0) f.msgs[i] = m;
  f.byId.set(k, m);
  heldDrawn(h, m);
}
// Denied (or, on YouTube, hidden), or expired: its line says so, faded
function heldEnd(h, status, by){
  h.status = status === 'EXPIRED' ? 'EXPIRED' : 'DENIED';
  if (isMe(h.site, by)) h.byYou = true; else if (by && !h.byYou) h.by = by;
  heldDrawn(h, h);
}
// Handled, its card gone (let through on a site that posts it again, or gone from the site's list without saying how):
// Settings › Flagged's note says so
function heldGone(h, how, by){
  const f = feedOf(ownerOf(h.ch)), k = h.site + ':' + h.id;
  h.kind = 'gone';
  const i = f.msgs.indexOf(h); if (i >= 0) f.msgs.splice(i, 1);
  f.byId.delete(k);
  heldHandled(k, how, by || '');
  document.querySelectorAll(`.all-list [data-key="${CSS.escape(k)}"]`).forEach(el => el.remove());
  const view = viewFor(ownerOf(h.ch)); if (view) renderHeld(view);
}
function heldDrawn(h, m){
  heldHandled(h.site + ':' + h.id, h.kind !== 'held' ? 'allowed' : h.status === 'EXPIRED' ? 'expired' : 'denied', h.byYou ? 'you' : h.by || '');   // (Settings › Flagged's note)
  document.querySelectorAll(`.all-list [data-key="${CSS.escape(h.site + ':' + h.id)}"]`).forEach(el => { const n = lineEl(m); if (n) el.replaceWith(n); else el.remove(); });
  const view = viewFor(ownerOf(h.ch)); if (view) renderHeld(view);
}
function heldEl(h){
  const site = PLAT_NAME[h.site], m = h.msg, st = nameStyle(m), key = h.site + ':' + h.id;
  const name = element('b', { class: 'al-n' + pillCls(st), style: st, role: 'button', tabindex: '-1', dataset: { cmd: 'all.profile' }, title: `${m.sender}'s card on ${site}`, onclick: () => openSiteCard(m) }, m.sender);
  if (h.status !== 'PENDING') return element('div', { class: 'al-m al-held-x', dataset: { key } },
    element('div', 'al-line', element('span', 'al-who', siteBadge(h.site, { title: site }, siteNum(h.ch))), name, ': ', element('span', 'al-txt', ...partsEl(m.parts, h.ch)),
      element('span', { class: 'al-held-end', title: heldByOf(h.site) ? `${heldWho(h.site)} held it, and it wasn't posted` : `${heldWho(h.site)} held it for review, and it wasn't shown` },
        h.status === 'EXPIRED' ? '✕ expired · not posted' : `✕ ${PLATFORMS[h.site].held.denied}${resolvedBy(h)}`)));
  const act = allow => element('button', { type: 'button', class: 'al-held-b ' + (allow ? 'ok' : 'no'), disabled: !!h.busy, dataset: { cmd: allow ? 'all.heldAllow' : 'all.heldDeny' },
    title: `${PLATFORMS[h.site].held[allow ? 'allow' : 'deny']} it` + (inSiteOf(h.site).heldDecide ? ` on ${site}` : `, with ${site}'s own button`), onclick: () => heldAct(h, allow) }, allow ? '✓ Allow' : '✕ Deny');
  return element('div', { class: 'al-held', dataset: { key }, role: 'group', 'aria-label': `${heldByOf(h.site) ? heldByOf(h.site) + ' held' : 'Held for review'}: ${m.sender}`, oncontextmenu: e => e.preventDefault() },
    element('div', 'al-held-h', element('i', { class: 'al-held-ic', html: SHIELD }), siteBadge(h.site, { title: site }, siteNum(h.ch)),
      element('b', { title: h.note || '' }, heldByOf(h.site) ? heldByOf(h.site) + ' held this' : 'Held for review'), h.why && element('span', 'al-held-why', h.why)),
    element('div', 'al-line', ...badgeEls({ ...m, ch: h.ch }), name, ': ', element('span', 'al-txt', ...partsEl(m.parts, h.ch)), ...flagTags(h)),
    element('div', 'al-held-acts', act(true), act(false), element('span', 'al-held-who', 'Only you and other mods see this')));
}
// Allow or Deny: the site's own button on it, in its chat's tab; its line changes straight away (the site's news of it
// then only says who)
async function heldAct(h, allow){
  const c = chatFor(h), site = PLAT_NAME[h.site]; if (!c){ flash(`${site}'s chat isn't open`); return 'no-chat'; }
  h.busy = true; redrawLine(h);
  let r; try { r = await sender.held(c, allow ? 'allow' : 'deny', h.id); } catch { r = 'failed'; }
  h.busy = false;
  if (h.kind !== 'held' || h.status !== 'PENDING') return r;   // (handled meanwhile)
  if (r === 'gone'){ heldGone(h, 'handled', ''); flash(heldFailed(site, r)); return r; }   // (another moderator got there first)
  if (r !== 'done'){ redrawLine(h); flash(heldFailed(site, r)); return r; }
  h.byYou = true;
  if (allow) heldAllowed(h, ''); else heldEnd(h, 'DENIED', '');
  return r;
}
const heldFailed = (site, r) => r === 'no-line' ? `That message has gone from ${site}'s chat` : r === 'gone' ? `Another moderator has handled that message on ${site}` : r === 'no-button' ? `${site} doesn't offer that there: try from its own tab` : `${site} didn't take it: try from its own tab`;
// Allow or Deny a held message from outside ALL (Settings › Flagged's note under the bell): ALL's card when it has one,
// else the site's own button in that chat -> 'done', or why not (said)
async function pressHeld(ch, id, allow){
  const s = ownerOf(ch), h = s && feedOf(s).byId.get(platOf(ch) + ':' + id);
  if (h && h.kind === 'held' && h.status === 'PENDING') return heldAct(h, allow);
  const c = wins.find(o => o.kind === 'chat' && o.channel === ch), site = PLAT_NAME[platOf(ch)];
  if (!c){ flash(`${site}'s chat isn't open`); return 'no-chat'; }
  let r; try { r = await sender.held(c, allow ? 'allow' : 'deny', id); } catch { r = 'failed'; }
  if (r !== 'done') flash(heldFailed(site, r));
  return r;
}
// Show me (a Flagged note): its chat, and ALL scrolled to it when ALL has it
function seeFlagged(ch, site, id){
  revealChat(ch);
  const view = viewFor(ownerOf(ch)), el = view && view.list.querySelector(`[data-key="${CSS.escape(site + ':' + id)}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.remove('al-held-go'); void el.offsetWidth; el.classList.add('al-held-go');
}
// The chip: how many wait for a moderator (in the sites shown); it goes to the oldest
const heldWaiting = view => feedOf(view.s).msgs.filter(x => x.kind === 'held' && x.status === 'PENDING' && !siteOff(view.s, x.ch));
function renderHeld(view){
  const n = heldWaiting(view).length, c = view.heldChip;
  c.hidden = !n;
  if (n) c.replaceChildren(element('i', { html: SHIELD }), `${n} held`);
}
function jumpHeld(view){
  const h = heldWaiting(view)[0], el = h && view.list.querySelector(`[data-key="${CSS.escape(h.site + ':' + h.id)}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.remove('al-held-go'); void el.offsetWidth; el.classList.add('al-held-go');
}
// Twitch's suspicious-user flags on a message (to moderators): tags on its line, or its held card. Flags that come
// before their message wait for it (the newest 50).
// (what each says: [its tag, its title for the site's name])
const FLAGS = { 'evader-possible': ['Possible ban evader', s => `${s} thinks they may be evading a ban`], 'evader-likely': ['Likely ban evader', s => `${s} thinks they're likely evading a ban`],
  monitored: ['Monitored', () => 'Moderators are keeping an eye on them'], restricted: ['Restricted', () => 'Only moderators see their messages'] };
const flagTags = m => (m.flags || []).filter(x => FLAGS[x]).map(x => element('span', { class: 'al-tag al-tag-flag al-flag-' + x.replace(/-.*/, ''), title: FLAGS[x][1](PLAT_NAME[m.site] || siteWith('suspicious')) }, FLAGS[x][0]));
function flagLine(f, m){
  const k = 'twitch:' + m.msgId, line = f.byId.get(k);
  if (line){ line.flags = m.flags; redrawLine(line); return; }
  const w = f.flagWait || (f.flagWait = new Map());
  w.set(k, m.flags);
  if (w.size > 50) w.delete(w.keys().next().value);
}
function waitingFlags(f, m){
  const k = m.site + ':' + m.id, fl = f.flagWait && f.flagWait.get(k);
  if (fl){ m.flags = fl; f.flagWait.delete(k); }
}
// A line of yours changes state: drawn again where it is
function setMine(p, state){
  p.state = state;
  document.querySelectorAll(`.all-list [data-key="${CSS.escape(p.site + ':' + p.id)}"]`).forEach(el => el.replaceWith(lineEl(p)));
}
// Your message came back from its chat: the real line takes the place of yours
function mineSeen(f, m){
  const me = meOn(m.site);
  if (me && m.login !== me && m.sender.toLowerCase() !== me) return;
  if (me) noteMyLook(m);
  const p = f.msgs.find(x => x.kind === 'mine' && x.ch === m.ch && (x.state !== 'failed' || x.late) && x.state !== 'seen' && sameText(x.text, m.parts.map(y => y.text || y.name).join('')));
  if (!p) return;
  p.state = 'seen';
  f.msgs.splice(f.msgs.indexOf(p), 1);
  document.querySelectorAll(`.all-list [data-key="${CSS.escape(p.site + ':' + p.id)}"]`).forEach(el => el.remove());
}
function mineEl(p){
  const site = PLAT_NAME[p.site], view = viewFor(ownerOf(p.ch));
  const drop = () => { const f = feedOf(ownerOf(p.ch)); const i = f.msgs.indexOf(p); if (i >= 0) f.msgs.splice(i, 1); setMine(p, 'dropped'); document.querySelectorAll(`.all-list [data-key="${CSS.escape(p.site + ':' + p.id)}"]`).forEach(el => el.remove()); };
  const state = {
    sending: element('span', 'al-tag al-tag-mine', element('i', 'al-spin'), 'Sending'),
    sent: element('span', 'al-tag al-tag-mine', 'Sent'),
    held: element('span', { class: 'al-tag al-tag-held', title: `${site}'s AutoMod is holding it until a moderator allows it` }, 'Held by AutoMod · waiting for a moderator'),
    unseen: element('span', { class: 'al-tag al-tag-mine', title: `${site} took it, but it hasn't shown in its chat yet` }, `Sent · not seen in ${site}'s chat yet`),
    failed: element('div', 'al-mine-fail', element('span', 'al-tag al-tag-fail', 'Not sent'), element('span', 'al-why', p.why || ''),
      element('button', { type: 'button', class: 'linkish', dataset: { cmd: 'all.retry' }, onclick: () => { if (view && !view.sending) deliver(view, view.w, p); else flash('Still sending the last one'); } }, 'Retry'),
      element('button', { type: 'button', class: 'linkish', dataset: { cmd: 'all.edit' }, onclick: () => { if (!view) return; drop(); if (p.emotes){ view.emoteSends = new Map(p.emotes); view.emotePics = new Map(p.pics || []); } view.input.value = p.lock && p.lock.kind === 'reply' && !p.threaded ? p.text.replace(/^@\S+\s/, '') : p.text; if (p.lock) setLock(view, view.w, p.lock); view.input.focus(); view.input.selectionStart = view.input.value.length; } }, 'Edit'),
      element('button', { type: 'button', class: 'linkish', dataset: { cmd: 'all.dismiss' }, title: 'Remove this line', onclick: drop }, '✕'))
  }[p.state];
  return element('div', { class: 'al-m al-mine al-mine-' + p.state, dataset: { key: p.site + ':' + p.id } },
    p.threaded && element('span', 'al-q', '↩ replying to ', element('b', null, p.lock.msg.sender)),
    element('div', 'al-line', element('span', 'al-who', siteBadge(p.site, { title: site }, siteNum(p.ch)),
      ...badgeEls({ site: p.site, ch: p.ch, badges: p.badges, pics: p.myPics })), (st => element('b', { class: 'al-n' + pillCls(st), style: st }, p.sender))(nameStyle(p)), ': ', element('span', 'al-txt', ...partsEl(p.parts, p.ch)), p.state === 'failed' ? '' : state || ''),
    p.state === 'failed' && state);
}
function readFilters(){
  botsShown = settings.text('allBots') === 'shown';
  hypeShown = settings.text('allHype') !== 'hidden';
  const h = settings.json('allHidden', {}); hiddenSites = h && typeof h === 'object' && !Array.isArray(h) ? h : {};
  eventsMode = ['short', 'full', 'hidden'].includes(settings.text('allEvents')) ? settings.text('allEvents') : 'short';
}
function setBotsShown(on){ botsShown = !!on; settings.set('allBots', botsShown ? 'shown' : 'hidden'); redrawAll(); }
function setHypeShown(on){ hypeShown = !!on; settings.set('allHype', hypeShown ? 'shown' : 'hidden'); redrawAll(); }
// A site's switch in ALL's top bar (K, T, Y): its messages, events and hype train hidden in that streamer's ALL, or back.
// The list has sites ('kick'), and 'c:<channel>' for one of a streamer's two (or more) channels on a site.
const siteOff = (s, ch) => { const h = s && Array.isArray(hiddenSites[s.id]) ? hiddenSites[s.id] : []; return h.includes(platOf(ch)) || h.includes('c:' + ch); };
function toggleSite(s, ch){
  const now = new Set(Array.isArray(hiddenSites[s.id]) ? hiddenSites[s.id] : []), p = platOf(ch);
  if (siteOff(s, ch)){
    // (its whole site was hidden: only this one comes back)
    if (siteNo(ch) && now.has(p)) accountsOf(ch).filter(c => c !== ch && platOf(c) === p).forEach(c => now.add('c:' + c));
    now.delete(p); now.delete('c:' + ch);
  } else now.add(siteNo(ch) ? 'c:' + ch : p);
  hiddenSites = { ...hiddenSites, [s.id]: [...now] };
  if (!now.size) delete hiddenSites[s.id];
  settings.set('allHidden', hiddenSites);
  redrawAll();
}
function setEventsMode(mode){ eventsMode = mode; settings.set('allEvents', mode); redrawAll(); }
const redrawAll = () => wins.forEach(w => { if (w.allView){ const v = w.allView; v.list.replaceChildren(...feedOf(v.s).msgs.map(lineEl).filter(Boolean)); renderTop(v, w); v.list.scrollTop = v.list.scrollHeight; } });
// "See it on …" (ALL's health warning): that site's own chat, where it has its full look and controls
function seeIt(ch){
  const c = wins.find(o => o.kind === 'chat' && o.channel === ch); if (!c) return;
  setAll(c, false);
  showTab(c);
}

/* ---- A poll (Kick's, Twitch's, YouTube's): a card over ALL's list while it's open (its question, each choice's share of
   the votes, as they come), gone when the site closes it. Voting is in the site's own chat (Vote on … shows it). */
const polls = new Map();   // streamer id -> Map(channel -> its open poll: { id, question, meta, choices: [{ text, ratio }] })
function pollNews(s, ch, m){
  if (!s) return;
  const all = polls.get(s.id) || new Map(), was = all.get(ch), fresh = m.state !== 'close' && !(was && was.id === m.id && (!was.until || Date.now() < was.until));
  if (m.state === 'close'){ if (was && was.id === m.id) all.delete(ch); }
  else all.set(ch, { ...m, ch, question: m.question || (was && was.id === m.id ? was.question : ''), meta: m.meta || (was && was.id === m.id ? was.meta : '') });
  if (all.size) polls.set(s.id, all); else polls.delete(s.id);
  const view = viewFor(s); if (!view) return;
  if (fresh){ view.pollsShown = true; view.pollAt = ch; pingPill(view, platOf(ch), view.pollChip); }   // (a new poll: shown, its card on it, and its pill pings)
  renderPoll(view); fitRoom(view);
  if (!pollTimer && [...polls.values()].some(a => [...a.values()].some(p => p.ends))) pollTimer = setInterval(pollTick, 1000);
}
const pollLeft = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
// Kick's and Twitch's polls run for a time, then show their results for a while: their time left by the second, gone when Kick stops showing them
let pollTimer = 0;
function pollTick(){
  const now = Date.now(); let timed = false;
  polls.forEach((all, sid) => {
    all.forEach((p, ch) => { if (p.until && now > p.until) all.delete(ch); else if (p.ends) timed = true; });
    if (!all.size) polls.delete(sid);
  });
  wins.forEach(w => { if (w.allView){ renderPoll(w.allView); fitRoom(w.allView); } });
  if (!timed){ clearInterval(pollTimer); pollTimer = 0; }
}
function renderPoll(view){
  const list = [...(polls.get(view.s.id) || new Map()).values()], now = Date.now();
  // the pill: how many, folding them away and back (as the pins' pill does)
  view.pollChip.hidden = !list.length;
  view.pollChip.replaceChildren(element('i', { html: POLL }), String(list.length));
  view.pollChip.setAttribute('aria-pressed', String(!!view.pollsShown && !!list.length));
  view.pollChip.title = view.pollsShown ? `Hide the poll${list.length > 1 ? 's' : ''}` : `Show the poll${list.length > 1 ? 's' : ''}`;
  view.poll.hidden = !list.length || !view.pollsShown;
  // one at a time (the sites often run the same poll): the one picked or started last, the others a press away in its corner
  const cur = list.find(p => p.ch === view.pollAt) || list[list.length - 1];
  view.poll.replaceChildren(...[cur].filter(Boolean).map(p => {
    const top = Math.max(...p.choices.map(c => c.ratio)), voted = top > 0, pct = c => Math.round(c.ratio * 100);
    return element('div', { class: 'all-poll-card all-poll-' + platOf(p.ch), dataset: { ch: p.ch } },
      element('div', 'all-poll-h', list.length > 1
        ? element('span', 'all-pin-sw', ...list.map(x => chBadge(x.ch, { tag: 'button', type: 'button', class: x === p && 'on', title: `${siteName(x.ch)}'s poll`, 'aria-pressed': String(x === p), dataset: { cmd: 'all.pollSite' },
            onclick: () => { view.pollAt = x.ch; renderPoll(view); fitRoom(view); } })))
        : chBadge(p.ch),
        element('i', { class: 'all-poll-i', html: POLL }), element('b', { class: 'all-poll-q', title: p.question || '' }, p.question || 'Poll')),
      element('div', 'all-poll-cs', ...p.choices.map(c => element('div', { class: 'all-poll-c' + (voted && c.ratio === top ? ' top' : '') },
        element('span', { class: 'all-poll-bar', style: { width: pct(c) + '%' } }), element('span', { class: 'all-poll-t', title: c.text }, c.text), voted && element('b', 'all-poll-p', pct(c) + '%')))),
      // its footer: who and how many votes (and Kick's or Twitch's time left), and where to vote
      element('div', 'all-poll-f', element('small', 'all-poll-m', [p.meta, p.ends ? (now < p.ends ? `${pollLeft(p.ends - now)} left` : 'Final results') : ''].filter(Boolean).join(' · ')),
        element('button', { type: 'button', class: 'linkish all-poll-go', dataset: { cmd: 'all.pollVote' }, title: `Vote in ${siteName(p.ch)}\u2019s own chat`, onclick: () => seeIt(p.ch) }, `Vote on ${PLAT_NAME[platOf(p.ch)]}`)));
  }));
}

// ALL shows over the chat of each window that has it on. Each chat hands over its messages while its window has an ALL
// tab, also while one of the sites' tabs shows: back on ALL, nothing said meanwhile is missing
function syncAll(){
  // ALL reads (and sends on) their Kick and Twitch chats also while offline: each gets its hidden tab. YouTube's has a
  // chat only while live: its tab while the live check says so (also one live already when the app starts)
  wins.filter(w => w.kind === 'chat' && !w.hiddenTab && allOn(w)).forEach(w => {
    tabChannels(w).forEach(ch => { if ((platform(ch).offlineChat || infoFor(ch)?.live) && !infoFor(ch)?.missing && !frameOf(w).some(o => o.channel === ch) && !wins.some(o => o.kind === 'chat' && o.channel === ch)) addTab(w, ch, false); });
  });
  wins.forEach(w => {
    if (w.kind !== 'chat') return;
    const show = !w.hiddenTab && allOn(w);
    if (show && !w.allView){ w.allView = buildView(w); w.el.querySelector('.body').append(w.allView.el); w.allView.list.scrollTop = w.allView.list.scrollHeight; }
    if (!show && w.allView){ w.allView.sizeObs.disconnect(); w.allView.ends.disconnect(); w.allView.el.remove(); w.allView = null; }
    w.el.classList.toggle('all-on', show);
    syncModBtn(w); syncAtBtn(w);
    if (show) renderTop(w.allView, w);
    feedOn(w, allTabFor(w));
  });
}
// A chat page hands over its messages while ALL reads it (w.feedOn) or the app's other readers do (w.feedRead: the
// alerts, chat over the stream, counts: chat/chat-feed.js), as its page may not draw them (behind ALL, or scrolled up)
const FEED_ON = on => `window.__kmvFeed && (window.__kmvFeed.on = ${!!on})`;
function feedOn(w, on){
  if (!w.view || !w.ready || w.feedOn === on) return;
  w.feedOn = on; runIn(w.view, FEED_ON(on || w.feedRead));
  if (on) pinsNow(w, w.view);
}
function feedRead(w, on){
  if (!w.view || !w.ready || !!w.feedRead === on) return;
  w.feedRead = on; runIn(w.view, FEED_ON(on || w.feedOn));
}
// A chat page loaded (again): its helper, on if its window has an ALL tab (the other readers turn it on again for theirs)
function feedReady(w, view){ chatLoaded(w.channel); const site = platOf(w.channel); runIn(view, `${inSiteCall(feedAgent, site, inSiteOf(site).tap)};${FEED_ON(allTabFor(w))}`); sampleIn(view); w.feedOn = allTabFor(w); w.feedRead = false; feedLoaded(w); if (w.feedOn) pinsNow(w, view); }
// What a chat ALL doesn't read handed over for the other readers (chat/chat-feed.js; ALL's own go through ingest),
// counted for its health as ALL's are (chat/all-health.js)
function readOnly(w, json){
  let batch; try { batch = JSON.parse(json); } catch { return; }
  (Array.isArray(batch && batch.raw) ? batch.raw : []).forEach(raw => {
    const got = feedParse.parseFeed({ s: batch.s, raw: [raw] });
    if (got.length || !feedParse.leftOut(batch.s, raw)) noteRaw(w.channel, typeof raw === 'string' ? raw : JSON.stringify(raw), got.length > 0, got.map(m => m.id));
    got.forEach(m => { flaggedFrom(w, m); soHeard(w.channel, m); fromFeed(w, m); });
  });
}
// A pin already up when ALL starts reading a chat: the sites send pins only as they're made, so it's asked for (quietly)
// A chat's badges' pictures came (badgesAgent): Twitch's own kept once, for every chat
function gotBadges(ch, r){
  if (r && r.twitch && r.twitch.global) twBadges = r.twitch.global;
  badgePics.set(ch, r ? (r.twitch ? { twitch: r.twitch.own } : r) : null);
  if (r) redrawAll();
}
// A channel whose last chat closed: its badges' and emotes' pictures and its modes go (asked again if it opens again)
function forgetClosed(){
  const open = new Set(wins.filter(w => w.kind === 'chat').map(w => w.channel));
  [...badgePics.keys()].forEach(ch => { if (!open.has(ch)) badgePics.delete(ch); });
  [...emoteCache.keys()].forEach(ch => { if (!open.has(ch)) forgetEmotes(ch); });
  [...modesOf.keys()].forEach(ch => { if (!open.has(ch)) modesOf.delete(ch); });
  [...twRooms.keys()].forEach(ch => { if (!open.has(ch)) twRooms.delete(ch); });   // (opened again: what it says then)
  [...liveCmds.keys()].forEach(ch => { if (!open.has(ch)) liveCmds.delete(ch); });
  if (!wins.some(w => w.kind === 'chat' && chatHas(platOf(w.channel)).globalBadges)) twBadges = null;
}
// The chat's modes and you there (modesAgent). YouTube's chat draws its box late, and may say "Sign in" while it does:
// a block (or nothing to read) is asked again a few seconds later, twice, so a box drawn since clears it.
function askModes(w, view, tries = 2){
  askIn(view, modesJs(platOf(w.channel))).then(r => {
    if (r && allTabFor(w)) setModes(w.channel, r);
    if (chatHas(platOf(w.channel)).modesAgain && (!r || r.blocked) && tries > 0) winTimer(w, 'modes', () => { if (wins.includes(w) && allTabFor(w)) askModes(w, view, tries - 1); }, MODES_AGAIN);
  }).catch(() => {});
}
const MODES_AGAIN = 4000;
function pinsNow(w, view){
  const site = platOf(w.channel), part = inSiteOf(site);
  if (!badgePics.has(w.channel)){ if (part.badges) askIn(view, inSiteCall(badgesAgent, site, part.badges, !twBadges)).then(r => gotBadges(w.channel, r)).catch(() => {}); else gotBadges(w.channel, null); }   // (a site without: none to ask for)
  if (part.room && !twRooms.has(w.channel)) askIn(view, inSiteCall(part.room)).then(id => { if (id) twRooms.set(w.channel, id); }).catch(() => {});
  askModes(w, view);
  askIn(view, inSiteCall(pinAgent, site, part.pins)).then(batch => { if (batch && allTabFor(w)) ingest(w, JSON.stringify(batch), true); }).catch(() => {});
  askIn(view, inSiteCall(shownAgent, site, part.shown)).then(batch => { if (batch && allTabFor(w)) ingest(w, JSON.stringify(batch), true, true); }).catch(() => {});   // (what it already shows)
  if (part.commands && platform(w.channel).liveCommands) askCommands(w, view);
  if (part.hypeTrain && chatHas(site).hypeTrains) askIn(view, inSiteCall(part.hypeTrain)).then(x => { const m = x && platform(w.channel).feed.hypeTrain('start', x); if (m && allTabFor(w)) hypeNews(ownerOf(w.channel), w.channel, m); }).catch(() => {});   // (a hype train already running)
}

const TRAIN = '<svg viewBox="0 0 24 24"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5V16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M5 11h14M8 21l2-3M16 21l-2-3"/></svg>';
const POLL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 20V12M12 20V5M19 20v-5"/></svg>';
const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
const TRANSLATE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h9M8.5 3v2M6 5c.6 3.2 2.6 5.8 5.5 7.2M11 5c-.8 3.6-3.4 6.4-7 7.6M13 21l4-9 4 9M14.4 18h5.2"/></svg>';
const FILTER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8.5V19l-4 2v-7.5z"/></svg>';
const BADGE_SVG = {
  host: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-4v10l-6-4z"/></svg>',
  mod: '<svg viewBox="0 0 24 24"><path d="M19 5L9 15M5 15l4 4M7 13l4 4M4 20l2-2" fill="none" stroke-width="2.6" stroke-linecap="round"/></svg>',
  vip: '<svg viewBox="0 0 24 24"><path d="M6 4h12l4 5-10 12L2 9z"/></svg>',
  sub: '<svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.2 6.6 19.2l1.3-6-4.5-4 6-.6z"/></svg>',
  og: '<svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.2 6.6 19.2l1.3-6-4.5-4 6-.6z"/></svg>',
  verified: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  staff: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.4 8.4-8 9-4.6-.6-8-4-8-9V6z"/></svg>',
  gifter: '<svg viewBox="0 0 24 24"><path d="M2.5 8.5h19v4.5h-19zM4 14.5h16V22H4z"/><path class="bow" d="M12 8.5C10.5 4 6.5 3.2 6.2 6c-.2 1.8 2.6 2.5 5.8 2.5zM12 8.5c1.5-4.5 5.5-5.3 5.8-2.5.2 1.8-2.6 2.5-5.8 2.5z"/><path class="rib" d="M12 8.5V22"/></svg>',
  founder: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M10 8.6l2.6-1.8V17.2"/></svg>'
};

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  trSoon = soon(() => translateNow(), 300);
  readFilters();
  setInterval(turnBadges, 5200);   // (badges that take turns: as the site's own chat turns them)
  fromSite('feed', (w, json) => { if (allTabFor(w)) ingest(w, json); else if (w.feedRead) readOnly(w, json); });
  // Esc closes ALL's menus (the line's, Send on's)
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    wins.forEach(w => { const v = w.allView; if (!v) return; [v.lm, v.menu, v.mv, v.ep, v.fm].forEach(m => { if (!m.hidden){ m.hidden = true; e.preventDefault(); } }); });
  });
  store.watch(['streamers', 'tabs', 'wins', 'live'], () => syncAll());
  store.watch(['wins'], () => forgetClosed());
  store.watch(['chatName', 'names'], () => wins.forEach(w => { if (w.allView) renderCmp(w.allView, w); }));
  store.watch(['mod'], () => { redrawAll(); wins.forEach(syncModBtn); });
  store.watch(['theme'], () => redrawAll());
  store.watch(['shoutouts'], () => redrawAll());   // (Settings › Shoutouts, or someone shouted out: the buttons and ✓ SO tags)   // (names: their site's colours for a light or dark theme)
  store.watch(['bots', 'streamers'], () => botsChanged());
  store.watch(['chatZoom'], () => wins.forEach(w => { if (w.allView) fitSize(w.allView); }));
  store.watch(['allHealth', 'sites'], () => wins.forEach(w => { if (w.allView) renderTop(w.allView, w); }));   // (sites: its switches in your order)
  // What ALL shows, changed in the other window
  settings.onChange(['allBots', 'allEvents', 'allHype', 'allHidden'], () => { readFilters(); redrawAll(); });
  settings.onChange(['allOpen'], () => { syncAll(); wins.forEach(renderSiteTabs); store.changed('tabs'); });
  // the site ALL sends on, and the last time-out (both read when used), from another computer (Settings › Sync)
  settings.onChange(['allSend', 'allTimeout'], () => wins.forEach(w => { if (w.allView) renderCmp(w.allView, w); }));
  // for the tests: the scripts that run inside a chat page, run here, given the site's part as the page gives it (by
  // the site's id, where the tests say which site)
  window.feedAgent = site => feedAgent(site, inSiteOf(site).tap); window.pinAgent = (site, name) => pinAgent(site, inSiteOf(site).pins, name);
  window.shownAgent = (site, name, wait) => shownAgent(site, inSiteOf(site).shown, name, wait); window.badgesAgent = (global, site, name) => badgesAgent(site, inSiteOf(site).badges, global, name);
  window.modesAgent = (site, name, wait) => modesAgent(site, inSiteOf(site).modes, name, wait);
  window.kickIconsAgent = inSiteOf('kick').icons; window.ytLookAgent = inSiteOf('youtube').look; window.twRoomAgent = inSiteOf('twitch').room; window.hypeAgent = inSiteOf('twitch').hypeTrain;
  window.twCommandsAgent = inSiteOf('twitch').commands; window.twReplyAt = inSiteOf('twitch').replyAt; window.twReplyPress = inSiteOf('twitch').replyPress; window.replyAgent = inSiteOf('kick').reply;
  window.sendAgent = (site, ...a) => sendAgent(sendSpec(site), ...a); window.sentAgent = (site, ...a) => sentAgent(sendSpec(site), ...a);
  window.modAgent = modAgent; window.heldAgent = (action, id, site) => heldAgent(action, id, inSiteOf(site).heldCard); window.messageHtml = messageHtml; window.profileAgent = profileAgent; window.lineProbe = lineProbe;
  window.allEmotes = { emoteCache, withEmotes };   // for the tests
  window.allChat = { sender, SEND_LIMIT, modKnown, heldWait, gotBadges, gotKickIcons, kickIcons, gotYtLook, ytLook: () => ytLook, turnBadges, liveCmds, cleanSvg, badgePics, twBadges: () => twBadges, twRooms, allRaid, spamTag, modesOf, setModes, openModViews, syncMod: () => store.changed('mod'), ingest: (ch, batch, quiet, shown) => { const w = wins.find(o => o.kind === 'chat' && o.channel === ch); if (w) ingest(w, JSON.stringify(batch), quiet, shown); }, feeds, setAll, allOn: ch => allOn(wins.find(w => w.kind === 'chat' && w.channel === ch)) };   // for the tests
}

export { allLooking, allOn, allRaid, allTabFor, appBots, chatRules, copyChatHtml, feedRead, feedReady, feeds,
  fillAll, heldWait, init, mentionOf, modViewChs, openInspects, openModViews, openPopUps, openSaves, overBox,
  ownerOf, pressHeld, reloadAll, seeFlagged, sendEmote, sendInChat, sendSite, setAll, setLock, setModes, setSoloAll,
  SITE_BUTTONS, siteAction, spamTag, translateSite, youMod };
