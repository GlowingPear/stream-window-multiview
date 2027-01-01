import { Site } from '../adapter.js';
import { veloraFeed } from './feed.js';
import { veloraConsent, veloraModAction, veloraShown, veloraSignedOut, veloraTap } from './in-site/feed.js';

// Velora, as the rest of the page sees it (the same shape as kick/site.js, which says more). Its channel ids are
// "ve:name" (www.velora.tv/<name>; its names are any case there, and its addresses find them in any case).
// Its player-only page (velora.tv/embed/<name>) only plays for a channel that has turned embedding on, which few have,
// so its stream window is the channel's own page trimmed to its player (playerCss). Its chat window is its chat's
// pop-out (velora.tv/dashboard/stream/popout), which needs your Velora login: signed out it sends you to its sign-in.

// velora.tv/<name> pages that aren't a channel
const NOT_CHANNELS = new Set(['admin', 'about', 'api', 'auth', 'browse', 'categories', 'category', 'clips', 'clip', 'cookies', 'dashboard', 'dmca', 'embed',
  'explore', 'following', 'guidelines', 'help', 'journal', 'journals', 'live', 'login', 'logout', 'messages', 'notifications', 'overlay', 'people', 'privacy',
  'purchases', 'refundpolicy', 'register', 'search', 'sessions', 'settings', 'signup', 'support', 'team', 'teams', 'terms', 'tools', 'vods']);
const veloraName = s => (/^[A-Za-z0-9_.-]{1,40}$/.test(s || '') && !NOT_CHANNELS.has(String(s).toLowerCase()) ? String(s).toLowerCase() : null);
const WWW = 'https://www.velora.tv/';

// Its channel page trimmed to its player (its [data-player-card]: the player, its controls, and its own "Before you
// watch" card for a stream its streamer marked as mature, which remembers your "I understand" for that channel): the
// rest of the page hidden, the player filling the window. Its page's containers move the player with transforms, which
// would keep a fixed player inside them: taken off around it
const VE_CSS = `
html, body { overflow: hidden !important; background: #000 !important; }
body { visibility: hidden !important; }
*:has([data-player-card]) { transform: none !important; filter: none !important; backdrop-filter: none !important; contain: none !important; will-change: auto !important; }
[data-player-card] { visibility: visible !important; position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
  max-width: none !important; max-height: none !important; margin: 0 !important; z-index: 2147483647 !important; border: 0 !important; border-radius: 0 !important; background: #000 !important; }
[data-player-card] .aspect-video { aspect-ratio: auto !important; height: 100% !important; }`;
// ... and its player told the window's size changed, as it loads (it sizes its picture then)
const VE_FIT_JS = `(function(){ [0, 300, 1000, 2500, 5000].forEach(t => setTimeout(() => window.dispatchEvent(new Event('resize')), t)); return true; })()`;

