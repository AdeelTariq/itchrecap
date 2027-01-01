# itchrecap

Turns an itch.io developer's year into slides for social media. It runs entirely in the browser: no server, no login, no tracking.

Not affiliated with itch.io.

## Run it locally

There is nothing to install or build. The app uses ES modules, so it needs a web server rather than a double-click on `index.html`:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. In **Settings → Pages**, choose **Deploy from a branch**, then your branch and `/ (root)`.

All paths are relative, so it works at `username.github.io/itchrecap/` and on a custom domain.

## How it works

| File | Job |
|---|---|
| `js/config.js` | Settings: image proxy, sizes, project types, request limits |
| `js/itch.js` | Reads the public itch.io feeds and each project's `data.json` |
| `js/lookup.js` | Adds one project from its itch.io or Steam link |
| `js/images.js` | Loads covers once through the proxy, stores uploads in IndexedDB |
| `js/state.js` | The saved document, and the automatic wording of every slide |
| `js/layouts.js` | What goes where on each slide |
| `js/backgrounds.js` | Mesh, waves, geometric and cover wall generators |
| `js/render.js` | Draws a slide, and keeps text readable on any background |
| `js/export.js`, `js/zip.js` | PNG and ZIP files |
| `js/main.js`, `js/panels.js`, `js/store.js`, `js/ui.js` | The editor |

Preview, thumbnails and export all go through `renderSlide()`, so the saved image is the previewed image.

### Common changes

- **Another image proxy:** change `IMAGE_PROXY` and `IMAGE_PROXY_NAME` in `js/config.js`. The proxy must send `Access-Control-Allow-Origin`.
- **A new theme or font pair:** add an entry in `js/themes.js`. New fonts also need a file in `fonts/` and a rule in `css/fonts.css`.
- **A new background:** add a function to `GENERATORS` in `js/backgrounds.js` and an entry to `BACKGROUNDS` in `js/themes.js`. Draw slide `index` as the part of one long picture that starts at `index * W`, so the carousel flows between slides.

### Games that the import misses

The import reads itch.io's public feeds, and those only list projects itch.io has indexed. New, unlisted and some other projects carry `<meta name="robots" content="noindex">` and are left out, even when the profile page shows them. Browsers may not read the profile page from another site, so these are added by link in the Projects tab:

- **itch.io links** use the project's own `data.json`. It has the title, cover, tags and authors, but no tagline, platforms or date, so the app asks for those.
- **Steam links** go through `r.jina.ai` (`STEAM_READER` in `js/config.js`), because Steam blocks browser requests. It is only contacted when someone adds a Steam link. Artwork loads straight from Steam.

### Request limits

itch.io and `wsrv.nl` both answer 429 to bursts of requests. Requests are queued and retried, so a profile with many projects takes a little longer to fill in.

## Third-party parts

- Fonts in `fonts/`: SIL Open Font License, texts in `fonts/licenses/`
- Icons: [Lucide](https://lucide.dev), ISC
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT
