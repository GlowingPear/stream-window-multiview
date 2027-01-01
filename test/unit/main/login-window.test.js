// A site's login window closing by itself once you're signed in there (src/main/login-window.js), with stand-ins for
// the window, its page and its session.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { watchLogin } = require('../../../src/main/login-window');

const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
function fakeWindow() {
  const cookies = new EventEmitter(), wc = new EventEmitter();
  const w = new EventEmitter();
  let destroyed = false;
  Object.assign(wc, { session: { cookies }, ran: [], isDestroyed: () => destroyed,
    executeJavaScript: async js => { wc.ran.push(js); } });
  Object.assign(w, { webContents: wc, closed: 0, isDestroyed: () => destroyed,
    close() { if (destroyed) return; destroyed = true; w.closed++; w.emit('closed'); } });
  return { w, wc, cookies };
}
const OPTS = { every: 10, closeAfter: 5 };

test('a site that signs you in with a page load: it closes once a page loads signed in', async () => {
  const { w, wc } = fakeWindow();
  let signed = false;
  watchLogin(w, { signedIn: async () => signed }, OPTS);
  await tick();
  wc.emit('did-navigate');
  await tick(20);
  assert.equal(w.closed, 0, 'still signed out: it stays');
  signed = true;
  wc.emit('did-navigate');
  await tick(20);
  assert.equal(w.closed, 1);
});

test('a page that signs you in without loading one: its address changing, or its cookie, is enough', async () => {
  for (const how of ['did-navigate-in-page', 'cookie']) {
    const { w, wc, cookies } = fakeWindow();
    let signed = false;
    watchLogin(w, { signedIn: async () => signed }, OPTS);
    await tick();
    signed = true;
    if (how === 'cookie') cookies.emit('changed', {}, { name: 'token', value: 'x' }); else wc.emit(how);
    await tick(20);
    assert.equal(w.closed, 1, how);
    assert.equal(cookies.listenerCount('changed'), 0, `${how}: it stops listening to the cookies once closed`);
  }
});

test('a login kept in the page\'s storage: read from the login window\'s own page every second, not with signedIn', async () => {
  const { w, wc } = fakeWindow();
  let stored = false, signedInAsked = 0, pages = [];
  watchLogin(w, { signedIn: async () => { signedInAsked++; return false; }, signedInIn: async page => { pages.push(page); return stored; } }, OPTS);
  await tick(35);
  assert.equal(w.closed, 0);
  assert.equal(signedInAsked, 1, 'signedIn only says how it opened');
  assert.ok(pages.length >= 2 && pages.every(p => p === wc), 'asked of its page, again and again');
  stored = true;
  await tick(30);
  assert.equal(w.closed, 1);
  const n = pages.length;
  await tick(30);
  assert.equal(pages.length, n, 'closed: no more asking');
});

test('opened signed in already (or it couldn\'t tell): it never closes by itself', async () => {
  for (const signedIn of [async () => true, async () => { throw new Error('no answer'); }]) {
    const { w, wc, cookies } = fakeWindow();
    watchLogin(w, { signedIn, signedInIn: async () => true }, OPTS);
    await tick();
    wc.emit('did-navigate'); wc.emit('did-navigate-in-page'); cookies.emit('changed');
    await tick(40);
    assert.equal(w.closed, 0);
    w.close();
  }
});

test('a check that fails counts as signed out; it closes once, however many ask at once', async () => {
  const { w, wc } = fakeWindow();
  let n = 0;
  watchLogin(w, { signedIn: async () => (n++ === 0 ? false : Promise.reject(new Error('down'))) }, OPTS);
  await tick();
  wc.emit('did-navigate');
  await tick(20);
  assert.equal(w.closed, 0);
  const { w: w2, wc: wc2 } = fakeWindow();
  let calls = 0;
  watchLogin(w2, { signedIn: async () => (calls++ === 0 ? false : true) }, OPTS);
  await tick();
  wc2.emit('did-navigate'); wc2.emit('did-navigate-in-page'); wc2.emit('did-navigate');
  await tick(20);
  assert.equal(w2.closed, 1);
  w.close();
});

test('loginStart runs on its first page, only when it opened signed out', async () => {
  const { w, wc } = fakeWindow();
  watchLogin(w, { signedIn: async () => false, loginStart: 'openTheForm()' }, OPTS);
  wc.emit('did-finish-load');
  await tick();
  wc.emit('did-finish-load');
  await tick();
  assert.deepEqual(wc.ran, ['openTheForm()'], 'once');
  w.close();
  const b = fakeWindow();
  watchLogin(b.w, { signedIn: async () => true, loginStart: 'openTheForm()' }, OPTS);
  b.wc.emit('did-finish-load');
  await tick();
  assert.deepEqual(b.wc.ran, [], 'signed in already: nothing to open');
  b.w.close();
});
