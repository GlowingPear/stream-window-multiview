// Links that open this app on a page: the links package.json's "grapevine" field declares, by key, which other apps
// open by that key through Grapevine. 'connected-apps' is streammultiview://settings/connected-apps/pear-drops: Pear
// Drops' link guide opens it to bring you to Settings › Connected apps, at its card. macOS hands them over in Electron's
// open-url, Windows and Linux in the arguments (process.argv on a first start, second-instance after). A link only
// ever opens that page: it never switches anything on or allows a pairing, as any web page can open one.
// Nothing here needs Electron, so the unit tests run it as it is.
const { grapevine } = require('../../package.json');

// show(link): open the page ({ link, from }: link is its key, from the known app it's about, or null). Until ready()
// (the page has loaded), the last link waits.
function createAppLinks({ show, gv } = {}) {
  let lib = gv;
  if (!lib) { try { lib = require('@streamorchard/grapevine'); } catch { lib = null; } }   // (its package not installed yet)
  const self = lib && { id: grapevine.app, scheme: grapevine.scheme, links: grapevine.links };
  let ready = false, waiting = null;
  const take = link => {
    if (!link || link.link !== 'connected-apps') return false;
    if (ready) show(link); else waiting = link;
    return true;
  };
  return {
    scheme: (self && self.scheme) || null,
    url: url => !!self && take(lib.readAppLink(url, self)),       // macOS: open-url
    argv: argv => !!self && take(lib.appLinkIn(argv, self)),      // Windows and Linux: the arguments
    ready() {
      ready = true;
      if (waiting) { const link = waiting; waiting = null; show(link); }
    }
  };
}

module.exports = { createAppLinks };
