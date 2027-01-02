// A site's login window (main.js openLogin): once you're signed in there, it closes by itself, if it opened signed
// out. Many sites sign you in without loading a page, so it's asked when a page loads, when a page changes its address
// without loading, when a cookie of the site's changes, and, for a login the page keeps in its own storage (the site's
// signedInIn), every second. A site's loginStart runs on its first page, signed out (e.g. opening the sign-in form).
function watchLogin(w, a, { every = 1000, closeAfter = 600 } = {}) {
  const wc = w.webContents, ses = wc.session;
  const was = Promise.resolve().then(() => a.signedIn()).catch(() => true);   // (couldn't tell: as if signed in, it stays open)
  let done = false, asking = false;
  const gone = () => w.isDestroyed() || wc.isDestroyed();
  const check = async () => {
    if (done || asking || gone() || await was) return;
    asking = true;
    const yes = await Promise.resolve().then(() => (a.signedInIn ? a.signedInIn(wc) : a.signedIn())).catch(() => false);
    asking = false;
    if (!yes || done || gone()) return;
    done = true;
    setTimeout(() => { if (!w.isDestroyed()) w.close(); }, closeAfter);
  };
  const cookie = () => { check(); };
  const timer = a.signedInIn ? setInterval(check, every) : null;
  ses.cookies.on('changed', cookie);
  w.on('closed', () => { ses.cookies.removeListener('changed', cookie); clearInterval(timer); });
  wc.on('did-navigate', check);
  wc.on('did-navigate-in-page', check);
  if (a.loginStart) wc.once('did-finish-load', async () => { if (!(await was) && !gone()) wc.executeJavaScript(a.loginStart, true).catch(() => {}); });
  return { check };
}

module.exports = { watchLogin };
