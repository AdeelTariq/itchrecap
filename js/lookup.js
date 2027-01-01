// Fills in one project from a pasted itch.io or Steam link.

import { STEAM_READER } from './config.js';
import { blankProject } from './state.js';
import { get } from './itch.js';

/** { site: 'itch', url } or { site: 'steam', id }, or null for anything else. */
export function parseLink(input) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, ''), parts = u.pathname.split('/').filter(Boolean);
  if (/^[\w-]+\.itch\.io$/.test(host) && parts[0]) return { site: 'itch', url: `https://${host}/${parts[0].toLowerCase()}` };
  const steam = ['store.steampowered.com', 'steamcommunity.com'].includes(host) ? u.pathname.match(/\/(?:app|apphover|widget)\/(\d+)/)
    : host === 's.team' ? u.pathname.match(/^\/a\/(\d+)/) : null;
  return steam ? { site: 'steam', id: +steam[1] } : null;
}
const keyOf = (link) => { const l = parseLink(link || ''); return l && (l.url || l.id); };
export const sameLink = (a, b) => { const k = keyOf(a); return !!k && k === keyOf(b); };

const day = (d) => d.toISOString().slice(0, 10);

/** itch.io keeps the date to itself here, so assume the year being edited. */
function assumedDate(year) {
  const today = day(new Date());
  return today.startsWith(`${year}-`) ? today : `${year}-12-31`;
}

async function fromItch({ url }, year) {
  let d;
  try { d = await (await get(`${url}/data.json`, 2)).json(); } catch (e) {
    throw new Error(e.final ? 'itch.io has no public page at that link. Drafts and private pages cannot be read.' : 'itch.io could not be reached. Try again in a minute.');
  }
  if (!d.title) throw new Error('That page is private or still a draft, so itch.io does not share it. Add it by hand with the plus button.');
  const date = assumedDate(year);
  return {
    project: {
      ...blankProject(), url, title: d.title, cover: d.cover_image || null, feedCover: d.cover_image || null, price: d.price || '',
      tags: (d.tags || []).filter((t) => t !== 'no-ai'), authors: (d.authors || []).map((a) => a.name),
      published: date, updated: date, detailed: true, partial: true,
    },
  };
}

async function fromSteam({ id }, year) {
  const query = {
    ids: [{ appid: id }], context: { language: 'english', country_code: 'US' },
    data_request: { include_assets: true, include_release: true, include_platforms: true, include_basic_info: true, include_tag_count: 8 },
  };
  const api = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(query))}`;
  let item;
  try {
    const text = await (await get(STEAM_READER + api, 2)).text();
    // The reader puts a few lines of its own before the reply, and unescapes line breaks.
    const json = text.slice(text.indexOf('{"response"')).replace(/[\u0000-\u001f]+/g, ' ');
    item = JSON.parse(json).response.store_items?.[0];
  } catch { throw new Error('Steam could not be read right now. Try again in a minute, or add the game by hand with the plus button.'); }
  if (!item?.name || item.success !== 1) throw new Error('Steam has no public page for that link.');

  const tags = (await import('./steam-tags.js')).default;
  const a = item.assets || {}, file = a.main_capsule_2x || a.main_capsule || a.header;
  const cover = file && a.asset_url_format ? `https://shared.akamai.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', file)}` : null;
  const released = item.release?.steam_release_date;
  const date = released ? day(new Date(released * 1000)) : assumedDate(year);
  const os = item.platforms || {};
  return {
    project: {
      ...blankProject(), url: `https://store.steampowered.com/app/${id}`, title: item.name, tagline: (item.basic_info?.short_description || '').replace(/\s+/g, ' ').trim(),
      cover, feedCover: cover, platforms: [os.windows && 'windows', os.mac && 'osx', os.steamos_linux && 'linux'].filter(Boolean),
      tags: (item.tagids || []).map((t) => tags[t]).filter(Boolean).map((t) => t.toLowerCase()),
      authors: (item.basic_info?.developers || []).map((x) => x.name), published: date, updated: date, detailed: true,
    },
  };
}

/** Look a link up. Throws an Error whose message can be shown as it is. */
export async function lookUp(input, year) {
  const link = parseLink(input);
  if (!link) throw new Error('Paste a link to one game, like name.itch.io/game or store.steampowered.com/app/620.');
  return link.site === 'itch' ? fromItch(link, year) : fromSteam(link, year);
}
