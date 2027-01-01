// Loads each picture once and shares it between preview, thumbnails and export.
//
// A picture is named by a string: an itch.io URL, or "upload:ID" for a file the user
// added. Uploads are kept in IndexedDB and never leave the browser.

import { IMAGE_PROXY, PROXY_ALLOWED_HOSTS, DIRECT_IMAGE_HOSTS, IMAGE_CONCURRENCY } from './config.js';

const cache = new Map();
const listeners = new Set();
export const onImage = (fn) => listeners.add(fn);

export const isUpload = (ref) => !!ref && ref.startsWith('upload:');

function proxied(url) {
  const u = new URL(url);
  if (u.protocol === 'https:' && DIRECT_IMAGE_HOSTS.includes(u.hostname)) return url;
  if (u.protocol !== 'https:' || !PROXY_ALLOWED_HOSTS.includes(u.hostname)) throw new Error('Not an itch.io image');
  return IMAGE_PROXY + encodeURIComponent(url);
}

function loadElement(src, cors) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) { img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer'; }
    const timer = setTimeout(() => { img.src = ''; reject(new Error('Timed out')); }, 25000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new Error('Could not load image')); };
    img.src = src;
  });
}

let active = 0;
const waiting = [];
const slot = () => (active < IMAGE_CONCURRENCY ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
const release = () => { const next = waiting.shift(); if (next) next(); else active--; };

async function load(ref) {
  if (isUpload(ref)) {
    const blob = await dbGet(ref);
    if (!blob) throw new Error('Upload is missing');
    return loadElement(URL.createObjectURL(blob), false);
  }
  const src = proxied(ref);
  await slot();
  try {
    // An <img> cannot tell "slow down" from "gone", so try again with growing pauses.
    for (const pause of [1000, 3000, 0]) {
      try { return await loadElement(src, true); } catch (e) { if (!pause) throw e; }
      await new Promise((r) => setTimeout(r, pause + Math.random() * 500));
    }
  } finally { release(); }
}

/** Current state of a picture, starting the download on first use. */
export function getImage(ref) {
  if (!ref) return { status: 'none' };
  let e = cache.get(ref);
  if (!e) {
    e = { status: 'loading' };
    e.done = load(ref).then(
      (img) => { e.status = 'ok'; e.img = img; e.w = img.naturalWidth; e.h = img.naturalHeight; },
      () => { e.status = 'error'; },
    ).then(() => listeners.forEach((fn) => fn(ref, e)));
    cache.set(ref, e);
  }
  return e;
}
export const settled = (refs) => Promise.all(refs.filter(Boolean).map((r) => getImage(r).done));
export function retryFailed() {
  for (const [ref, e] of cache) if (e.status === 'error') cache.delete(ref);
}

/** Store an uploaded file and return its name. Throws if it is not a picture. */
export async function addUpload(file) {
  const url = URL.createObjectURL(file);
  let img;
  try { img = await loadElement(url, false); } catch { throw new Error('That file is not an image this browser can open.'); }
  const ref = `upload:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  cache.set(ref, { status: 'ok', img, w: img.naturalWidth || 600, h: img.naturalHeight || 600, done: Promise.resolve() });
  let saved = true;
  try { await dbPut(ref, file); } catch { saved = false; }
  return { ref, saved };
}

/* ---- IndexedDB ---- */

let dbPromise;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('itchrecap', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('uploads');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbPromise;
}
async function tx(mode, fn) {
  const store = (await db()).transaction('uploads', mode).objectStore('uploads');
  return new Promise((resolve, reject) => {
    const r = fn(store);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const dbGet = (k) => tx('readonly', (s) => s.get(k));
const dbPut = (k, v) => tx('readwrite', (s) => s.put(v, k));
export async function clearUploads() {
  for (const k of [...cache.keys()]) if (isUpload(k)) cache.delete(k);
  try { await tx('readwrite', (s) => s.clear()); } catch { /* storage is blocked, so nothing was saved */ }
}
