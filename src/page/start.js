import { ROLE, STORE, coreVars, wins } from './core.js';
import { chatRailLayout } from './layout/chat-rail.js';
import { chatStageLayout } from './layout/chat-stage.js';
import { columnsLayout } from './layout/columns.js';
import { chatFocusLayout, featSwitch, switchMode } from './layout/layouts.js';
import { placeSwitcher, setSwitchMode } from './layout/switch-control.js';
import { histCur, histSigOf, histSnap, redoStack, undoStack, undoVars, updateUndoBtns } from './layout/undo.js';
import { restore, save } from './persistence.js';
import { DESKTOP } from './shared/env.js';
import { settings } from './shared/settings.js';
import { store } from './shared/store.js';
import { updatePopBtn } from './windows/popout.js';

// Settings › General › Start with no streams open: when the app starts (not on a reload: this window's session says
// which), the main window opens nothing from last time, nor the streams window. Those windows are kept as the last session
// (the empty screen's Reopen last session), and channels set to open by themselves open as their live checks come in.
function startEmpty(){
  let reload = false;
  try { reload = sessionStorage.getItem('smvStarted') === '1'; sessionStorage.setItem('smvStarted', '1'); } catch {}
  if (reload || ROLE !== 'main' || !settings.flag('startEmpty')) return;
  const last = settings.json(STORE, []);
  if (Array.isArray(last) && last.some(d => d && d.kind !== 'capture')) settings.set('lastSession', last);
  settings.set(STORE, []);
  settings.set('streams.v1', []);
}

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  startEmpty();
  restore();
  if (ROLE === 'main'){
    let wasCols = false;
    wasCols = settings.flag('cols');
    if (wasCols) columnsLayout();
    else { const ll = settings.text('lastLayout');
           if (ll === 'chatfocus' && wins.length) chatFocusLayout();
           else if (ll === 'stage' && wins.length) chatStageLayout();
           else if (ll === 'rail' && wins.length) chatRailLayout();
           else if (ll === 'auto') coreVars.lastLayout = 'auto'; }   // the windows are already where it left them
    store.changed('layout');
    setTimeout(() => { undoVars.histCur = histSnap(); undoVars.histSig = histSigOf(histCur); undoStack.length = redoStack.length = 0; updateUndoBtns(); }, 800);   // history starts here
    if (switchMode === 'window') setSwitchMode('window');           // reopen it the way you left it
    else if (switchMode === 'float'){ featSwitch.classList.add('floating'); placeSwitcher(); }
  }
  if (DESKTOP && ROLE === 'streams'){
    const ll = settings.get('streams.lastLayout'); if (ll === 'tile' || ll === 'spot') coreVars.lastLayout = ll;
    save();   // report what's here to the app
  }
  if (DESKTOP && ROLE === 'main'){
    let wasPopped = false;
    wasPopped = settings.flag('popped');
    if (wasPopped){ coreVars.popped = true; updatePopBtn(); window.kmv.openStreams([]); }   // reopen it like last time
  }
  store.changed('wins');
}

export { init };
