import { wins } from '../../core.js';
import { openSettings, settingsDlg } from './settings.js';
import { PLAT_NAME, allSites, chOn, setSiteOn, siteBadge, siteIds, siteOn } from '../../platforms/platforms.js';
import { ask } from '../../shared/ask.js';
import { element } from '../../shared/element.js';
import { flash } from '../../shared/flash.js';
import { store } from '../../shared/store.js';
import { closeTab } from '../../windows/frames.js';

/* ---- Settings › Sites: which sites the app shows ----
   A row for every site, with its switch (platforms/platforms.js keeps the choice and hides a site that's off). The
   last site that's on can't be switched off. Switching one off closes its windows (asked first when it has some), in
   both of the app's windows. */
let list;
function renderSitesPane(){
  if (!list) return;
  const last = siteIds().length < 2;
  list.replaceChildren(...allSites().map(p => {
    const on = siteOn(p.id), sw = element('input', { type: 'checkbox', class: 'st-sw', id: 'siteOn-' + p.id, checked: on, disabled: on && last,
      'aria-label': p.name, title: on && last ? 'At least one site stays on' : '', onchange: () => switchSite(p.id, sw.checked, sw) });
    return element('label', { class: 'st-row sites-row' + (on ? '' : ' off'), dataset: { st: p.name, stSub: SmvSites.byId[p.id].hosts[0] } },
      siteBadge(p.id, { class: 'sites-badge', 'aria-hidden': 'true' }),
      element('span', 'st-t', p.name, element('small', null, SmvSites.byId[p.id].hosts[0])), sw);
  }));
}
async function switchSite(id, on, sw){
  if (!on){
    // its windows (and its tabs in a linked streamer's windows) close: asked first
    const open = wins.filter(w => w.channel && SmvSites.siteOf(w.channel) === id);
    if (open.length && !(await ask(`Turn off ${PLAT_NAME[id]}?`, `Its ${open.length === 1 ? 'window closes' : open.length + ' windows close'}. Its saved channels stay saved for when you turn it back on.`,
      { ok: 'Turn off', danger: true }))){ sw.checked = true; return; }
    if (!setSiteOn(id, false)) sw.checked = true;
    return;
  }
  if (setSiteOn(id, true)) flash(`${PLAT_NAME[id]} is on: pick it in the Channels box, or paste a link`);
}

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  list = document.getElementById('sitesList');
  renderSitesPane();
  store.watch('sites', () => {
    renderSitesPane();
    // its windows close (here, in the other window, or as another computer's choice arrives)
    wins.filter(w => w.channel && !chOn(w.channel)).forEach(w => { if (wins.includes(w)) closeTab(w); });
    // a site's own Settings page, open as it's switched off: this page instead
    const open = settingsDlg && !settingsDlg.hidden && settingsDlg.querySelector('.st-rail button.on.site-off');
    if (open) openSettings('sites');
  });
  window.setSiteOn = setSiteOn;   // for the tests
}

export { init };
