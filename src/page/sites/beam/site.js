import { Site } from '../adapter.js';
import { beamFeed } from './feed.js';
import { beamHeldDecide, beamModes, beamPins, beamShown, beamSignedOut, beamTap } from './in-site/feed.js';

// Beam, as the rest of the page sees it (the same shape as kick/site.js, which says more).
// Its channel ids are "bm:<name>" (beamstream.gg/<name>), "bm:<uuid>" for a channel without a name of its own
// (beamstream.gg/<uuid>), and "bm:g:<uuid>" for an older one at beamstreamgg/<uuid> (its addresses write it
// beamstreamgg%2F<uuid>: Beam's own links do, and its API only takes it that way). A channel's player is
// beamstream.gg/<channel>/embed, its chat beamstream.gg/<channel>/chat; the app's main process asks its API
// (src/main/sites/beam/).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// its address's part: a name or uuid, or beamstreamgg%2F<uuid> for "bm:g:<uuid>"
const slugOf = ch => (ch.startsWith('bm:g:') ? 'beamstreamgg%2F' + ch.slice(5) : ch.slice(3));
const bare = ch => ch.replace(/^bm:(g:)?/, '');
// a channel known by its uuid (either kind): its name only comes from Beam
const byUuid = ch => UUID.test(bare(ch));
// Its own pages that aren't channels (the first part of their address)
const APP_PAGES = new Set(['store', 'studio', 'login', 'join', 'channel', 'moderator', 'desktop', 'ember-checkout', 'giveaway', 'what-is-beam', 'about',
  'pricing', 'badges', 'legal', 'privacy', 'terms', 'ai', 'press', 'dmca', 'moderate', 'oauth', 'embers', 'premium', 'invite', 'apps', 'delete-data',
  'delete-account', 'screensaver', 'screensaver2', 'feature-demo', 'interaction-preview', 'support', 'roadmap', 'settings', 'app-stream',
  'app-screen-stream', 'code', 'whispers', 'checkout-return', 'oauth-return', 'paypal-return', 'app-return', 'web-return', 'stripe-return',
  'extension-privacy', 'desktop-privacy', 'ko', 'defiant', 'logos', 'half', 'quarter', 'clip', 'game', 'category',
  'api', 'assets', 'icons', 'i18n']);   // (and its files' folders)
