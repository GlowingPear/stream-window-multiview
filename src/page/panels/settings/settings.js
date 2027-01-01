import { alerts, playSound, raiseAlert } from '../../alerts/alerts.js';
import { $, ROLE, refreshAccountsPane, wins } from '../../core.js';
import { removeChannel } from '../../layout/switcher.js';
import { bellCount, bellVars, dndOn, dndUntil, notes } from '../bell/bell.js';
import { gotLive, liveInfo, liveNote } from '../channels/channels.js';
import { renderDev } from '../developer/developer.js';
import { renderExtPane } from '../extensions/extensions.js';
import { loadGuide } from '../help/guide.js';
import { keysOn, renderDoc, showHelp } from '../help/help.js';
import { renderSpamHist, veilLists } from './alerts.js';
import { syncDnd, syncNotifyPane } from './notifications.js';
import { renderSyncPane } from './sync.js';
import { renderThemeDlg } from './themes.js';
import { renderUpdates } from '../updates/updates.js';
import { DESKTOP } from '../../shared/env.js';
import { flash } from '../../shared/flash.js';
import { icon } from '../../shared/icons.js';
import { fromApp } from '../../shared/incoming.js';
import { settings } from '../../shared/settings.js';
import { renderLayoutsPane } from '../../toolbar/layout-menu.js';

let settingsDlg;
let settingsTab = 'general';
let MAIN_DESK;
const ST_ICONS = { general: 'sliders', windows: 'winbar', linked: 'layers', layouts: 'layout', chat: 'chat', shoutouts: 'megaphone', sites: 'globe', accounts: 'user', apps: 'link', kick: 'kickK', youtube: 'ytPlay', rumble: 'ruPlay', notify: 'bell', mentions: 'at', support: 'gift', spam: 'mod', flagged: 'flag', extensions: 'ext', themes: 'palette', search: 'search', updates: 'update', sync: 'syncFolder', guide: 'book', keys: 'keys', developer: 'code' };
// tab: a page (its data-s), sub: a tab inside it (Spam alerts › Scoring)
function openSettings(tab, { sub } = {}){
  const ok = t => { const b = settingsDlg.querySelector(`.st-rail [data-s="${t}"]`); return b && !b.hidden && !b.classList.contains('site-off'); };
  settingsTab = ok(tab) ? tab : ok(settingsTab) ? settingsTab : 'general';
  settings.set('settingsTab', settingsTab);
  settingsDlg.hidden = false;
  loadGuide();                                   // the guide's pages, once: its ? on each page, and its search
  settingsDlg.querySelectorAll('.st-rail button').forEach(b => b.classList.toggle('on', b.dataset.s === settingsTab));
  settingsDlg.querySelectorAll('.st-pane').forEach(p => { p.hidden = p.dataset.s !== settingsTab; });
  settingsDlg.querySelector('.st-body').scrollTop = 0;
  if (settingsTab === 'themes') renderThemeDlg();
  if (settingsTab === 'updates') renderUpdates();
  settingsDlg.querySelector('.upd-host').hidden = !MAIN_DESK;
  // a page with logins on it (Accounts, a site's own page): who's logged in, asked again
  if (settingsDlg.querySelector(`.st-pane[data-s="${settingsTab}"] .am-row`) && typeof refreshAccountsPane === 'function') refreshAccountsPane();
  if (settingsTab === 'general') $('#keysSet').checked = keysOn;
  if (settingsTab === 'notify') syncNotifyPane();
  renderSpamHist();   // (only drawn while Settings is open)
  veilLists();
  if (settingsTab === 'extensions') renderExtPane();
  if (settingsTab === 'layouts') renderLayoutsPane(true);
  if (settingsTab === 'developer') renderDev();
  if (settingsTab === 'sync') renderSyncPane();
  if (sub) settingsDlg.querySelector(`.st-pane[data-s="${settingsTab}"] .st-tabs button[data-t="${sub}"]`)?.click();
  return renderDoc(settingsTab);
}
const closeSettings = () => { settingsDlg.hidden = true; };

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  /* ---------- Settings: one window for general options, accounts, alerts, themes and updates ---------- */
  settingsDlg = $('#settingsDlg');
  settingsTab = settings.text('settingsTab', 'general');
  MAIN_DESK = DESKTOP && ROLE === 'main';
  settingsDlg.querySelectorAll('.st-rail .desk-only').forEach(b => { b.hidden = !DESKTOP; });
  settingsDlg.querySelectorAll('.st-rail button[data-s]').forEach(b => { if (icon[ST_ICONS[b.dataset.s]]) b.insertAdjacentHTML('afterbegin', icon[ST_ICONS[b.dataset.s]]); });
  settingsDlg.querySelectorAll('.st-rail .main-desk').forEach(b => { b.hidden = !MAIN_DESK; });
  settingsDlg.querySelectorAll('.st-rail .main-only').forEach(b => { b.hidden = ROLE !== 'main'; });
  settingsDlg.querySelectorAll('.st-tabs .desk-only').forEach(b => { b.hidden = !DESKTOP; });   // a tab inside a page that's all desktop-only (Chat › Messages)
  // a heading goes when none of its tabs work here (Sites in a browser)
  settingsDlg.querySelectorAll('.st-rail-sec').forEach(h => {
    let n = h.nextElementSibling, any = false;
    for (; n && !n.classList.contains('st-rail-sec'); n = n.nextElementSibling) any ||= !n.hidden;
    h.hidden = !any;
  });
  window.openSettings = openSettings;   // for the tests
  window.smvNotes = {   // for the tests
    get notes(){ return notes; }, get alerts(){ return alerts; }, get bellCount(){ return bellCount; }, get dndUntil(){ return dndUntil; },
    liveNote, flash, removeChannel, playSound, dndOn, endDnd(){ bellVars.dndUntil = Date.now() - 1; syncDnd(); }, setInfo(ch, i){ liveInfo[ch] = i; }, liveStatus: gotLive
  };
  window.raiseAlert = (ch, kind) => raiseAlert(wins.find(w => w.kind === 'chat' && w.channel === ch), kind);   // for the tests
  settingsDlg.querySelector('.help-x').innerHTML = icon.close;
  settingsDlg.querySelector('.help-x').onclick = closeSettings;
  settingsDlg.addEventListener('pointerdown', e => { if (e.target === settingsDlg) closeSettings(); });
  $('#chatTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-t]'); if (!b) return;
    $('#chatTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    settingsDlg.querySelectorAll('[data-s=chat] .st-subpane').forEach(p => { p.hidden = p.dataset.t !== b.dataset.t; });
  });
  settingsDlg.querySelector('.st-rail').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (b) openSettings(b.dataset.s); });
  settingsDlg.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go){
      e.preventDefault(); openSettings(go.dataset.go, { sub: go.dataset.sub });   // and its sub-tab
      return;
    }
    const h = e.target.closest('[data-help]'); if (h){ e.preventDefault(); showHelp(h.dataset.help); }
  });
  document.querySelectorAll('.menu-set:empty').forEach(b => { b.innerHTML = icon.gear; });   // a menu's own settings (top right)
  $('#settingsBtn').onclick = () => openSettings();
  if (DESKTOP) fromApp('onSettingsShow', tab => openSettings(tab));
  document.addEventListener('keydown', e => {                    // Ctrl+, / ⌘, (the desktop app's menu also has it)
    if ((e.ctrlKey || e.metaKey) && e.key === ',' && !e.altKey){ e.preventDefault(); openSettings(); }
  });
}

export { closeSettings, init, openSettings, settingsDlg, settingsTab, ST_ICONS };
