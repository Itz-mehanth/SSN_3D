# Campus world

Everything visible in the campus is generated in the browser by `apps/web/src/world/`, from data prepared at build time. No GLB is loaded for buildings, landmarks or trees.

```text
data/campus/osm-snapshot.json ─ normalize-campus.mjs ─ campus.json ─┐
data/campus/world-extras.json ──────────────────────────────────────┴ build-world.mjs ─ world.json, forest.bin,
                                                                                        ground-cover.webp, ground-light.webp
scripts/art/make-textures.py ─ apps/web/public/world-art/ (committed; needs Python only when editing the art)
```

| File | Responsibility |
| --- | --- |
| `world.tsx` | Loads the data, builds the scene, moves the shadow map, applies the time of day |
| `architecture.ts` | Raises one footprint into a building: bays, reveals, glazing, parapets, roofs, doors and sign |
| `fronts.ts` | The fronts drawn after photographs, from `data/campus/fronts.json`: steps, planters, pillars, stone balls, joints in the paving, and what of it is solid |
| `roofs.ts` | What stands on a flat roof: rooms, tanks, panels, sheets and courts, only from `data/campus/roofs.json` |
| `fountain-flow.ts`, `fountain-stone.ts`, `fountain.tsx` | Fountain: how its water moves (plain numbers, tested), its carved stone, and the five water draws |
| `landmarks.ts` | Clock tower, fountain garden, main gate, library, cafe, open-air theatre, kerbs, lamps, benches, coaches |
| `vinayakar-temple.ts` | The temple near the main gate, its paving, steps and path; all sizes are estimates |
| `seating.ts` | Where people can sit, what furniture is solid and where shopkeepers stand, read from the drawing code |
| `shops.ts`, `food-places.ts` | The shops by the flagpole and Ashwin's; the cafe, Rishabh and the stalls |
| `night.ts` | Every lamp painted into one light map that ground, walls, plants, people and vehicles read, plus the visitor's headlights. There are no live lamps, so night costs the same as day |
| `tree-models.ts`, `forest.ts` | Species geometry at two detail levels, plus impostors baked once on load |
| `grass.ts` | Grass blades ahead of the camera in two layers (one on phones), standing exactly where the ground shader paints lawn, pressed down by shoes and wheels, long beside kerbs and trunks |
| `footing.ts` | What shoes and wheels stand on: never below the lawn at 0.17 m, and on whatever is really drawn (kerbs, plinths, steps). Also the map of where grass cannot grow |
| `parked.ts` | Hatchbacks, saloons and SUVs in the marked bays, in near and far detail |
| `materials.ts`, `sky.ts` | Ground, asphalt, paving, plaster, glass and water shaders; morning, sunset and night rigs |
| `drone.tsx` | The orbit camera and its composed views |

## The living campus

`apps/web/src/life/` runs everything that moves by itself. The player, cars and crowd share one plain object (`live.ts`) that is updated every frame; anything the interface shows goes through a small store (`game.ts`).

| File | Responsibility |
| --- | --- |
| `roads.ts`, `traffic-model.ts` | Road graph and routes from the mapped roads; cars that keep left, give way and overtake |
| `crowd-model.ts` | Students who gather, stroll, look at you, move aside and talk |
| `jobs.ts` | Auto driver, Beat the bell, Coffee run, College bus, Campus lap, Lost ID cards |
| `voice.ts`, `voice-lines.json`, `public/voices/` | 160 recorded lines with subtitles, downloaded only when first spoken |
| `radio.ts`, `campus-audio.ts` | Three radio stations and every engine, footstep, bird and horn, made in the browser; no audio files |
| `effects.tsx`, `campus-life.tsx`, `hud-life.tsx` | Rain, tyre marks, markers, wiring and on-screen panels |

