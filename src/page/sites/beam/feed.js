import { badgeKinds } from '../../chat/feed-badges.js';

/* ---- Beam's chat data (its in-site/feed tap) as ALL's messages (chat/feed-parse.js says what a message is) ----
   Its chat page hears the chat over an EventSource (/api/chat/api/v1/rooms/<room>/stream), each event a JSON text
   under a name of its own (messages, deletions, moderation, events, …). Its tap passes each on as { t: <its name>, d:
   <its data> }, and the messages its chat already shows (its history) as { t: 'shown', d: <a history item> }.
   Beam's chat is a "unichat": a streamer who streams to several sites at once gets their other chats' messages here
   too, each marked with where it came from (senderType: 'beam' for its own, else 'twitch', 'kick', 'youtube', …). Those
   are kept, with relay (where from) and relaySite (the app's site for it, when the app has one), so ALL can leave out
   the ones it already reads from that site's own chat. Nothing here touches the page (the unit tests load it on its own,
   after setting globalThis.SmvSites). */

// A message's words: Beam keeps them as a Quill document ({ ops: [{ insert }] }), each insert its text, or an emote or
// sticker ({ type, name, url }), or a mention ({ type: 'mention', name })
function beamParts(content){
  const parts = [];
  const text = s => { if (!s) return; const last = parts[parts.length - 1]; if (last && last.text !== undefined) last.text += s; else parts.push({ text: s }); };
  (content && Array.isArray(content.ops) ? content.ops : []).forEach(op => {
    const x = op && op.insert;
    if (typeof x === 'string') return text(x);
    if (!x || typeof x !== 'object') return;
    if ((x.type === 'emote' || x.type === 'sticker') && /^https:\/\//.test(x.url || '')) parts.push({ emote: x.url, name: String(x.name || '') });
    else if (x.type === 'mention') text('@' + String(x.name || x.displayName || x.slug || ''));
    else text(String(x.name || x.text || ''));
  });
  return parts;
}
// Whose a message is, as ALL names people: a Beam account by its address's name (its profileUrl, "/name"), anyone
// else's by the name shown. Their id is Beam's "full sender id" (<where from>:<their id>), which its bans, mutes and
// deletions of all someone's messages name them by
const loginOf = (type, meta) => {
  const own = type === 'beam' && /^\/([A-Za-z0-9_-]{1,64})$/.exec(meta.profileUrl || '');
  return (own ? own[1] : String(meta.displayName || '').replace(/^@/, '')).toLowerCase();
};
// Where a message came from: '' for Beam's own, else the site it was relayed from; and the app's own site for it
const relayOf = type => (!type || type === 'beam' ? '' : String(type));
const relaySiteOf = type => { const r = relayOf(type); return r && typeof SmvSites !== 'undefined' && SmvSites.IDS.includes(r) ? r : ''; };

function beamMsg(d){
  if (!d || typeof d !== 'object' || !d.id || d.whisper) return null;   // (a whisper is a private message, not the chat's)
  const meta = d.senderMeta || {}, type = String(d.senderType || 'beam'), sender = String(meta.displayName || '');
  const badges = badgeKinds((Array.isArray(meta.badges) ? meta.badges : []).map(b => b && b.type).filter(Boolean));
  const relay = relayOf(type), relaySite = relaySiteOf(type);
  const rp = d.replyToPreview;
  return { site: 'beam', kind: 'message', id: String(d.id), t: +d.createdAtMs || Date.now(), sender, login: loginOf(type, meta),
    color: /^#[0-9a-f]{6}$/i.test(meta.color || '') ? meta.color : '', userId: d.senderId ? `${type}:${d.senderId}` : '', badges,
    parts: beamParts(d.content),
    ...(relay ? { relay, ...(relaySite ? { relaySite } : {}) } : {}),
    ...(d.replyToId && rp && typeof rp === 'object' ? { reply: { id: String(d.replyToId), sender: String((rp.senderMeta && rp.senderMeta.displayName) || rp.displayName || ''),
      login: rp.senderMeta ? loginOf(String(rp.senderType || 'beam'), rp.senderMeta) : '', body: String(rp.text || beamParts(rp.content).map(p => p.text || p.name).join('')) } } : {}),
    ...(meta.isBot ? { bot: true } : {}) };
}

// Beam's news in its chat (its events: a follow, a sub, gifted subs, embers tipped, a raid, a reward redeemed…), as
// its chat words them. Someone starting or stopping watching is left out (the chat's own presence line).
const n = v => Number(v || 0).toLocaleString('en-US');
const plural = (v, one, many) => `${n(v)} ${+v === 1 ? one : many}`;
function beamEvent(e){
  if (!e || typeof e !== 'object' || !e.id || !e.eventType) return null;
  const md = e.metadata || {}, a = e.actorMeta || {}, who = String(a.displayName || (md.from && md.from.name) || 'Someone');
  const ev = (summary, extra = {}) => ({ site: 'beam', kind: 'event', event: e.eventType, id: String(e.id), t: +e.createdAtMs || Date.now(), sender: who,
    login: loginOf('beam', a), color: '', userId: e.actorId ? 'beam:' + e.actorId : '', badges: [], parts: [], summary, text: summary.map(x => x.text || x.strong).join(''), ...extra });
  const level = md.tier !== undefined ? `Tier ${md.tier}` : (md.level && md.level.name) || '';
  switch (e.eventType){
    case 'follow': return ev([{ strong: who }, { text: ' followed' }]);
    case 'subscribe': {
      const months = +md.cumulativeMonths || 0;
      return ev([{ strong: who }, { text: ' subscribed' }, ...(level ? [{ text: ' · ' }, { strong: level }] : []), ...(months > 1 ? [{ text: ' · ' }, { strong: plural(months, 'month', 'months') }] : [])],
        { support: { kind: 'sub', who, n: Math.max(1, months) } });
    }
    case 'gift_subscription': {
      const count = Math.max(1, +md.giftCount || 1), to = (Array.isArray(md.recipients) ? md.recipients : []).filter(r => r && r.displayName);
      if (count === 1 && to.length) return ev([{ strong: who }, { text: ' gifted a sub to ' }, { strong: String(to[0].displayName) }], { support: { kind: 'gift', who, n: 1, to: String(to[0].displayName) } });
      return ev([{ strong: who }, { text: ' gifted ' }, { strong: plural(count, 'sub', 'subs') }], { support: { kind: 'gifts', who, n: count } });
    }
    case 'ember_tip': return ev([{ strong: who }, { text: ' sent ' }, { strong: plural(md.amount, 'ember', 'embers') }]);
    case 'tip': return ev([{ strong: who }, { text: ' tipped ' }, { strong: `${n(md.amount)}${md.currency ? ' ' + String(md.currency) : ''}` }]);
    case 'raid': {
      const from = String((md.from && md.from.name) || who), viewers = +md.raiderCount || 0;
      return { ...ev([{ strong: from }, { text: ' raided with ' }, { strong: plural(viewers, 'viewer', 'viewers') }]), sender: from, login: from.toLowerCase(),
        support: { kind: 'raid', who: from, n: Math.max(1, viewers) } };
    }
    case 'host': return ev([{ strong: String((md.from && md.from.name) || who) }, { text: ' hosted the channel' }]);
    case 'point_redemption': return ev([{ strong: who }, { text: ' redeemed ' }, { strong: String(md.rewardName || 'a reward') }]);
    case 'milestone': return ev([{ strong: who }, { text: ' reached ' }, { strong: `${n(md.value)} ${String(md.unit || '')}`.trim() }]);
    case 'watch_milestone': return ev([{ strong: who }, { text: ' watched ' }, { strong: plural(md.hoursWatched, 'hour', 'hours') }]);
    default: return null;   // (started_watching, stopped_watching: who's watching; anything new: left out)
  }
}
// A message held for its moderators (its held list: { id, senderId, senderMeta, content, holdReason, status,
// createdAtMs, … }, one each as { t: 'held_item', d }) as ALL's held card, while it waits; its news of one handled
// (the connection's held events: message_approved or message_rejected, by its heldMessageId). A new hold's own news
// (message_held) says only how many wait: the tap asks for the list again.
function beamHeld(d){
  if (!d || typeof d !== 'object' || !d.id || (d.status && d.status !== 'pending')) return null;
  const msg = beamMsg({ ...d, senderType: 'beam' });
  return msg ? { site: 'beam', kind: 'held', id: String(d.id), msg, status: 'PENDING', why: typeof d.holdReason === 'string' ? d.holdReason.slice(0, 80) : '', by: '', t: msg.t } : null;
}
const HELD_END = { message_approved: 'ALLOWED', message_rejected: 'DENIED' };
const beamHeldNews = d => (d && HELD_END[d.type] && d.heldMessageId ? { site: 'beam', kind: 'held', id: String(d.heldMessageId), msg: null, status: HELD_END[d.type], why: '', by: '', t: Date.now() } : null);
// Its chat's modes, as its room's settings say them (restrictions)
function beamRoomModes(r){
  const x = r && (r.restrictions || r);
  if (!x || typeof x !== 'object') return null;
  return { slow: +x.slowModeSeconds || 0, followers: x.followerOnly ? +x.followerMinDuration || 0 : null, subs: !!x.subscriberOnly,
    emotes: !!(x.emoteOnlyBeam || x.emoteOnlyUnichat), verified: !!x.verifiedEmailRequired };
}

function parseBeam(r){
  if (!r || typeof r !== 'object') return null;
  const d = r.d || {}, t = Date.now();
  switch (r.t){
    case 'messages': return beamMsg(d);
    case 'shown': return d.type === 'event' ? beamEvent(d) : beamMsg(d);
    case 'events': return beamEvent(d);
    case 'deletions': return d.messageId ? { site: 'beam', kind: 'delete', target: String(d.messageId), t } : null;
    // all of someone's messages taken down (their full sender id: ALL's userId)
    case 'bulk_deletion': return d.senderFullSenderId ? { site: 'beam', kind: 'clear', userId: String(d.senderFullSenderId), t } : null;
    // the chat cleared: all of it ('*'), or only what came from one of the streamer's other sites (left: those lines stay)
    case 'clear': return d.source === '*' ? { site: 'beam', kind: 'clearall', t } : null;
    case 'moderation': {
      if (d.type === 'ban') return d.bannedFullSenderId ? { site: 'beam', kind: 'clear', userId: String(d.bannedFullSenderId), t, until: 0 } : null;
      if (d.type === 'mute') return d.mutedFullSenderId ? { site: 'beam', kind: 'clear', userId: String(d.mutedFullSenderId), t, until: Date.parse(d.expiresAt) || 0 } : null;
      return null;
    }
    case 'held_item': return beamHeld(d);
    case 'held': return beamHeldNews(d);
    case 'settings': case 'room_settings': { const modes = beamRoomModes(d.payload); return modes ? { site: 'beam', kind: 'modes', t, modes } : null; }
    case 'dynamic_pins': {
      if (d.type === 'dynamic_unpin') return { site: 'beam', kind: 'unpin', t };
      // (a pin's payload: { id, messageId, message, expiresAtMs }; one without its message can't be shown)
      const p = d.payload || {}, msg = d.type === 'dynamic_pin' && beamMsg(p.message);
      return msg ? { site: 'beam', kind: 'pin', id: msg.id, msg, t } : null;
    }
    default: return null;
  }
}

// What chat/feed-parse.js asks a site's reader (sites/twitch/feed.js says what each is). Its tap's kinds are its events'
// names, with what each one is after a ':' (messages:beam, messages:relay, events:follow, moderation:ban)
const beamFeed = {
  parse: parseBeam,
  known: { 'messages:beam': 'a message', 'messages:relay': 'a message from the streamer’s chat on another site (Beam relays them)',
    deletions: 'a message deleted', bulk_deletion: 'all of someone’s messages taken down', clear: 'the chat cleared',
    'moderation:ban': 'a ban (their messages go)', 'moderation:mute': 'a timeout (their messages go)', settings: 'the chat’s modes (above the box)', room_settings: 'the chat’s modes (told by their shape)',
    'events:follow': 'a follow', 'events:subscribe': 'a sub', 'events:gift_subscription': 'gifted subs', 'events:ember_tip': 'embers sent',
    'events:tip': 'a tip', 'events:raid': 'a raid coming in', 'events:host': 'a host', 'events:point_redemption': 'a reward redeemed',
    'events:milestone': 'a milestone', 'events:watch_milestone': 'a watch-time milestone', 'dynamic_pins:dynamic_pin': 'a pin', 'dynamic_pins:dynamic_unpin': 'a pin taken down',
    'held:message_held': 'a message held for moderators (its held list asked again)', 'held:message_approved': 'a held message approved', 'held:message_rejected': 'a held message rejected' },
  ignored: { init: 'the connection opening', presence: 'who’s in the chat', standing: 'your own standing in the chat', cosmetics: 'name colours and looks (its own)',
    'events:started_watching': 'someone starting to watch', 'events:stopped_watching': 'someone stopping watching', 'moderation:unban': 'a ban lifted (nothing to show)',
    held_outcome: 'your own held message let through or not', app_delivery_failed: 'your own message not delivered to an app',
    'messages:whisper': 'a whisper (a private message)', keepalive: 'the connection’s own', reconnect: 'the connection’s own' },
  // (its moderation's other kinds, VIPs added or taken, and its polls: Beam's own panels)
  ignoredMore: kind => (/^moderation:/.test(kind) ? 'a moderator change (VIPs and the like)' : /^polls(:|$)/.test(kind) ? 'a poll (Beam’s own panel)' : ''),
  kindOf: null,
  beamParts, beamMsg, beamEvent, beamHeld, beamRoomModes, relaySiteOf
};

export { beamFeed };
