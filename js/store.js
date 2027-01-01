// Holds the document, its undo history, and what the editor is looking at.

import * as st from './state.js';
import { loadDetails } from './itch.js';

const listeners = new Set();
let past = [], lastKey = null, lastAt = 0, saveTimer = 0;

export const ui = {
  view: 'start', tab: 'slide', slide: null, openProject: null, focus: null, hint: false, link: { text: '', busy: false, error: '' }, warnings: [], saveFailed: false, busy: false,
};
export const store = { s: null };

/** what: { panel, thumbs } says which parts of the screen must be rebuilt. */
export const onChange = (fn) => listeners.add(fn);
export const notify = (what = {}) => listeners.forEach((fn) => fn({ panel: true, ...what }));

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
export function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!store.s || ui.view === 'start' && !past.length) return;
  const failed = !st.save(store.s);
  if (failed !== ui.saveFailed) { ui.saveFailed = failed; notify({ panel: false }); }
}
export const cancelSave = () => { clearTimeout(saveTimer); saveTimer = 0; };

/**
 * Change the document. Quick changes that share a `key`, like dragging one slider,
 * become a single undo step.
 */
export function commit(fn, { panel = true, key = null } = {}) {
  const now = Date.now();
  if (!key || key !== lastKey || now - lastAt > 1200) {
    past.push(JSON.stringify(store.s));
    if (past.length > 60) past.shift();
  }
  lastKey = key;
  lastAt = now;
  fn(store.s);
  scheduleSave();
  notify({ panel });
}
export const canUndo = () => past.length > 0;
export function undo() {
  if (!past.length) return;
  store.s = JSON.parse(past.pop());
  lastKey = null;
  scheduleSave();
  notify();
  fetchDetails();
}
export function reset(s) {
  store.s = s;
  past = [];
  lastKey = null;
}

/** Fetch tags for the projects on show. Not an edit, so it has no undo step. */
let running = null;
export async function fetchDetails() {
  if (!store.s) return;
  if (running) { running.again = true; return; }
  running = {};
  const wanted = st.included(store.s);
  const first = new Set(store.s.slides.map((x) => x.project));
  wanted.sort((a, b) => first.has(b.id) - first.has(a.id));
  await loadDetails(wanted, (id, d) => {
    const p = store.s?.projects.find((x) => x.id === id);
    if (!p) return;
    if (!p.tagsEdited && d.tags.length) p.tags = d.tags;
    p.authors = d.authors;
    p.detailed = true;
    scheduleSave();
    notify({ panel: ui.openProject !== id && !document.activeElement?.matches('.panel input, .panel textarea') });
  });
  const { again } = running;
  running = null;
  if (again) fetchDetails();
}
