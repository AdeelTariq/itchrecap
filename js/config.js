// Everything a fork might want to change lives here.

export const APP_NAME = 'itchrecap';

/**
 * Image proxy. itch.io shows covers to browsers but blocks reading their pixels,
 * which canvas export needs. The proxy returns the same image with CORS enabled.
 * The URL-encoded image address is appended to this string.
 */
export const IMAGE_PROXY = 'https://wsrv.nl/?url=';
export const IMAGE_PROXY_NAME = 'wsrv.nl';

/** Only images on these hosts are ever sent to the proxy. */
export const PROXY_ALLOWED_HOSTS = ['img.itch.zone', 'img.itch.io'];

/** Steam's image servers allow export themselves, so these skip the proxy. */
export const DIRECT_IMAGE_HOSTS = ['shared.akamai.steamstatic.com'];

/**
 * Steam's store data cannot be read by other sites, so Steam links go through this
 * reader. It is only contacted when someone adds a Steam link.
 */
export const STEAM_READER = 'https://r.jina.ai/';
export const STEAM_READER_NAME = 'r.jina.ai';

export const ITCH = 'https://itch.io';
export const MAX_FEED_PAGES = 60;

/** Both itch.io and the proxy answer 429 to bursts, so requests are queued. */
export const DETAIL_CONCURRENCY = 2;
export const IMAGE_CONCURRENCY = 5;

export const SIZES = {
  '1080x1350': { w: 1080, h: 1350, name: 'Portrait', use: 'Instagram and LinkedIn carousels' },
  '1080x1080': { w: 1080, h: 1080, name: 'Square', use: 'works almost everywhere' },
  '1080x1920': { w: 1080, h: 1920, name: 'Vertical', use: 'Stories, Reels and TikTok' },
  '1920x1080': { w: 1920, h: 1080, name: 'Landscape', use: 'X, Bluesky, Mastodon and YouTube posts' },
};

export const KINDS = {
  game: { feed: 'games', one: 'game', many: 'games' },
  assets: { feed: 'game-assets', one: 'asset pack', many: 'asset packs' },
  tool: { feed: 'tools', one: 'tool', many: 'tools' },
  mod: { feed: 'game-mods', one: 'game mod', many: 'game mods' },
  physical: { feed: 'physical-games', one: 'physical game', many: 'physical games' },
  soundtrack: { feed: 'soundtracks', one: 'soundtrack', many: 'soundtracks' },
  comic: { feed: 'comics', one: 'comic', many: 'comics' },
  book: { feed: 'books', one: 'book', many: 'books' },
  other: { feed: 'misc', one: 'other project', many: 'other projects' },
};

export const PLATFORMS = {
  html: 'Web', windows: 'Windows', osx: 'macOS', linux: 'Linux', android: 'Android', ios: 'iOS',
};
