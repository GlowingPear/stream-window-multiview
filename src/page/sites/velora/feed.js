import { badgeKinds } from '../../chat/feed-badges.js';

/* ---- Velora's chat data (its in-site/feed tap) as ALL's messages (chat/feed-parse.js says what a message is) ----
   Its tap passes on each thing on its own: { t: 'message' | 'shown', m, emotes } (m: a message as its connection, or
   its chat's row, has it; emotes: { word: picture } for the emotes in its words), { t: 'delete', id },
   { t: 'timeout' | 'ban', userId, login, secs, by }, { t: 'clearall', by } and { t: 'celebration', kind, d } (a sub, a
   gift, Volts or a channel points reward, sent on their own). A message can carry a card (a sub, a gift, Volts, a
   reward, a clip) or a variant (an announcement, a raid). Nothing here touches the page (the unit tests load it on its
   own). */

const str = v => (v == null ? '' : String(v));
const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${+n === 1 ? one : many}`;
// A picture's address: its own (assets.velora.tv), or one of its site's (/velora-badges/…: a broadcaster's), as full
const picUrl = u => { const s = str(u); return /^https:\/\//.test(s) ? s : /^\/[\w./?=&%-]+$/.test(s) ? 'https://www.velora.tv' + s : ''; };

// The roles and badges a message says its sender has (its connection: role, userRoles, badges as names; its chat's
// row: badges as { id, url, label }), as names
function roleNames(m){
  const out = [m.role, m.channelRole, ...(Array.isArray(m.userRoles) ? m.userRoles : []),
    ...(Array.isArray(m.badges) ? m.badges.map(b => (b && typeof b === 'object' ? b.id || b.slug : b)) : [])].map(str).filter(Boolean);
  const host = out.some(r => r === 'owner' || r === 'broadcaster');
  if (m.isModerator === true && !host) out.push('moderator');   // (the broadcaster is a moderator too: its chat shows only their badge)
  if (m.isVip === true) out.push('vip');
  if (m.isSubscriber === true) out.push('subscriber');
  return out;
}
const veloraBadges = m => badgeKinds(roleNames(m));
// Its badges' pictures, as its own chat shows them: its badges in order of their priority (its roles', the sub badge, then
// its event and team badges by theirs; five at most), of which a line shows three at most: a staff badge or the
// broadcaster's, else a moderator's; the sub badge; and one of the rest, turning through them every few seconds (ALL's
// { turn: [pictures] }, its tip naming them all). Its roles' pictures are its own (ROLE_PIC); a sub badge without a
// picture is ALL's (set). A row's badges come with their pictures. None: nothing (ALL draws its own for the badges it knows)
const ROLE_PRI = { broadcaster: 0, owner: 0, moderator: 10, vip: 30, subscriber: 35 };
const ROLE_PIC = { broadcaster: ['Broadcaster', 'StreamerBroadcasterBadge.png?v=20260922'], moderator: ['Moderator', 'ModeratorModBadge.png?v=20260922'],
  vip: ['VIP', 'VIPBadge.png?v=20260922'] };   // (its chat's own, www.velora.tv/velora-badges/…)
const priOf = (id, p) => (Number.isFinite(p) && p !== null ? p : ROLE_PRI[id] ?? 120);
// its chat's order for the rest: a staff badge's priority, then the broadcaster's, a moderator's, the sub badge, events, teams
const restRank = b => (b.pri <= 4 && b.id !== 'broadcaster' ? b.pri : b.id === 'broadcaster' ? 10 : b.id === 'moderator' ? 11 : b.id === 'subscriber' ? 12
  : /^team(-|$)/.test(b.id) ? 90 : 50);
function veloraPics(m){
  const list = Array.isArray(m.badges) ? m.badges : [];
  let all;
  if (list.some(b => b && typeof b === 'object'))
    all = list.map(b => { const id = str(b && (b.id || b.slug)).toLowerCase(); return b && picUrl(b.url) ? { id, pri: priOf(id, typeof b.priority === 'number' ? b.priority : null), pic: { url: picUrl(b.url), title: str(b.label || b.id) } } : null; });
  else {
    const roles = roleNames(m), has = r => roles.includes(r), sb = m.subscriptionBadge;
    const role = id => ({ id, pri: ROLE_PRI[id], pic: ROLE_PIC[id] ? { url: picUrl('/velora-badges/' + ROLE_PIC[id][1]), title: ROLE_PIC[id][0] } : { set: id, v: '1', title: 'Subscriber' } });
    all = [
      has('owner') || has('broadcaster') ? role('broadcaster') : has('moderator') ? role('moderator') : null,
      has('vip') ? role('vip') : null,
      has('subscriber') ? (sb && picUrl(sb.staticAssetUrl) ? { id: 'subscriber', pri: 35, pic: { url: picUrl(sb.staticAssetUrl), title: str(sb.label || 'Subscriber') } } : role('subscriber')) : null,
      ...(Array.isArray(m.badgeDetails) ? m.badgeDetails : []).filter(b => b && picUrl(b.staticAssetUrl))
        .map(b => ({ id: str(b.slug).toLowerCase(), pri: priOf('', typeof b.priority === 'number' ? b.priority : null), pic: { url: picUrl(b.staticAssetUrl), title: str(b.label || b.slug) } }))
    ];
  }
  all = all.filter(Boolean).map((b, i) => ({ ...b, i })).sort((a, b) => a.pri - b.pri || a.pic.title.localeCompare(b.pic.title) || a.i - b.i).slice(0, 5)
    .map((b, k) => ({ ...b, k }));
  const lead = all.find(b => b.pri <= 4) || all.find(b => b.id === 'moderator'), sub = all.find(b => b.id === 'subscriber');
  const rest = all.filter(b => b !== lead && b !== sub).sort((a, b) => restRank(a) - restRank(b) || a.k - b.k);
  const turn = rest.map(b => b.pic).filter(p => p.url);
  const one = turn.length > 1 ? { turn, title: turn.map(p => p.title || 'Badge').join(' · ') } : rest[0] && rest[0].pic;
  const pics = [lead && lead.pic, sub && sub.pic, one].filter(Boolean);
  return pics.length ? { pics } : {};
}
// A message's words, with each of its emotes (a word its chat draws as one: emotes { word: picture }; punctuation
// around it stays words) as a picture
function veloraParts(text, emotes = {}){
  const parts = [], add = s => { if (!s) return; if (parts.length && parts[parts.length - 1].text !== undefined) parts[parts.length - 1].text += s; else parts.push({ text: s }); };
  str(text).split(/(\s+)/).forEach(w => {
    const m = /^([:.,!?;()[\]{}"'`]*)(.*?)([:.,!?;()[\]{}"'`]*)$/.exec(w);
    if (m[2] && emotes[m[2]]){ add(m[1]); parts.push({ emote: emotes[m[2]], name: m[2] }); add(m[3]); }
    else add(w);
  });
  return parts;
}
const textOf = m => str(m.message ?? m.text ?? m.content);
function veloraMsg(r){
  const m = r.m || {};
  if (!m.id) return null;
  const sender = str(m.displayName || m.username), login = str(m.username || m.displayName).toLowerCase();
  const msg = { site: 'velora', kind: 'message', id: str(m.id), t: Date.parse(m.timestamp || m.createdAt) || Date.now(), sender, login,
    color: /^#[0-9a-f]{6}$/i.test(m.accentColor || '') ? m.accentColor : '', userId: str(m.userId), badges: veloraBadges(m), ...veloraPics(m),
    parts: veloraParts(textOf(m), r.emotes || {}) };
  const re = m.replyTo;
  if (re && (re.id || re.messageId)) msg.reply = { id: str(re.id || re.messageId), sender: str(re.username), login: str(re.username).toLowerCase(), body: str(re.text ?? re.snippet) };
  return msg;
}
// An event's line: who, its words (summary: [{ strong } | { text }]), the words they sent with it
function event(base, ev, who, summary, parts = []){
  return { ...base, kind: 'event', event: ev, sender: who, login: who.toLowerCase(), parts, summary, text: summary.map(x => x.text || x.strong).join('') };
}
const whoOf = (p, ...alts) => str((p && (p.displayName || p.username)) || alts.find(Boolean) || 'Someone');
// A card (a sub, a gift, Volts, a channel points reward, a clip: its type and payload, as its chat gets it in a message
// or on its own) as ALL's line; base: the message it came in (its id, time). null: one ALL leaves out
function cardEvent(base, type, p = {}, emotes = {}){
  const said = p.message ? veloraParts(p.message, emotes) : [];
  if (type === 'subscription-celebration'){
    const who = whoOf(p.subscriber, p.displayName, p.username), months = Math.max(1, +p.months || 1);
    return { ...event(base, 'sub', who, [{ strong: who }, { text: ' subscribed' }, ...(months > 1 ? [{ text: ' · ' }, { strong: plural(months, 'month', 'months') }] : [])], said),
      support: { kind: 'sub', who, n: months } };
  }
  if (type === 'gift-celebration'){
    const who = whoOf(p.gifter, p.displayName, p.username), n = Math.max(1, Math.round(+(p.giftCount ?? p.quantity) || 1));
    const to = (Array.isArray(p.recipients) ? p.recipients : []).map(x => str(x && (x.displayName || x.username || x.name))).filter(Boolean);
    const one = n === 1 && to.length === 1;
    return { ...event(base, 'gifts', who, [{ strong: who }, { text: ' gifted ' }, { strong: plural(n, 'sub', 'subs') }, ...(one ? [{ text: ' to ' }, { strong: to[0] }] : [])], said),
      support: one ? { kind: 'gift', who, n: 1, to: to[0] } : { kind: 'gifts', who, n } };
  }
  if (type === 'volts-celebration'){
    // Volts: Velora's own currency, sent to the streamer (with a message), or spent on one of the channel's items
    const who = whoOf(p.sender, p.displayName, p.username), n = Math.max(0, +p.amount || +p.cost || 0), item = str(p.itemName);
    const volts = n ? [{ strong: plural(n, 'Volt', 'Volts') }] : [];
    return event(base, 'volts', who, item ? [{ strong: who }, { text: ' redeemed ' }, { strong: item }, ...(n ? [{ text: ' · ' }, ...volts] : [])]
      : [{ strong: who }, { text: ' sent ' }, ...(n ? volts : [{ text: 'Volts' }])], said);
  }
  if (type === 'points-celebration'){
    const who = whoOf(null, p.displayName, p.username), title = str(p.itemName || 'a reward');
    if (str(p.message).trim()) return { ...base, kind: 'message', sender: who, login: str(p.username || who).toLowerCase(), color: '', userId: '', badges: [], parts: said, redeem: { title, color: /^#[0-9a-f]{6}$/i.test(p.itemColor || '') ? p.itemColor : '' } };
    return event(base, 'redeem', who, [{ strong: who }, { text: ' redeemed ' }, { strong: title }]);
  }
  if (type === 'clip'){
    const who = whoOf(p.createdBy, base.sender), title = str(p.title || 'a clip');
    return event(base, 'clip', who, [{ strong: who }, { text: ' clipped ' }, { strong: title }]);
  }
  return null;   // (a raid getting ready, a poll's or prediction's result: its own panels)
}
// Twitch's announcement colours, which ALL draws (a tone it hasn't: the plain one)
const ANNOUNCE = ['blue', 'green', 'orange', 'purple'];
function parseVelora(r){
  if (!r || typeof r !== 'object') return null;
  const t = Date.now();
  if (r.t === 'delete') return r.id ? { site: 'velora', kind: 'delete', target: str(r.id), t } : null;
  // a timeout (for its seconds) or a ban: their messages go
  if (r.t === 'timeout' || r.t === 'ban'){
    if (!r.userId) return null;
    return { site: 'velora', kind: 'clear', userId: str(r.userId), ...(r.login ? { login: str(r.login).toLowerCase() } : {}), t,
      until: r.t === 'timeout' ? t + Math.max(1, +r.secs || 0) * 1000 : 0, ...(r.by ? { by: str(r.by) } : {}) };
  }
  if (r.t === 'clearall') return { site: 'velora', kind: 'clearall', t, ...(r.by ? { by: str(r.by) } : {}) };
  // a celebration on its own (the same one also comes as a message with its card: one id for both)
  if (r.t === 'celebration'){
    const type = { voltsCelebration: 'volts-celebration', pointsCelebration: 'points-celebration', subscriptionCelebration: 'subscription-celebration', giftCelebration: 'gift-celebration' }[r.kind];
    const d = r.d || {};
    if (!type) return null;
    const p = type === 'subscription-celebration' ? { ...d, subscriber: d.subscriber || { displayName: d.displayName, username: d.username } }
      : type === 'gift-celebration' ? { ...d, gifter: d.gifter || { displayName: d.displayName, username: d.username } } : d;
    return cardEvent({ site: 'velora', id: d.id ? `card_${type}_${d.id}` : `${type}-${t}`, t, sender: '', login: '', color: '', userId: '', badges: [] }, type, p);
  }
  if (r.t !== 'message' && r.t !== 'shown') return null;
  const msg = veloraMsg(r), m = r.m || {};
  if (!msg) return null;
  const card = m.card && typeof m.card === 'object' ? m.card : null;
  // (a card's line is its own: not its sender's look, which is Velora's bot's for a sub or gift, but a clip's maker's)
  if (card && card.type){ const { pics, ...plain } = msg; return cardEvent(card.type === 'clip' ? msg : { ...plain, color: '', badges: [], userId: '' }, str(card.type), card.payload || {}, r.emotes || {}); }
  const variant = m.variant || (m.metadata && m.metadata.variant);
  // a raid: the channel raided (going out: ALL's line for it, Open), or raiding this one (coming in: support)
  const raid = m.raidAnnouncement || (m.metadata && (m.metadata.raid || m.metadata.raidAnnouncement));
  if (variant === 'raid-announcement' && raid){
    const name = str(raid.username || raid.sourceUsername), viewers = +(raid.viewerCount ?? raid.viewers) || 0;
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(name)) return null;
    if (raid.isOutgoing === true) return { site: 'velora', kind: 'raid', state: 'go', id: `rd-ve:${name.toLowerCase()}-${msg.id}`, t: msg.t, to: 've:' + name.toLowerCase(), toName: str(raid.displayName || name), viewers, at: 0 };
    const who = str(raid.displayName || name);
    return { ...event(msg, 'raid', who, [{ strong: who }, { text: ' raided with ' }, { strong: plural(viewers, 'viewer', 'viewers') }]), login: name.toLowerCase(), support: { kind: 'raid', who, n: Math.max(1, viewers) } };
  }
  if (variant === 'announcement'){
    const tone = str((m.announcement || {}).tone).toLowerCase();
    return { ...msg, announce: ANNOUNCE.includes(tone) ? tone : 'primary' };
  }
  // its own notices (someone following: "… just became a Friend!"; a moderator's note): their words
  if (m.isSystem === true){ const words = textOf(m); return words ? event(msg, 'notice', msg.sender, [{ text: words }]) : null; }
  return msg;
}

// What chat/feed-parse.js asks a site's reader (sites/twitch/feed.js says what each is). Its tap's kinds are its
// events' names (a message with a card or variant: 'newMessage:<it>')
const veloraFeed = {
  parse: parseVelora,
  known: { newMessage: 'a message', 'chat-message': 'a message', systemMessage: 'its notice (someone following, a moderator’s note)', moderationNotice: 'its moderation notice',
    'newMessage:announcement': 'an announcement', 'newMessage:raid-announcement': 'a raid (coming in, or going out: its line, Open)',
    'newMessage:subscription-celebration': 'a sub', 'newMessage:gift-celebration': 'gifted subs', 'newMessage:volts-celebration': 'Volts sent (its own currency)',
    'newMessage:points-celebration': 'a channel points reward redeemed', 'newMessage:clip': 'a clip made',
    'systemMessage:subscription-celebration': 'a sub', 'systemMessage:gift-celebration': 'gifted subs',
    subscriptionCelebration: 'a sub (on its own)', giftCelebration: 'gifted subs (on their own)', voltsCelebration: 'Volts sent (on their own)', pointsCelebration: 'a channel points reward (on its own)',
    messageDeleted: 'a message deleted', messageModerated: 'a message taken down by a moderator', userTimedOut: 'a timeout', userBanned: 'a ban', chatCleared: 'the chat cleared' },
  ignored: { viewer_count_update: 'the viewer count', stream_info_update: 'the stream’s title and category (on its window)', streamLifecycle: 'the stream starting and ending',
    userJoined: 'someone joining the chat', userLeft: 'someone leaving the chat', bannedViewerJoined: 'a banned viewer watching (its moderators’ list)', bannedViewerLeft: 'a banned viewer leaving',
    channelPointsBalanceUpdate: 'your own channel points', pollUpdate: 'a poll (its own panel)', pollResult: 'a poll’s result (its own panel)',
    predictionUpdate: 'a prediction (its own panel)', predictionResult: 'a prediction’s result (its own panel)', giveawayUpdate: 'a giveaway (its own panel)', giveawayResult: 'a giveaway’s result (its own panel)',
    runningInteractives: 'its polls and giveaways as the chat opens', inlaysChanged: 'the streamer’s overlays', inlayShowNow: 'the streamer’s overlays', inlayTriggered: 'the streamer’s overlays', inlayHidden: 'the streamer’s overlays',
    chatSettingsUpdated: 'the chat’s settings', shieldState: 'its shield mode', messageEdited: 'a message edited (ALL keeps what it first said)',
    clipCreated: 'a clip (its card comes as a message too)', clipTitleUpdated: 'a clip’s title changed', clipDeleted: 'a clip deleted',
    soundSend: 'a sound played on stream', stickerSend: 'a sticker shown on stream', emoteStickerSend: 'an emote sticker shown on stream',
    streamHealthCard: 'the streamer’s own stream health', streamHealthClear: 'the streamer’s own stream health', ingestRouteCard: 'the streamer’s own stream route', ingestRouteClear: 'the streamer’s own stream route',
    recent_messages: 'the chat’s last messages as it opens (ALL reads them from the page)', userUntimed: 'a timeout lifted early', selfBanned: 'you banned in this chat', selfUnbanned: 'your ban lifted',
    streamRedemptionClaimed: 'a stream reward claimed (its own panel)', commandResult: 'a command’s answer, to you', 'newMessage:raid-prep': 'a raid getting ready (its countdown)',
    authenticated: 'the connection’s own' },
  ignoredMore: () => '',
  kindOf: null,
  veloraParts, veloraBadges, veloraPics, cardEvent
};

export { veloraFeed };
