import { wins } from '../../core.js';
import { openSettings, settingsDlg } from './settings.js';
import { PLAT_NAME, allSites, chOn, moveSite, moveSiteBy, resetSitesOrder, setSiteOn, setSitesOrder, siteBadge,
  siteIds, siteOn, sitesReordered } from '../../platforms/platforms.js';
import { ask } from '../../shared/ask.js';
import { commands } from '../../shared/commands.js';
import { element } from '../../shared/element.js';
import { flash } from '../../shared/flash.js';
import { orderList } from '../../shared/order-list.js';
import { store } from '../../shared/store.js';
import { PLATFORMS } from '../../sites/sites.js';
import { closeTab } from '../../windows/frames.js';

/* ---- Settings › Sites: which sites the app shows, and in what order ----
   A row for every site, in your order, with its switch (platforms/platforms.js keeps both and hides a site that's
   off). The last site that's on can't be switched off. Switching one off closes its windows (asked first when it has
   some), in both of the app's windows. Dragging a row by its grip (shared/order-list.js), Alt+↑ / Alt+↓ in it, or
   "Move … up" in the search box puts the sites in another order, which the whole app follows. */
let list, siteList, resetBtn;
const siteHost = id => SmvSites.byId[id].hosts[0];
function siteRow(id){
  const p = PLATFORMS[id], on = siteOn(id), last = siteIds().length < 2;
  const sw = element('input', { type: 'checkbox', class: 'st-sw', id: 'siteOn-' + id, checked: on, disabled: on && last,
    'aria-label': p.name, 'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown', title: on && last ? 'At least one site stays on' : '', onchange: () => switchSite(id, sw.checked, sw) });
  return element('div', { class: 'st-row sites-row' + (on ? '' : ' off'), dataset: { st: p.name, stSub: siteHost(id) } },
    siteBadge(id, { class: 'sites-badge', 'aria-hidden': 'true' }),
    element('label', { class: 'st-t', for: 'siteOn-' + id }, p.name, element('small', null, siteHost(id))), sw);
}
function renderSitesPane(){
  if (!list) return;
  siteList.render();
  resetBtn.disabled = !sitesReordered();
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
  list = document.getElementById('sitesList'); resetBtn = document.getElementById('sitesReset');
  if (!list) return;
  siteList = orderList(list, { keys: () => allSites().map(p => p.id), build: siteRow, gripTip: 'Drag to change the order the sites show in',
    move: moveSite, step: moveSiteBy });
  resetBtn.onclick = () => resetSitesOrder();
  commands.add({ id: 'sites.reset', kind: 'setting', group: 'Settings', title: 'Reset the sites\' order', sub: 'Settings › Sites', words: ['site', 'order', 'sort'],
    icon: 'globe', button: '#sitesReset', disabled: () => !sitesReordered() && 'Already in the app\'s own order' });
  // each site a place up or down, from the search box: "Move Velora up"
  commands.provide('siteOrder', () => allSites().flatMap((p, i, all) => [[-1, 'up', i === 0], [1, 'down', i === all.length - 1]].map(([step, way, end]) => ({
    id: `sites.${way}.${p.id}`, kind: 'setting', group: 'Settings', title: `Move ${p.name} ${way}`, sub: 'Settings › Sites: the order the sites show in',
    words: ['site', 'order', 'sort'], icon: 'globe', disabled: () => end && (step < 0 ? 'Already first' : 'Already last'), run: () => moveSiteBy(p.id, step) }))));
  renderSitesPane();
  store.watch('sites', () => {
    renderSitesPane();
    // its windows close (here, in the other window, or as another computer's choice arrives)
    wins.filter(w => w.channel && !chOn(w.channel)).forEach(w => { if (wins.includes(w)) closeTab(w); });
    // a site's own Settings page, open as it's switched off: this page instead
    const open = settingsDlg && !settingsDlg.hidden && settingsDlg.querySelector('.st-rail button.on.site-off');
    if (open) openSettings('sites');
  });
  window.setSiteOn = setSiteOn; window.setSitesOrder = setSitesOrder;   // for the tests
}

export { init };
