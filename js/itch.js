// Reads public itch.io feeds. All of these send CORS headers, so no server is needed.

import { ITCH, KINDS, PLATFORMS, MAX_FEED_PAGES, DETAIL_CONCURRENCY } from './config.js';
import { blankProject } from './state.js';

/** Accepts "name", "@name", "name.itch.io", "itch.io/profile/name" and full URLs. */
export function parseUsername(input) {
  const s = input.trim().replace(/^@/, '').replace(/^https?:\/\//i, '');
  const m = s.match(/^(?:www\.)?itch\.io\/profile\/([\w-]+)/i) || s.match(/^([\w-]+)\.itch\.io(?:[/?#]|$)/i) || s.match(/^([\w-]+)$/);
  const name = m && m[1].toLowerCase();
  return name && name !== 'www' ? name : null;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fetch with retries, because itch.io slows down clients that ask quickly. */
export async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(25000) });
      if (res.ok) return res;
      if (res.status === 404) throw Object.assign(new Error('Not found'), { final: true });
      throw new Error(`${new URL(url).hostname} answered ${res.status}`);
    } catch (e) {
      if (e.final || i >= tries) throw e;
      await wait(700 * i * i);
    }
  }
}

const decoder = new DOMParser();
const plain = (html) => decoder.parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
const isoDay = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };

/** Feed titles look like "Name [Free] [Adventure] [Windows]". Pick out the genre. */
function genreFrom(title, name) {
  const skip = new Set(['free', 'macos', 'windows', 'linux', 'android', 'ios', 'web']);
  return [...title.slice(name.length).matchAll(/\[([^\]]+)\]/g)]
    .map((m) => m[1])
    .filter((g) => !skip.has(g.toLowerCase()) && !/\d/.test(g))
    .slice(0, 1)
    .map((g) => g.toLowerCase());
}

function parseFeed(xml, kind) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror') || !doc.querySelector('channel')) throw new Error('itch.io sent something unreadable');
  const author = doc.querySelector('channel > title')?.textContent.match(/ by (.+?)(?: - Page \d+)? - itch\.io$/)?.[1];
  const items = [...doc.querySelectorAll('item')].map((it) => {
    const t = (n) => it.querySelector(`:scope > ${n}`)?.textContent.trim() || '';
    const title = t('plainTitle') || t('title');
    return {
      ...blankProject(),
      kind, title,
      url: t('link') || t('guid'),
      tagline: plain(t('description').replace(/<img[^>]*>/g, '')),
      cover: t('imageurl') || null,
      feedCover: t('imageurl') || null,
      price: t('price'),
      published: isoDay(t('pubDate')),
      updated: isoDay(t('updateDate')) || isoDay(t('pubDate')),
      platforms: [...(it.querySelector(':scope > platforms')?.children || [])].map((p) => p.tagName).filter((p) => PLATFORMS[p]),
      tags: genreFrom(t('title'), title),
      manual: false,
    };
  });
  return { author, items };
}

async function readFeed(base, kind, onItems) {
  const all = [], seen = new Set();
  let author;
  for (let page = 1; page <= MAX_FEED_PAGES; page++) {
    const feed = parseFeed(await (await get(page === 1 ? base : `${base}?page=${page}`)).text(), kind);
    if (!feed.items.length) break;
    author ??= feed.author;
    const fresh = feed.items.filter((i) => !seen.has(i.url));
    // A feed that repeats itself has run out of pages.
    if (!fresh.length) break;
    for (const i of fresh) { seen.add(i.url); all.push(i); }
    onItems?.(fresh.length);
  }
  return { author, items: all };
}

/** Every public project of a user. Throws only if the games feed cannot be read. */
export async function importUser(username, onProgress = () => {}) {
  let count = 0;
  const tick = (n) => onProgress((count += n));
  const kinds = Object.entries(KINDS);
  const jobs = kinds.map(([kind, k]) => readFeed(`${ITCH}/${k.feed}/newest/by-${username}.xml`, kind, tick));
  const jamJob = readFeed(`${ITCH}/games/newest/by-${username}/in-jam.xml`, 'game');
  const [results, [jam]] = await Promise.all([Promise.allSettled(jobs), Promise.allSettled([jamJob])]);
  if (results[0].status === 'rejected') throw results[0].reason;

  const warnings = [];
  const missing = results.flatMap((r, i) => (r.status === 'rejected' ? [kinds[i][1].many] : []));
  if (missing.length) warnings.push(`Could not read your ${missing.join(', ')}. Import again, or add them by hand.`);
  if (jam.status === 'rejected') warnings.push('Could not check which games were made for jams. You can mark them by hand.');
  const jamUrls = new Set(jam.status === 'fulfilled' ? jam.value.items.map((i) => i.url) : []);

  const byUrl = new Map();
  for (const r of results) if (r.status === 'fulfilled') {
    for (const p of r.value.items) if (!byUrl.has(p.url)) byUrl.set(p.url, { ...p, jam: jamUrls.has(p.url) });
  }
  const projects = [...byUrl.values()].sort((a, b) => b.published.localeCompare(a.published));
  const author = results.find((r) => r.status === 'fulfilled' && r.value.author)?.value.author;
  return { projects, name: author || username, warnings };
}

/** Tags and co-authors come from each project's own data.json. Failures are ignored. */
export async function loadDetails(projects, onEach) {
  const queue = projects.filter((p) => !p.detailed && !p.manual && /^https:\/\/[\w-]+\.itch\.io\//.test(p.url));
  let misses = 0;
  const worker = async () => {
    while (queue.length && misses < 6) {
      const p = queue.shift();
      try {
        const d = await (await get(`${p.url.replace(/\/$/, '')}/data.json`, 2)).json();
        onEach(p.id, {
          tags: Array.isArray(d.tags) ? d.tags.filter((t) => t !== 'no-ai') : [],
          authors: Array.isArray(d.authors) ? d.authors.map((a) => a.name) : [],
        });
      } catch { misses++; }
    }
  };
  await Promise.all(Array.from({ length: DETAIL_CONCURRENCY }, worker));
}