const velora = new Site({   // (what each slot is for, and its default: sites/adapter.js)
  id: 'velora',
  mentions: true,        // mention alerts read its chat's connection (your name, Settings › Mentions)
  screenMentions: false, // (only from its connection)
  // its names can have - and . in them ("@pip" isn't "@pip-x"; "@pip." is)
  mentionEnd: '(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}_])',
  threadedReplies: false,   // (ALL replies with an @)
  timeoutCmd: null, banCmd: null, modRequest: null,   // (ALL's mod actions are its chat page's own: inSite.modAction)
  deleteMods: false,
  spamAlerts: true,      // spam alerts read its chat
  isHost: (ch, name) => !!name && String(name).toLowerCase() === velora.handle(ch),
  flagged: false,
  feedReaders: true,     // the alerts, chat over the stream and counts read its chat's connection (chat/chat-feed.js)
  emoteLists: true,      // the app asks it for a channel's emotes (new emotes glow: src/main/sites/velora/)
  pageCommands: false,
  held: null,
  pasteHints: ['<code>velora.tv/nightowl</code> or <code>ve:nightowl</code>: a Velora stream and chat'],
  following: true,       // a profile says whether you follow them (with your login)
  roundsFollowers: false,
  offlineChat: true,
  liveVideo: false,
  videoId: () => null,
  chatMax: 500,
  // ALL's emote picker: the channel's emotes and Velora's, sent as their words
  emotes: { none: null, paste: null },
  feed: veloraFeed,   // its chat's data as ALL's messages (feed.js; chat/feed-parse.js)
  chat: { ownIcons: false, globalBadges: false, look: false, shared: false, modByLater: false, hypeTrains: false, modesAgain: false },
  // The scripts that run inside its chat page, its parts of them (see kick/site.js's inSite): in-site/feed.js
  inSite: {
    tap: veloraTap, pins: null, shown: veloraShown, badges: null, modes: null,   // (its badges come with their pictures)
    icons: null, look: null, room: null, hypeTrain: null, channels: null, commands: null,
    reply: null, replyAt: null, replyPress: null, heldCard: null, signedOut: veloraSignedOut, modAction: veloraModAction,
    emote: { look: ['#e2af00', '#1a1204', 'Velora emote'],
      find: (img, u) => (u.hostname === 'assets.velora.tv' && /^\/emotes\//.test(u.pathname) ? { big: u.href.replace(/\/(28|56)\.webp$/, '/112.webp') } : null),
      host: null, path: null, pics: 'assets\\.velora\\.tv\\/emotes\\/' }   // (host: its emotes are words, not read in a message's text)
  },
  // Its cookie question, answered "No tracking" in its stream and chat pages (in-site/feed.js veloraConsent)
  cookieJs: `(${veloraConsent})()`,
  // How in-site/send.js sends in its chat (see kick/site.js's send): its send button, off until it has seen the text
  send: { button: 'button[aria-label="Send message"]', inner: null, waitEnabled: true, realPress: false },
  likes: null,
  chatCommands: [],
  liveCommands: null,
  // A name in ALL (see kick/site.js): Velora shows the colour each account picks
  nameStyle: m => (/^#[0-9a-f]{6}$/i.test(m.color || '') ? { color: m.color } : null),
  quality: null,         // (its player isn't hls.js: most streams come over its own MoQ player)
  // your username: its chat names people "@name"; its login says whose it is
  me: { setting: 'myVelora', valid: /^[A-Za-z0-9_.-]{2,40}$/, at: true, named: true, word: 'username' },
  login: { fromPages: false, firefox: false, unfollow: false },
  colors: { dot: '#e2af00', brand: '#e2af00' },   // (its logo's gold)
  shoutouts: null,
  idFor: name => 've:' + name.replace(/^@/, '').toLowerCase(),
  // "ve:name", "velora:name"
  fromText(raw){ const m = raw.match(/^(?:ve|velora)\s*:\s*@?([A-Za-z0-9_.-]{1,40})$/i); return m ? { channel: 've:' + m[1].toLowerCase(), only: null } : undefined; },
  handle: ch => ch.slice(3),
  label: ch => ch.slice(3),
  // A link: its channel page (velora.tv/<name>), its player (embed/<name>), its embedded chat (embed/<name>/chat) and
  // its chat's pop-out (dashboard/stream/popout?channel=<name>); its other pages aren't a channel
  fromUrl(host, parts, u){
    if (host !== 'velora.tv' && !host.endsWith('.velora.tv')) return undefined;
    const to = (name, only = null) => { const n = veloraName(name); return n ? { channel: 've:' + n, only } : null; };
    if (parts[0] === 'embed' && parts[1] && parts.length <= 3) return parts[2] && parts[2] !== 'chat' ? null : to(parts[1], parts[2] === 'chat' ? 'chat' : null);
    if (parts.join('/') === 'dashboard/stream/popout') return u && u.searchParams.get('channel') ? to(u.searchParams.get('channel'), 'chat') : null;
    return parts.length === 1 ? to(parts[0]) : null;
  },
  streamUrl: ch => WWW + encodeURIComponent(velora.handle(ch)),
  // its chat's pop-out, just the chat (with its layout given, it doesn't use the one you last picked there)
  chatUrl: ch => `${WWW}dashboard/stream/popout?panels=chat&layout=vertical&channel=${encodeURIComponent(velora.handle(ch))}`,
  pageUrl: (ch, kind) => (kind === 'chat' ? velora.chatUrl(ch) : WWW + encodeURIComponent(velora.handle(ch))),
  profileUrl: ch => WWW + encodeURIComponent(velora.handle(ch)),
  modUrl: () => null,
  // Its chat's pop-out in a narrow window: only the chat, edge to edge (its column's padding and width, and the
  // channel's line above the chat, which the window's own bar already says, left out)
  chatCss: `main div.h-screen.max-w-lg { max-width: none !important; padding: 0 !important; }
main div.h-screen.max-w-lg > div:not(:has([data-chat-font-root])) { display: none !important; }
main div.h-screen.max-w-lg > div:has([data-chat-font-root]), [data-chat-font-root] { border-radius: 0 !important; border: 0 !important; }`,
  // its chat's message list (in-site/stick-bottom.js)
  chatScroll: { list: '[data-chat-font-scope]', resume: null },
  support: null,   // (someone supporting the stream: read from its connection, feed.js)
  chatBox: { box: '[aria-label="Chat message input"]', hint: '[aria-label="Chat message input"]', attrs: ['data-placeholder'], says: '^send a message\\.{0,3}$' },
  stuckJs: null,
  startJs: null,         // (its player starts by itself)
  contentGate: null,     // (its "Before you watch" card remembers your answer for the channel by itself)
  playerCss: VE_CSS,
  playerFitJs: VE_FIT_JS,
  // A raid: its page goes on to the raided channel's page (velora.tv/<name>), where its stream window is too
  raidTarget(kind, u){
    const host = u.hostname.replace(/^(www|m)\./, ''), parts = u.pathname.split('/').filter(Boolean);
    if (host !== 'velora.tv' || parts.length !== 1) return null;
    const n = veloraName(parts[0]);
    return n ? 've:' + n : null;
  }
});

export { velora };
