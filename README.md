# ARC — real-time 3D eyewear (Vite + Three.js)

Scroll-driven journey: **Hero → lens portal → twilight motorcycle ride → 3D studio configurator → collection → 3D clamshell case + demo checkout.**
Everything is real-time WebGL (custom GLSL `ShaderMaterial`s). No video, no image-frame flipbook, no external audio. Three photo assets (portrait, skyline, cockpit) live in `public/assets/`.

## Run
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build -> dist/
npm run preview
```
(On a phone with Termux: `npm run build`, then `cd dist && python -m http.server 8080`.)

## Dev URL params
| URL | Jumps to |
|---|---|
| `?stage=hero` | hero (default) |
| `?stage=portal&c=0.27` | lens-portal dive (c = scroll progress 0–1) |
| `?stage=ride&p=0.5` | motorcycle ride at 50% |
| `?stage=exit&c=0.83` | pull-back out of the lens |
| `?stage=studio&model=viper&exploded=1&engrave=J.M` | studio (add `&macro=1` for the engraving close-up) |
| `?stage=collection` | collection grid |
| `?stage=case` | 3D clamshell case + demo checkout |

## Architecture (src/)
- `main.js` – renderer, scroll (Lenis) → camera choreography, input, UI, state, quality governor.
- `glasses.js` – procedural multi-part eyewear (front, lenses, pads, hinges, temples, tips), metal/lens shaders, explode/fold, laser-engraving texture.
- `ride.js` – sportbike cockpit, highway, skyline, instanced traffic, streetlights, wind streaks, sky/water shaders.
- `sets.js` – hero portrait + sunset halo, studio (dome, floor), leather/suede clamshell case.
- `post.js` – half-res bloom + custom lens pass (speed warp, chromatic aberration, grain, vignette).
- `audio.js` – Web Audio synth (engine, wind, portal whoosh, clicks, laser, thud, latch, chime).
- `config.js` – models, finishes, lens tints, timeline.

### The lens portal
The ride scene is rendered to a render-target; the lens shader samples it in screen space (`uPortal` 0→1). As the camera dives to the lens the lens fills the viewport, then the engine switches to render the ride scene directly (pixel-identical hand-off). The exit is the same in reverse.

## Swapping in real assets
- **Photo assets** (`public/assets/`, loaded via `import.meta.env.BASE_URL`): `portrait.webp` (hero, transparent), `skyline.webp` (curved billboard behind the ride, top 56% of your skyline photo), `cockpit.webp` (screen-space overlay on the ride camera; green screen already keyed out). Replace the files, keep the names.
- **Glasses alignment on the portrait**: `HERO_FACE` / `HERO_PLANE` in `src/config.js` (`x,y` eye midpoint on the plane, `z` forward offset, `scale`, `dy` fine vertical nudge).
- **Dash overlay**: the HTML `#metrics` is positioned over the cockpit dash display; the rectangle is `CK.rect` in `src/ride.js`.
- **.glb eyewear**: in `buildGlasses()` (`src/glasses.js`) load a GLB with `GLTFLoader` and map your meshes to the part names `front, lensL, lensR, padL/R, hingeL/R, templeL/R, tipL/R` (the explode/fold/finish/tint API works on those groups). Assign `lensMat` to the lenses and `frameMats` to metal parts.
- **Product data** (names, prices, shapes, default finishes) lives in `src/config.js`.

## Performance
Pixel ratio capped (≤2 desktop, ≤1.5 mobile), bloom at half-res, MSAA off on mobile, and an FPS governor that lowers pixel ratio / traffic density / bloom below ~40 FPS. `prefers-reduced-motion` reduces warp, shake and spring overshoot.
Note: screenshots were verified with a software renderer; real-GPU FPS has not been measured.

## Persisted
Bag and per-model builds are stored in `localStorage` (`arc.bag`, `arc.builds`).

## Deploy (Netlify or Vercel)
Both configs are included (`netlify.toml`, `vercel.json`). Import the repo and keep the defaults:
- Build command: `npm run build`
- Output / publish directory: `dist`
- Node 20.19+ (22 recommended; `.nvmrc` is included)
Do NOT publish the repo root — `index.html` there is the unbuilt source and shows as unstyled text.
