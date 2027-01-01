// The document: what the user imported, typed and chose. Plain JSON, saved as it is.

import { KINDS, PLATFORMS } from './config.js';
import { THEMES, STYLE_KEYS } from './themes.js';

const KEY = 'itchrecap:v1';
let counter = 0;
export const uid = () => Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 5);

export const blankProject = () => ({
  id: uid(), kind: 'game', url: '', title: '', tagline: '', cover: null, price: '', published: '', updated: '',
  platforms: [], tags: [], authors: [], jam: false, jams: [], hidden: false, manual: true, detailed: false,
});
export const blankJam = () => ({ name: '', url: '', rank: '', category: '' });

/** The year just ended. */
export const defaultYear = () => new Date().getUTCFullYear() - 1;

export function blankState() {
  const style = { theme: 'arcade', locks: {}, jamIcon: true };
  for (const k of STYLE_KEYS) style[k] = structuredClone(THEMES.arcade[k]);
  const s = {
    v: 1, username: '', name: '', link: '', avatar: null, year: defaultYear(), basis: 'published',
    projects: [], stats: { views: '', downloads: '', ratings: '', followers: '' },
    slides: [], mode: 'carousel', size: '1080x1350', style, credit: true,
  };
  buildSlides(s);
  return s;
}

/* ---- reading the document ---- */

const inYear = (p, year, basis) => (p[basis] || '').startsWith(`${year}-`);
export const allInYear = (s) => s.projects.filter((p) => inYear(p, s.year, s.basis));
export const included = (s) => allInYear(s).filter((p) => !p.hidden);
export const releaseYears = (s) => [...new Set(s.projects.map((p) => p.published.slice(0, 4)).filter(Boolean))].map(Number).sort((a, b) => b - a);
export const updatedIn = (s, year) => s.projects.filter((p) => inYear(p, year, 'updated')).length;

export const plural = (n, one, many = one + 's') => (n === 1 ? one : many);
export const hasJam = (p) => p.jam || p.jams.some((j) => j.name || j.rank);
export const jamNames = (p) => p.jams.map((j) => j.name.trim()).filter(Boolean);

/** "games" when everything is a game, otherwise "releases". */
export function noun(list, basis) {
  const kinds = new Set(list.map((p) => p.kind)), n = list.length;
  const k = kinds.size === 1 ? KINDS[[...kinds][0]] : null;
  const word = k ? plural(n, k.one, k.many) : plural(n, basis === 'updated' ? 'project' : 'release');
  return basis === 'updated' ? `${word} updated` : word;
}
export function breakdown(list) {
  return Object.entries(KINDS)
    .map(([k, v]) => [list.filter((p) => p.kind === k).length, v])
    .filter(([n]) => n)
    .map(([n, v]) => `${n} ${plural(n, v.one, v.many)}`);
}
export const platformsOf = (list) => Object.keys(PLATFORMS).filter((k) => list.some((p) => p.platforms.includes(k)));

export function bestResult(list) {
  let best = null;
  for (const p of list) for (const j of p.jams) {
    const rank = parseInt(String(j.rank).replace(/[^\d]/g, ''), 10);
    if (rank > 0 && (!best || rank < best.rank)) best = { rank, category: j.category.trim(), jam: j.name.trim(), project: p };
  }
  return best;
}
export const resultText = (j) => {
  const rank = parseInt(String(j.rank).replace(/[^\d]/g, ''), 10);
  return rank > 0 ? `#${rank}${j.category.trim() ? ` in ${j.category.trim()}` : ''}` : '';
};

/** Keeps "12,400" and "1.2M" as typed, and adds separators to plain digits. */
export function formatStat(v) {
  const t = String(v ?? '').trim();
  return /^\d{4,}$/.test(t) ? Number(t).toLocaleString('en') : t;
}
export const hasStats = (s) => Object.values(s.stats).some((v) => String(v).trim());

/* ---- slides ---- */

export const SLIDE_TYPES = {
  cover: 'Cover', numbers: 'Year in numbers', spotlight: 'Spotlight', grid: 'All projects', jams: 'Game jams', closing: 'Closing',
};

export function buildSlides(s) {
  const list = included(s);
  const old = (type) => s.slides.find((x) => x.type === type);
  const mk = (type, extra = {}) => ({ id: uid(), type, on: null, text: {}, bg: null, ...extra });
  // Wording the user wrote for a fixed slide survives a change of year.
  const keep = (type) => { const o = old(type); return o ? { ...o } : mk(type); };
  s.slides = [
    keep('cover'), keep('numbers'),
    ...list.slice(0, 3).map((p) => mk('spotlight', { project: p.id })),
    keep('grid'), keep('jams'), keep('closing'),
  ];
}

/** Slides switch themselves off when they would be empty, unless the user decided. */
export function isOn(s, slide) {
  const list = included(s);
  const possible = {
    spotlight: () => list.some((p) => p.id === slide.project),
    grid: () => list.length > 0,
    jams: () => list.some(hasJam),
    numbers: () => list.length > 0 || hasStats(s),
  }[slide.type];
  if (slide.type === 'spotlight' && !possible()) return false;
  if (slide.on !== null) return slide.on;
  if (slide.type === 'grid') return list.length > 1;
  return possible ? possible() : true;
}
export const activeSlides = (s) => s.slides.filter((x) => isOn(s, x));

/** Editable wording of a slide, with its automatic default. */
export function fieldsFor(s, slide) {
  const list = included(s), jams = list.filter(hasJam), n = list.length;
  const f = (key, label, value, multi = false) => ({ key, label, value, multi });
  const own = s.basis === 'updated' ? 'worked on' : 'released';
  switch (slide.type) {
    case 'cover': return [
      f('year', 'Big text', String(s.year)),
      f('title', 'Title', 'My year on itch.io', true),
      f('swipe', 'Swipe prompt', 'Swipe'),
    ];
    case 'numbers': return [f('title', 'Title', `${s.year} in numbers`, true)];
    case 'spotlight': return [];
    case 'grid': return [f('title', 'Title', n === 1 ? `The one thing I ${own} in ${s.year}` : `Everything I ${own} in ${s.year}`, true)];
    case 'jams': {
      const share = n ? Math.round((jams.length / n) * 100) : 0;
      const names = [...new Set(jams.flatMap(jamNames))];
      const named = jams.length > 0 && jams.every((p) => jamNames(p).length);
      const best = bestResult(jams);
      const line = !jams.length ? 'No jam games this year'
        : jams.length === n ? (n === 1 ? `My only ${s.year} release came out of a jam` : `Everything I ${own} in ${s.year} came out of a jam`)
          : `${share}% of everything I ${own} in ${s.year}`;
      return [
        f('title', 'Label', plural(jams.length, 'jam game')),
        f('line', 'Line', named && names.length > 1 ? `${line}, across ${names.length} jams` : line, true),
        f('names', 'Jam names', names.join('\n'), true),
        ...(best ? [f('best', 'Best result', [resultText({ rank: best.rank, category: best.category }), best.project.title].join('\n'), true)] : []),
      ];
    }
    case 'closing': return [
      f('title', 'Title', 'What’s next?', true),
      f('body', 'Text', `Follow along to see what I make in ${s.year + 1}.`, true),
    ];
  }
  return [];
}
export function textOf(s, slide, key) {
  return slide.text[key] ?? fieldsFor(s, slide).find((f) => f.key === key)?.value ?? '';
}

export const profileLink = (s) => s.link.replace(/^https?:\/\//, '').replace(/\/$/, '');

/* ---- saving ---- */

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.v !== 1) return null;
    const b = blankState();
    return { ...b, ...s, stats: { ...b.stats, ...s.stats }, style: { ...b.style, ...s.style } };
  } catch { return null; }
}
export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
export function forget() {
  try { localStorage.removeItem(KEY); } catch { /* storage is blocked */ }
}