// A channel's own pages after its name: its chat (chat only), its player, its profile and videos
const CHANNEL_PAGES = ['chat', 'obs-chat', 'embed', 'profile', 'videos'];
// A link's path parts -> { channel, only } for one of its channels' pages, or null
function fromParts(parts){
  let p = parts.map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  if (/^beamstreamgg\//i.test(p[0] || '')) p = [...p[0].split('/'), ...p.slice(1)];   // (beamstreamgg%2F<uuid>: one part)
  let ch, rest;
  if (/^beamstreamgg$/i.test(p[0] || '')){
    if (!UUID.test(p[1] || '')) return null;
    ch = 'bm:g:' + p[1].toLowerCase(); rest = p.slice(2);
  } else {
    const name = (p[0] || '').replace(/^@/, '');
    if (!name || APP_PAGES.has(name.toLowerCase()) || !(UUID.test(name) || /^[A-Za-z0-9_]{1,40}$/.test(name))) return null;
    ch = 'bm:' + name.toLowerCase(); rest = p.slice(1);
  }
  const page = (rest[0] || '').toLowerCase();
  if (page && !CHANNEL_PAGES.includes(page)) return null;
  return { channel: ch, only: page === 'chat' || page === 'obs-chat' ? 'chat' : null };
}

const beam = new Site({   // (what each slot is for, and its default: sites/adapter.js)
  id: 'beam',
  mentions: true,        // mention alerts read its chat's connection (your name, Settings › Mentions)
  screenMentions: false, // (only from its connection)
  mentionEnd: '\\b',     // its names are letters, numbers and _
  threadedReplies: false,   // (ALL replies with an @)
  spamAlerts: true,      // spam alerts read its chat
  flagged: true,         // Settings › Flagged: messages held for its moderators (alerts/flagged.js)
  // its held messages (held for review, with the reason it gives), approved or rejected by its own request (inSite's
  // heldDecide); one approved comes again as a new message
  held: { by: '', expires: false, yours: false, reposts: true, allow: 'Approve', deny: 'Reject', denied: 'rejected' },
  // its broadcaster: their name is the channel's (a channel known by its uuid: the line's "owner" badge says so)
  isHost: (ch, name) => !!name && !byUuid(ch) && String(name).toLowerCase() === bare(ch),
  feedReaders: true,     // the alerts, chat over the stream and counts read its chat's connection (chat/chat-feed.js)
  pasteHints: ['<code>beamstream.gg/nightowl</code> or <code>bm:nightowl</code>: a Beam channel'],
  offlineChat: true,     // (its chat is the channel's, there while it's offline)
  following: true,       // a profile says whether you follow them (with your login: its followed channels)
  pastStreams: true,     // a profile's history has its past broadcasts too (its /channel/<number>/videos)
  chatMax: 500,
  feed: beamFeed,        // its chat's data as ALL's messages (feed.js; chat/feed-parse.js)
  // The scripts that run inside its chat page, its parts of them (see kick/site.js's inSite): in-site/feed.js
  inSite: {
    tap: beamTap, pins: beamPins, shown: beamShown, modes: beamModes, signedOut: beamSignedOut, heldDecide: beamHeldDecide,
    // its emote card: Beam's own emotes (the streamers' uploads); the ones from the streamer's other chats come through
    // its picture proxy, shown but not called Beam's
    emote: { look: ['#0196dc', '#0b1f33', 'Beam emote'], find: (img, u) => (u.hostname === 'content.beamstream.gg' && /^\/emotes\//.test(u.pathname) ? { big: u.href } : null),
      host: null, path: null, pics: '(content|img-proxy)\\.beamstream\\.gg\\/' }
  },
  // its chat box (an editor: a contenteditable textbox whose empty text is its data-placeholder, "Chat...")
  chatBox: { box: '[role="textbox"][contenteditable="true"][data-placeholder]', hint: '[role="textbox"][contenteditable="true"][data-placeholder]',
    attrs: ['data-placeholder'], says: '^chat\\.{0,3}…?$' },
  // How in-site/send.js sends in its chat: Enter in its box (the button by it is its emote picker, not send)
  send: { button: null, inner: null, waitEnabled: false, realPress: false },
  // its chat's message list: the biggest box that scrolls (its class names change with each of its builds)
  chatScroll: { list: null, resume: null },
  // A name in ALL: Beam's names have the colour its line gives (when it sends one), else ALL picks one
  nameStyle: m => (/^#[0-9a-f]{6}$/i.test(m.color || '') ? { color: m.color } : null),
  // your username there: its chat names people "@name"; its login says whose (its own channel, main process)
  me: { setting: 'myBeam', valid: /^[A-Za-z0-9_]{2,40}$/, at: true, named: true, word: 'username' },
  colors: { dot: '#0196dc', brand: '#0196dc' },
  idFor: name => 'bm:' + name.replace(/^@/, '').toLowerCase(),
  // "bm:name", "beam:name" (also a uuid, or beamstreamgg/<uuid>)
  fromText(raw){
    const m = raw.match(/^(?:bm|beam)\s*:\s*@?(.+)$/i);
    if (!m) return undefined;
    const r = fromParts(m[1].trim().split('/'));
    return r ? { channel: r.channel, only: null } : undefined;
  },
  handle: bare,
  // until Beam says its name: a named channel's is its name; one known by its uuid is "Beam channel"
  label: ch => (byUuid(ch) ? 'Beam channel' : bare(ch)),
  namedBySite: byUuid,
  // beside its name in a list: a channel known by its uuid by the start of it, else its name
  idText: ch => (byUuid(ch) ? 'Channel · ' + bare(ch).slice(0, 8) : bare(ch)),
  fromUrl(host, parts){
    if (host !== 'beamstream.gg' && !host.endsWith('.beamstream.gg')) return undefined;
    if (host !== 'beamstream.gg') return null;   // (its other hosts: pictures, games, developers)
    return fromParts(parts);
  },
  // its player page plays the channel's live stream by itself (with sound where it may: Beam mutes it only when the
  // browser won't let it play with sound)
  streamUrl: ch => `https://beamstream.gg/${slugOf(ch)}/embed`,
  chatUrl: ch => `https://beamstream.gg/${slugOf(ch)}/chat`,
  pageUrl: (ch, kind) => (kind === 'chat' ? beam.chatUrl(ch) : `https://beamstream.gg/${slugOf(ch)}`),
  profileUrl: ch => `https://beamstream.gg/${slugOf(ch)}`,
  // A raid: its player or chat going on to another channel's (its address)
  raidTarget(kind, u){
    if (u.hostname !== 'beamstream.gg') return null;
    const parts = u.pathname.split('/').filter(Boolean), r = fromParts(parts), page = (parts[parts.length - 1] || '').toLowerCase();
    return r && page === (kind === 'stream' ? 'embed' : 'chat') ? r.channel : null;
  }
});

export { beam };
