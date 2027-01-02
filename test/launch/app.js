// Shared by the launch tests: starts the real desktop app with its own temporary data folder, and with
// Kick, Twitch and YouTube replaced by small stand-in pages (a player with a <video>, a chat with a few
// messages), so the tests need no network or logins.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, playwright, killApp, tempDir } = require('../helpers');
const SmvSites = require('../../src/shared/sites.js');

function electronPath() {
  if (process.env.ELECTRON_PATH) return process.env.ELECTRON_PATH;
  try { return require('electron'); } catch {
    throw new Error('The app engine is not installed. Run "npm install" first.');
  }
}

// opts.storage: localStorage values to start with (the page is reloaded once with them).
// opts.data: the data folder of an earlier launch, to start the app again with what it saved. A folder made here is
// removed when the test file's process exits, once the app is closed (a later launch may still start from it).
// opts.hidden: invisible windows that never take focus, or not, whatever the command (see test/helpers.js).
// --use-mock-keychain: what the app encrypts (cookies, the Pear Drops pairing) uses a stand-in keychain, so a Mac
// never asks for the developer's Keychain password. Other systems ignore it.
async function launchApp(opts = {}) {
  const data = opts.data || tempDir('test');
  fs.mkdirSync(path.join(data, 'Stream Multiview'), { recursive: true });
  fs.writeFileSync(path.join(data, 'Stream Multiview', 'updates.json'), JSON.stringify({ auto: false }));
  const env = { ...process.env, SMV_DEV_DATA: data, SMV_UPDATE_API: 'http://127.0.0.1:9', ELECTRON_ENABLE_LOGGING: '0' };
  delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try { app = await playwright()._electron.launch({ executablePath: electronPath(), args: ['--no-sandbox', '--use-mock-keychain', ROOT, ...(opts.args || [])], env, timeout: 60000, hidden: opts.hidden }); }
  catch (e) { return retry(e); }
  const proc = app.process();
  const output = [];                           // the app's last messages, to say why a start failed
  for (const s of [proc.stdout, proc.stderr]) s?.on('data', d => { output.push(String(d)); if (output.length > 40) output.shift(); });
  try {
    await app.evaluate(({ app: eapp, session }, { partitions, hosts }) => {
      // Kick's and Twitch's players: an Amazon IVS player in a React ref on the <video> (as in-site/quality.js finds it),
      // capped at 720p as Kick caps it. It plays its cap; a test reads it (window.__ivs) or resets it, as a reload does.
      const player = '<!doctype html><title>player</title><body style="margin:0;background:#000"><video id="v" muted playsinline style="width:100%;height:100%"></video><script>'
        + 'const qs = [[1080, "1080p60"], [720, "720p60"], [480, "480p"], [360, "360p"], [160, "160p"]].map(([height, name]) => ({ name, height }));'
        + 'let cap = qs[1]; const ivs = window.__ivs = { getQualities: () => qs, getQuality: () => cap, setAutoMaxQuality: q => { cap = q; ivs.caps.push(q.name); },'
        + 'isAutoQualityMode: () => true, setAutoQualityMode() {}, caps: [], reset() { cap = qs[1]; delete ivs.__kmvCap; } };'
        + 'document.getElementById("v").__reactFiber$test = { memoizedState: { memoizedState: { current: ivs }, next: null }, return: null };'
        + '</script></body>';
      // YouTube's watch page: its player keeps its own volume (0-100) and mute, and sets the <video> from them,
      // levelled down to half (YouTube's loudness levelling), so the video's volume never equals the player's.
      // Its hidden like button flips on a click (counted in __likes), and the page is signed in when the
      // session has YouTube's SAPISID cookie. The player says it's playing (state 1) unless a test sets p.state.
      const ytWatch = '<!doctype html><title>player</title><body style="margin:0;background:#000"><div id="movie_player"><video id="v" playsinline style="width:100%;height:100%"></video></div>'
        + '<ytd-watch-metadata hidden><like-button-view-model><button aria-pressed="false"></button></like-button-view-model></ytd-watch-metadata><script>'
        + 'const p = document.getElementById("movie_player"), v = document.getElementById("v"); let vol = 100, m = false;'
        + 'const show = () => { v.volume = vol / 200; v.muted = m; };'
        + 'p.setVolume = x => { vol = Math.max(0, Math.min(100, Math.round(x))); show(); }; p.getVolume = () => vol;'
        + 'p.mute = () => { m = true; show(); }; p.unMute = () => { m = false; show(); }; p.isMuted = () => m; show();'
        + 'p.getPlayerState = () => p.state ?? 1;'
        // its quality: what it has, and the one asked for (setPlaybackQualityRange), 'auto' until then (it plays 720p)
        + 'p.getAvailableQualityLevels = () => ["hd1080", "hd720", "large", "medium", "small", "tiny", "auto"]; p.q = "auto";'
        + 'p.setPlaybackQualityRange = a => { p.q = a; }; p.getPlaybackQuality = () => p.q === "auto" ? "hd720" : p.q;'
        + 'const lb = document.querySelector("like-button-view-model button"); window.__likes = 0;'
        + 'lb.onclick = () => { window.__likes++; lb.setAttribute("aria-pressed", String(lb.getAttribute("aria-pressed") !== "true")); };'
        + 'window.ytcfg = { get: k => k === "LOGGED_IN" ? /(^|; )SAPISID=/.test(document.cookie) : undefined };'
        + '</script></body>';
      // Rumble's player: it waits for a real press to start (its <video> never loads here), counted in __presses, and
      // asks its cookie question (a Ketch banner's Reject All, its presses in __rejected)
      const rumblePlayer = '<!doctype html><title>player</title><body style="margin:0;background:#000"><video id="v" muted playsinline style="width:100%;height:100%"></video>'
        + '<button aria-label="Reject All" class="ketch-relative" style="position:fixed;left:0;bottom:0">Reject All</button><script>'
        + 'window.__presses = 0; window.__rejected = 0; addEventListener("mousedown", e => { if (e.isTrusted) window.__presses++; });'
        + 'document.querySelector("button").onclick = () => { window.__rejected++; };'
        + '</script></body>';
      // Twitch's player for a channel named "gated": its content gate for labels your Twitch preferences limit, over the
      // video, with Watch Anyway (its presses in __acks), which (as Twitch's) doesn't take the gate away. showMature=false
      // in its address leaves the gate out. A picture that takes 15 s keeps it loading meanwhile (__loaded once it has).
      const gatedPlayer = player.replace('</body>', '<script>window.__acks = 0; addEventListener("load", () => { window.__loaded = true; });'
        + 'if (!/[?&]showMature=false(&|$)/.test(location.search)) { const g = document.createElement("div"); g.dataset.aTarget = "content-classification-gate-overlay";'
        + 'g.style.cssText = "position:fixed;inset:0;background:#18181b;display:grid;place-items:center";'
        + 'g.innerHTML = \'<button data-a-target="content-classification-gate-overlay-watch-anyway-button"><div>Watch Anyway</div></button>\';'
        + 'g.querySelector("button").onclick = () => { window.__acks++; }; document.body.append(g); }'
        + '</script><img src="https://player.twitch.tv/slow.png" alt=""></body>');
      const chat = '<!doctype html><title>chat</title><body><div id="chat"><div class="row"><b>regular</b>: <span>evening all</span></div></div></body>';
      const page = html => new Response(html, { headers: { 'content-type': 'text/html' } });
      const fake = s => {
        try {
          s.protocol.handle('https', req => {
            const u = req.url;
            if (/rumble\.com\/embed\//.test(u)) return page(rumblePlayer);
            if (/^https:\/\/player\.twitch\.tv\/slow\.png$/.test(u)) return new Promise(r => setTimeout(() => r(new Response('', { status: 404 })), 15000));
            if (/^https:\/\/player\.twitch\.tv\/\?(.*&)?channel=gated(&|$)/.test(u)) return page(gatedPlayer);
            if (/player\.kick\.com|player\.twitch\.tv|youtube\.com\/embed/.test(u)) return page(player);
            if (/\/popout\/|live_chat|\/chat\?|rumble\.com\/chat\/popup\//.test(u)) return page(chat);
            if (/^https:\/\/www\.youtube\.com\/watch\?/.test(u)) return page(ytWatch);
            // Kick's polls: what was sent is kept in __polls; the answer is __pollAnswer ({ status, body }), or Kick's OK
            if (/^https:\/\/kick\.com\/api\/v2\/channels\/[^/]+\/polls$/.test(u)) return req.text().then(body => {
              (globalThis.__polls = globalThis.__polls || []).push({ url: u, method: req.method, auth: req.headers.get('authorization'), type: req.headers.get('content-type'), body });
              const a = globalThis.__pollAnswer || { status: 200, body: { status: { error: false, code: 200, message: 'OK' }, data: {} } };
              return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
            });
            // Kick's other API requests (/prediction, /clip): a test sets the answers in __kickApi ({ 'METHOD url': { status, body } })
            // and finds what was asked in __kickCalls. web.kick.com (the clips) answers kick.com's pages as Kick does: across
            // sites, with the login.
            const cors = /^https:\/\/web\.kick\.com\//.test(u) ? { 'access-control-allow-origin': 'https://kick.com', 'access-control-allow-credentials': 'true',
              'access-control-allow-headers': 'accept, authorization, content-type, x-app-platform', 'access-control-allow-methods': 'GET, POST, PATCH' } : null;
            if (cors && req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
            const answer = (globalThis.__kickApi || {})[req.method + ' ' + u];
            if (answer || cors) return req.text().then(body => {
              (globalThis.__kickCalls = globalThis.__kickCalls || []).push({ key: req.method + ' ' + u, auth: req.headers.get('authorization'),
                xsrf: req.headers.get('x-xsrf-token'), body: body ? JSON.parse(body) : null });
              const a = answer || { status: 404, body: { message: 'Not Found' } };
              return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json', ...cors } });
            });
            // (every site's own pages: an empty page, so no test reaches a real site)
            if (new RegExp(hosts).test(u)) return page('<!doctype html><title>site</title>');
            return new Response('', { status: 404 });
          });
        } catch {}
      };
      partitions.forEach(p => fake(session.fromPartition(p)));
      eapp.on('session-created', fake);
      globalThis.__fake = fake;
    }, { partitions: SmvSites.SITES.map(s => s.partition),
      hosts: `^https://(www\\.)?(${SmvSites.SITES.flatMap(s => s.hosts).map(h => h.replace(/\./g, '\\.')).join('|')})/` });
    // Opening a channel asks its site whether it exists: here the answer is 'unknown' (which opens it) unless a test
    // sets globalThis.__exists[channel]. opts.realExists keeps the app's own check (with a stand-in site).
    if (!opts.realExists) await stubExists(app);
    const win = await mainWindow(app);
    const errors = [];
    win.on('pageerror', e => errors.push(e.message));
    win.setDefaultTimeout(15000);   // a failed step fails its test instead of waiting forever
    await win.waitForSelector('#loginBtn:not([hidden])');
    // Rumble starts off now (Settings › Sites): these tests are of the app with the four older sites on, unless a test's
    // storage says otherwise. Switched on as a change from the other window would be (no reload), or with its storage.
    const SITES_ON = { 'kickMultiview.sitesOn': { rumble: true } };
    if (opts.storage) {
      await win.evaluate(s => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }, { ...SITES_ON, ...opts.storage });
      await win.reload();
      await win.waitForSelector('#loginBtn:not([hidden])');
    } else await win.evaluate(([k, v]) => { localStorage.setItem(k, v); dispatchEvent(new StorageEvent('storage', { key: k, newValue: v })); },
      ['kickMultiview.sitesOn', JSON.stringify(SITES_ON['kickMultiview.sitesOn'])]);
    return {
      app, win, data, errors,
      async close() {
        const closed = app.close().then(() => true, () => false);
        if (!(await Promise.race([closed, new Promise(r => setTimeout(() => r(false), 10000))]))) killApp(proc);
        await appGone(proc);   // so starting it again with the same data folder doesn't find this copy still there
      }
    };
  } catch (e) {
    const exited = proc.exitCode !== null || proc.signalCode !== null;
    killApp(proc);             // a failed start must not leave the app running (the test file would never end)
    await appGone(proc);
    if (e && typeof e.message === 'string') e.message += `\n  (the app ${exited ? `had exited: code ${proc.exitCode}, signal ${proc.signalCode}` : 'was still running'})`
      + (output.length ? '\n  its last output:\n' + output.join('').split('\n').slice(-25).map(l => '    ' + l).join('\n') : '');
    return retry(e);
  }
  // A start can fail for reasons outside the app: on CI, Playwright's hold on the app's main process sometimes
  // breaks right after launch ("Execution context was destroyed"), and a copy closed just before can still be
  // exiting. Try once more; a second failure is real.
  async function retry(e) {
    if (opts.retried) throw e;
    console.log('# The app failed to start, trying once more: ' + String(e && e.message || e).split('\n').map(l => l.trim()).filter(Boolean).join('\n# '));
    await new Promise(r => setTimeout(r, 1000));
    return launchApp({ ...opts, data, retried: true });
  }
}

// Wait until the app and its helper processes have exited; whatever is left after 5 s is killed.
async function appGone(proc) {
  const alive = () => {
    if (process.platform === 'win32') return proc.exitCode === null && proc.signalCode === null;
    try { process.kill(-proc.pid, 0); return true; } catch { return false; }
  };
  for (let i = 0; i < 50 && alive(); i++) await new Promise(r => setTimeout(r, 100));
  if (alive()) killApp(proc);
}


// The app's main window (the app also has hidden helper windows).
async function mainWindow(app) {
  await app.firstWindow();
  for (let i = 0; i < 100; i++) {
    const w = app.windows().find(p => /index\.html(?!.*role=streams)/.test(p.url()));
    if (w) return w;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('The main window did not open');
}

// Run a function inside a window's web view (its stream player or chat page). The window is found by its title.
function inView(win, title, kind, fn, arg) {
  return win.evaluate(([title, kind, src, arg]) => {
    const w = [...document.querySelectorAll('#stage .win.' + kind)].find(e => e.querySelector('.title').textContent.toLowerCase() === title.toLowerCase());
    return w.querySelector('webview').executeJavaScript(`(${src})(${JSON.stringify(arg)})`);
  }, [title, kind, fn.toString(), arg]);
}
// Wait until a window's web view has loaded a page whose address matches.
function viewLoaded(win, title, kind, re) {
  return win.waitForFunction(([title, kind, re]) => {
    const w = [...document.querySelectorAll('#stage .win.' + kind)].find(e => e.querySelector('.title').textContent.toLowerCase() === title.toLowerCase());
    const v = w && w.querySelector('webview');
    try { return !!v && new RegExp(re).test(v.getURL()); } catch { return false; }
  }, [title, kind, re.source]);
}
// A Playwright selector for a window by its title.
// A channel's name, in any capitals: the app shows the site's display name once a live check has seen it
// ("Charlie" for tw:charlie, as the real Twitch says).
const nameIs = name => `:text-matches("^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&')}$", "i")`;
const winSel = (title, kind = 'stream') => `#stage .win.${kind}:has(.title${nameIs(title)})`;

// Opening a channel asks its site whether it exists: in the tests the answer is 'unknown' (which opens it) unless a
// test sets globalThis.__exists[channel]. For the tests that start the app themselves.
function stubExists(app) {
  return app.evaluate(({ ipcMain }) => {
    globalThis.__exists = {}; globalThis.__existsAsked = [];
    ipcMain.removeHandler('channel:exists');
    ipcMain.handle('channel:exists', (_e, ch) => { globalThis.__existsAsked.push(ch); return globalThis.__exists[ch] || 'unknown'; });
  });
}

// Opens a channel name or link from the Channels box, as typing it there and pressing Open does (optionally with
// Stream + chat / Stream only / Chat only), and closes the panel again.
async function openChannel(win, link, mode) {
  if (!(await win.isVisible('#savedPanel'))) await win.click('#savedBtn');
  if (mode) await win.selectOption('#mode', mode);
  await win.fill('#savedInput', link);
  await win.click('#spOpen');
  // opened (after asking the site), or said why not
  await win.waitForFunction(() => !document.querySelector('#savedInput').value || !document.querySelector('#spErr').hidden);
  const err = await win.$eval('#spErr', e => e.hidden ? '' : e.textContent);
  if (err) throw new Error(`Opening ${link} failed: ${err}`);
  await win.click('#savedBtn');
}
// What the Channels box opens from now on
async function setMode(win, mode) {
  if (!(await win.isVisible('#savedPanel'))) await win.click('#savedBtn');
  await win.selectOption('#mode', mode);
  await win.click('#savedBtn');
}
// Types something into the Channels box and presses Enter (e.g. something that isn't a channel)
async function typeChannel(win, text) {
  if (!(await win.isVisible('#savedPanel'))) await win.click('#savedBtn');
  await win.fill('#savedInput', text);
  await win.press('#savedInput', 'Enter');
}

// What the app keeps in its database (src/main/db.js) in a data folder, read as it is now (the app can be running):
// saved(data).get('follows'), saved(data).profiles(). null for a database that isn't there (yet).
function saved(data) {
  const read = fn => {
    const file = path.join(data, 'Stream Multiview', 'stream-multiview.db');
    if (!fs.existsSync(file)) return null;
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(file, { readOnly: true });
    try { return fn(db); } catch { return null; } finally { db.close(); }
  };
  return {
    get: key => read(db => { const r = db.prepare('SELECT value FROM state WHERE key = ?').get(key); return r ? JSON.parse(r.value) : null; }),
    profiles: () => read(db => ({ ch: Object.fromEntries(db.prepare('SELECT ch, data FROM profiles').all().map(r => [r.ch, JSON.parse(r.data)])),
      meta: Object.fromEntries(db.prepare('SELECT ch, data FROM notes').all().map(r => [r.ch, JSON.parse(r.data)])) }))
  };
}

// Streams watched logged out on every site ("Watch signed in" off, as saved since it's on by default): for tests of
// the players' own storage
const SIGNED_OUT = { 'kickMultiview.watchSignedIn': { kick: false, twitch: false, youtube: false, rumble: false, v: 2 } };

module.exports = { SIGNED_OUT, nameIs, launchApp, stubExists, mainWindow, inView, viewLoaded, winSel, assert, openChannel, setMode, typeChannel, saved };