Voices are generated offline with `scripts/art/make-voices.py` from `scripts/art/voice-script.txt`, using [Kokoro-82M](https://github.com/thewh1teagle/kokoro-onnx) (Apache 2.0). Every character is invented; none is based on a real person. Character models are Kenney's (CC0) with outfits from `scripts/art/make-students.py`.

## The model for your table

`/ar/` is a separate, light page: a scale model of the campus that visitors turn on screen or place in their room.

| Device | What opens |
| --- | --- |
| Android with Chrome or Samsung Internet, AR headsets | WebXR, inside the page: place, move, resize and turn the model; names, night lights and moving cars (`apps/web/src/ar/session.ts`) |
| iPhone, iPad, Vision Pro | Apple's viewer with `campus.usdz`, cars included |
| Other Android browsers | Google's viewer with `campus-android.glb` |
| Computers | The model to turn on screen, and a QR code for a phone |

The model is made from the generated world, not drawn separately. After changing buildings, roads or trees (and after `npm run data:normalize`), rebuild it with one command, from PowerShell, Git Bash or Linux, and commit the result. The site build does not do this by itself, and `tests/integration/miniature.test.mjs` fails while the model is older than `world.json`, `campus.json` or `forest.bin`.

```powershell
npm run art:miniature                      # everything, about a minute and a half
npm run art:miniature -- build life pack   # only some steps, while working on the look
```

| Step (`scripts/art/miniature/`) | What it does |
| --- | --- |
| `capture` | Copies the world files, opens the live campus in Chrome, and takes its geometry and a flat picture from above. The ground outside the wall is the site's own land map; nothing is invented |
| `build` | `build.py` picks and prunes the trees, paints the smaller ones as a canopy on the ground, traces daylight, and bakes walls, roofs, water, soil and walnut into pictures |
| `life` | Car loops, lamps and names. Names are chosen in `labels.json` by the ids of the places list, most useful first |
| `pack` | Writes `campus.glb`, `campus-android.glb` and `campus.usdz`, pressing the pictures harder until each fits its size limit |
| `stills` | `still.webp`, `still-tall.webp` (shown while the model loads) and `poster.jpg` |

It needs Chrome and Python 3.13. The first run makes a virtual environment and installs the packages pinned in `requirements.txt` from PyPI: numpy 2.5.5, scipy 1.18.1, opencv-python-headless 5.1.0.95, pillow 13.0.0, embreex 4.4.0.post1, fonttools 4.69.1, brotli 1.2.1, usd-core 26.11. That and the working files live in `C:\tmp\ssn-mini` (`/tmp/ssn-mini` on Linux), never in the repository. `MINI_WORK`, `MINI_VENV`, `PYTHON` and `MINI_SITE` change the folders, the Python and the site that is photographed; without a dev server on port 5199 it starts its own and stops it again.

The phone is also running its camera and tracking, so the model is kept under 85,000 triangles and a dozen draw calls, most of them trees. If frames still come late, `session.ts` first draws fewer pixels, down to half resolution, then leaves out the smaller trees and the cars; buildings never change. Windows are painted onto plain facades instead of being modelled, and nothing is lit while it runs, because the light is already in the pictures. `names.ts` finds room for the names: none covers another or the top of another named building, and the least useful step aside.

Add `?debug` to `/ar/` to reach the model as `window.ssnAR`.

## Counting visits

`apps/web/src/analytics.ts` counts visits with Vercel Web Analytics. The free plan records page views only, so moments inside the campus are sent as page views too, each once per visit and at most 14 a visit:

| Page in the dashboard | Meaning |
| --- | --- |
| `/from/whatsapp` and others | Opened a link that ended in `?ref=whatsapp` |
| `/walk`, `/drive/hatch`, `/drive/auto`, `/drive/bus`, `/drive/two-wheeler` | How people get about |
| `/place/library` and others | First time someone reaches a place |
| `/job/bus/started`, `/job/bus/done` | Jobs taken and finished |
| `/talked`, `/photo`, `/met-someone` | Spoke to a character, opened the camera, was there with another player |
| `/stayed/1-min`, `/stayed/5-min`, `/stayed/15-min` | Time spent with the page in view |
| `/ar/`, `/ar/opened/webxr`, `/ar/placed` | AR page, camera opened, model put down |
| `/ar/speed/smooth`, `okay` or `slow` | How well a phone keeps up in AR: 27 frames a second or more, 20 or more, or fewer |
| `/speed/smooth`, `/speed/okay`, `/speed/slow` | 50 or more, 28 to 50, or fewer frames a second on the ground |
| `/problem/no-3d`, `/problem/did-not-load`, `/problem/ar-did-not-start` | Visitors it failed for: no 3D in the browser, files that never arrived, AR that would not open |
| `/problem/crashed/…`, `/problem/started-on-second-try` | The scene stopped while starting, with a few words of the error; and visits saved by the automatic retry |

Nothing is sent from localhost or with `?debug`. Everything in a link except `ref` and `utm_` tags is removed first.

## The loading screen

The markup, styles and first paint live in `apps/web/index.html`, so it appears before any script loads. `splash.ts` feeds it real progress. Its picture is rendered from this same campus: `scripts/art/splash/render.sh` exports the clock tower, trees and student, path-traces them in Blender, and writes `apps/web/public/splash/`. The SSN lettering comes from `scripts/art/make-splash.py`.

## The campus building itself

After the loading screen the campus draws itself as a blueprint, its buildings rise, and a wave turns it real (`world/reveal.tsx`). It takes 5.3 seconds the first time and plays faster after that; a tap skips it, and Menu has "Watch the campus build itself". It is left out for people who ask for less motion and for links that open somewhere else. Add `?build` to an address to always play it in full, which is handy for filming. `world/rise.ts` holds the clock that the drawing, the camera and the title share. At rest the wave is set far beyond the campus, so it changes nothing.

## Clips and photos

The red dot, or V, saves an upright 720 x 1280 clip with the campus address on it (`clip.ts`, `keepsake.tsx`, `souvenir.ts`). Computers that run at 40 frames a second or better film all the time on Balanced and High, and hand over the last 8 to 16 seconds. It stops by itself if the frame rate drops below 28 or if filming costs more than 2.5 ms a frame. Phones film from the tap, for up to 15 seconds. Clips are made in the browser and never uploaded. The MP4 packer is only downloaded when somebody saves a clip.

## The logo and the link preview

The mark is the clock tower as it stands: two blades with a gap between them, one in sun and one in shade, in the pool on the red walk. `scripts/art/brand/mark.py` draws it, and `npm run brand:build` turns it into phone and browser icons.

The picture people see when the link is shared (`apps/web/public/brand/preview.jpg`) is ray-traced from this same campus: the real buildings, trees, road and vehicles, with the letters SSN added. The letters are not in the walkable campus. `scripts/art/brand/render.sh` rebuilds it in about 25 minutes.

## Change a building

Edit its entry in `data/campus/world-extras.json`, then run `npm run data:normalize`.

- `style`: `academic`, `hostel`, `tile` (clay roof), `hall`, `auditorium`, `sports`, `admin`, `pavilion`, `cdc` or `plain`
- `floors` and `name` (lettering on the front)
- `roofwork`, copied from `data/campus/roofs.json`: what dated satellite pictures show on that roof. No entry, or an empty one, leaves the roof bare; nothing is placed by chance. Plan positions are read from the picture, heights are estimates. Hostels keep their roofs in `hostels.ts`, long roof lights in `amenities.json`. Guarded by `tests/integration/roofs.test.mjs`

## Walls, fences and hedges beside buildings

`data/campus/boundaries.json` lists each one with the dated picture or photograph that shows it and what was guessed. `apps/web/src/world/boundaries.ts` draws them all and says what they block. Add a wall only where a picture shows one. `npm test` fails when an entry has no evidence, when a road or walk runs into a wall, or when a tree stands in one.

## What is measured and what is estimated

- **Mapped:** building footprints, road and path centrelines, the campus boundary, pitches, the reservoir and Old Mahabalipuram Road come from the pinned OpenStreetMap snapshot (ODbL) at one unit per metre.
- **Estimated:** nine structures listed under `buildings` in `world-extras.json` are missing from OpenStreetMap and were placed by eye: School of Management, School of Law, the second Shiv Nadar University block, two staff blocks and four villas. Their ids start with `estimate/`. Mapping them in OpenStreetMap is the best fix.
- **Estimated:** storey counts not tagged in OpenStreetMap, storey heights, window layouts, road widths, tree positions, soil clearings, the Thiruporur bypass, salt pans, and everything beyond the campus wall, including the fields, distant towns, reed margins of the reservoir and the cars in the car park.
- **Estimated:** Rishabh Food Court and Ashwins Store are not in OpenStreetMap. Each stands at or within 5 m of its public map pin, sized from its roof seen from above. Colours and layout follow visitors' public photos (Rishabh 2023 to 2025, Ashwins 2017) and a student's photos of Rishabh and Snow Cube (2026), so Ashwins may look different today. Rishabh's tables and basin, and Ashwins' plain name, follow a student's description. The same student gave the directions they and Metro Cafe face, and placed Metro Cafe in line with the CSE walk. All heights are guesses. Menu boards carry no real dishes or prices, and advertisements on the real boards are left out.
- **Flat ground:** no elevation survey is available yet.
- **From photographs:** the clock tower, gate, fountain garden, CDC front, hostels and academic facades follow the public galleries at [ssn.edu.in](https://www.ssn.edu.in/gallery/infrastructure/) for proportion, colour and character. No photograph is included in the repository or in any texture.

## Performance

Measured with `?debug` at 1280 × 720 in software Chrome. The totals describe the workload, not a frame rate; frame rates on real laptops and phones still need measuring.

| View | Tier | Draw calls | Triangles |
| --- | --- | ---: | ---: |
| Opening view | Balanced | 112 | 0.35 million |
| Fountain garden | Balanced | 76 | 0.39 million |
| Driving, start point | Balanced | 206 | 0.62 million |
| Driving, frames that redraw shadows | Balanced | 361 | 1.08 million |
| Opening view, phone size | Low | 101 | 0.18 million |
| Driving, phone size | Low | 141 | 0.23 million |

The first visit downloads 2 to 3 MB before compression savings on code. Distant districts switch to simpler facades beyond 130 m, and the shadow map is reused in the air until the view moves. Auto quality starts from the hardware it finds, lowers resolution first, then steps down a tier if frames stay slow.
