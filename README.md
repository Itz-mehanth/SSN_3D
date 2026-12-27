<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/logo-white.svg" />
    <img src="apps/web/public/brand/logo.svg" alt="SSN World" height="72" />
  </picture>
</h1>

[![Giant letters reading SSN stand among the campus trees beside the clock tower](apps/web/public/brand/preview.jpg)](https://campus.ssncc.in/)

**Walk, drive and meet other people around SSN College of Engineering in 3D, right in your browser. Nothing to install.**

[Live demo](https://campus.ssncc.in/) · [Roadmap](#roadmap) · [Contributor TODO](TODO.md) · [Contribute](#contributing) · [Report an issue](https://github.com/Itz-mehanth/SSN_3D/issues)

SSN World is a 3D model of the SSN campus in Kalavakkam, Tamil Nadu, built by students from real map data. It opens on phones and computers from a link.

- **Explore:** walk around, or take a car, auto-rickshaw, college bus, race car, motorcycle or bicycle.
- **Meet people:** see other visitors live, chat, ride together, and send an invite link that puts friends right next to you.
- **Share it:** save an upright video clip or a photo, or place a scale model of the campus on your table in AR.

It is still being built, so some details are missing or wrong. This is an independent student project, not an official SSN website, survey or navigation service.

## Why this project exists

We want students, alumni and prospective students to explore the campus virtually. We also want to create a reusable pipeline for turning real geographic evidence into efficient interactive 3D environments. The largest current bottleneck is accurate, reusable source data, not simply generating more geometry.

## Current features

| Feature | Status |
| --- | --- |
| Geographic foundation | Pinned OpenStreetMap snapshot, the college's submitted site plans, dated satellite pictures and students' corrections, in local metres. Each item says what was seen, told or guessed |
| Campus viewer | Aerial, plan, landscape and driving modes; landmark selection and mobile controls |
| Architecture | 123 buildings raised in the browser from their footprints. 45 were found in satellite pictures and one is an estimate. Floors follow the college's papers where they give them |
| Hostels | Gents 1 to 9 (with 9A and 9B) and the girls' hostels, with messes, walks and courts |
| Places | 96 places to visit: departments, 13 food spots, 22 hostels and homes, 13 sports places, and landmarks |
| Neighbourhood | The wall round the campus, the road outside, houses, power lines and the lake |
| Landmarks | Clock Tower, Water Fountain garden, main gate, library, cafe and open-air theatre |
| Landscaping | CDC pilot, Vama Sundari Park, procedural palms, broadleaf trees, shrubs, grass and textured surfaces |
| Vegetation expansion | Main Road depth bands, CSE/IT planting, cricket/football margins and thirteen supplementary internal road corridors; estimated placement |
| Driving | Hatchback, auto-rickshaw, college bus, racer, motorcycle and bicycle; map, chase cameras, keyboard, touch and gamepad |
| AR | A scale model of the campus to place on a table, on Android, iPhone and headsets: [/ar](https://campus.ssncc.in/ar/) |
| Directions | Choose a place from the map or the list and yellow arrows on the ground lead to it, on foot or by road. The route is worked out over walkable ground |
| Guided tour | All 89 places in the list, section by section, with captions and voice, watched from above or walked. Start it from the first screen or the Places list |
| Time of day | Dawn, morning, dusk and night. The site opens at the visitor's own hour |
| Multiplayer | Live rooms of about 12 people, text chat, friends, gestures, shared rides, friendly fights that can be turned off, and blocking and reporting: [docs/SAFETY.md](docs/SAFETY.md) |
| Invites and sharing | Invite links that work for a day or two, video clips and photos made in the browser |
| Opening | The campus draws itself as a blueprint, then turns real. Add `?build` to the address to replay it |
| News | A news list, with notifications for people who turn them on |
| Food counters | Walk up to any of ten food places for its menu, buy with the money earned from jobs and watch the food being eaten. Menus and prices are made up for the game |
| Campus life | Traffic, students who talk, six jobs, campus security, car radio, monsoon rain and a passing day |
| Rendering | Shared instanced geometry, spatial tree batches, procedural textures, daylight and haze |
| Validation | Geographic and asset checks, integration tests, Playwright smoke tests and screenshot capture tooling |

### Campus world

![The campus from the air, with the clock tower in the middle](reports/visual-qa/world-home.jpg)

The campus is generated in the browser from the mapped footprints: window bays, parapets, roofs, solar rows, kerbs, lamps, lawns and about 28,000 plants. How it works, what is measured and what is estimated: [docs/WORLD.md](docs/WORLD.md).

| Clock tower at night | Water Fountain garden |
| --- | --- |
| ![Clock tower at night](reports/visual-qa/world-night.jpg) | ![Water Fountain garden](reports/visual-qa/world-fountain.jpg) |
| ![The main gate](reports/visual-qa/world-gate.jpg) | ![Clock tower at dawn](reports/visual-qa/world-dawn.jpg) |
| ![Loading screen](reports/visual-qa/world-splash.jpg) | ![Driving in the rain](reports/visual-qa/world-drive.jpg) |

![Scale model of the campus for AR](apps/web/public/ar/poster.jpg)

Useful URL parameters: `?place=clock-tower`, `?light=dawn`, `?light=day`, `?light=sunset` or `?light=night`, `?weather=rain` or `?weather=clear`, `?view=drive`, and `?cam=x,y,z,tx,ty,tz` for an exact camera.

## Quick start

Requirements: Node.js 22.12+ within the Node 22 series, npm 10 (pinned 10.9.4), and a WebGL 2 capable browser.

```bash
git clone https://github.com/Itz-mehanth/SSN_3D.git
cd SSN_3D
npm ci
npm run doctor
npm run dev
```

Open the URL printed by Vite. On Windows PowerShell, use `npm.cmd` if script execution policy blocks npm. The dev command normalizes the checked-in geographic snapshot and builds the Sculta assets automatically.

### Controls

- From the air: drag to look around, scroll or pinch to zoom, tap a label to visit it.
- On foot: W A S D or arrows to move, Shift to run, Space to jump, E to get in or ride, T to talk, B for gestures.
- Driving: W/S to go and reverse, A/D to steer, Space for the handbrake, G for the horn, Q for the radio, C for the camera.
- Anywhere: M for the map, J for a nearby job, N to mute, H for the full list. Touch controls and gamepads are supported.
- Direct driving URL: [/?view=drive](https://campus.ssncc.in/?view=drive).

## Technology and architecture

React, TypeScript, Vite, Three.js, React Three Fiber, Supabase (multiplayer and notifications), Sculta 3D (0.4.7), GLB/glTF, proj4, polygon-clipping, Node.js and Playwright.

```text
Geographic evidence + licensed reference imagery
                |
      normalize-campus.mjs
                |
   local-metre map + landscape placements
                |
 Sculta sources / supplied GLBs -> asset validation
                |
        React / Three.js viewer
```

| Location | Responsibility |
| --- | --- |
| `apps/web/src/campus.tsx` | Viewer UI, navigation and controls |
| `apps/web/src/campus-scene.tsx` | Campus scene and geometry |
| `apps/web/src/landscape-scene.tsx` | Vegetation, materials and landscape rendering |
| `scripts/normalize-campus.mjs` | Geographic normalization and generated dataset |
| `scripts/pilot-landscape.mjs` | Pilot and campus planting generation |
| `scripts/park-landscape.mjs` | Park paths and planting |
| `scripts/campus-models.mjs` | Exterior model intake and footprint fitting |
| `scripts/build-assets.mjs` | Sculta compilation and asset checks |
| `apps/web/src/world/` | The campus itself: buildings, hostels, water, light, plants and furniture |
| `data/campus/` | Source map, planting configurations and geographic evidence |
| `assets/source/sculta/` | Procedural 3D source assets |
| `tests/` | Integration and browser validation |
| `docs/` | Status, provenance and toolchain |

World coordinates use metres, +X east, +Y up and -Z grid north. Preserve the established coordinate transforms; do not move buildings or roads to make an asset fit visually.

## Roadmap

### P0 — Data acquisition and accuracy (highest priority)

- [ ] Audit existing data and asset redistribution rights.
- [ ] Acquire appropriately licensed georeferenced aerial imagery or an authorized campus survey.
- [ ] Map missing building footprints, road widths, paths, parking and open ground.
- [ ] Digitize canopy boundaries; distinguish woodland, landscaped avenues and open lawns.
- [ ] Obtain verified exterior photos, dimensions, orientation and building heights.
- [ ] Collect terrain elevation and drainage information.
- [ ] Add machine-readable provenance, uncertainty and validation for each new dataset.

### P1 — Complete campus reconstruction

- [x] Initial campus map, landmark models and CDC pilot.
- [x] Initial sports margins and internal roadside vegetation expansion.
- [ ] Complete canopy coverage in research, hostels, staff quarters, management, academic blocks and rear woodland.
- [ ] Model remaining facilities: library, research facilities, hostels, sports complexes, gym, food courts and open-air theatre.
- [ ] Improve existing facade geometry, textures, signage and entrance details using verified references.
- [ ] Extend street furniture, paths and landscaping across campus.
- [ ] Replace flat terrain with validated elevation data.

### P2 — Visual fidelity and exploration

- [ ] Improve PBR materials, foliage LOD, lighting and shadows.
- [x] Walking around the campus on foot.
- [x] Add drone exploration and guided tours.
- [ ] Improve vehicle physics and accessibility of mobile controls.
- [x] Time of day, weather and ambient audio.

### P3 — Performance and release

- [ ] Profile desktop and real mobile devices; target 60 FPS desktop and 30 FPS mobile (not measured guarantees).
- [ ] Add progressive asset streaming, compressed textures/GLBs and distance-based LOD.
- [ ] Add automated regression checks for geometry, collisions, rendering and accessibility.
- [ ] Complete dataset approval and public release checks.

## Contributing

**Start here: [Detailed contribution guide](CONTRIBUTING.md)** — exact folders, model registration, reference photo submissions and validation steps.

You do not need to be a programmer to contribute. Campus knowledge, original photographs, GIS experience, 3D modelling, testing and documentation are equally valuable.

| Track | Suggested first contribution |
| --- | --- |
| Campus data / GIS | Verify a single building footprint or road against a reusable source |
| Photography | Provide permission-cleared exterior reference photos with location and date |
| 3D modelling | Model one verified building or prop in Sculta or another GLB-capable tool |
| Computer vision | Prototype canopy segmentation using licensed imagery |
| Frontend | Improve mobile navigation, accessibility or hotspot UX |
| Graphics | Profile instancing, LOD, texture memory or shadow cost |
| QA | Report a reproducible visual mismatch with location and screenshot |
| Documentation | Improve setup, provenance or contributor instructions |

### Contribution workflow

1. Check existing issues and open one describing the proposed change and evidence.
2. Fork the repository and create a focused branch, e.g. `git switch -c feat/library-reference`.
3. Make the smallest useful change, preserving unrelated geometry and behavior.
4. Record source, date, license, coordinates and uncertainty for geographic or visual changes.
5. Run the relevant checks below; include the results and before and after pictures in the PR. The pictures are required for anything visible.
6. Open a pull request explaining scope, limitations and any remaining work.

### Evidence-first rules

- Never invent a named building's exterior from interior-only photos or an unverified location.
- Distinguish mapped, measured, reference-guided and procedural estimates.
- SSN's May 2023 greenery inventory covers 45 zones and 19,316 aggregate entries; it is not a geocoded tree census. Do not treat all entries as trees.
- Keep roads, buildings, pitches, water and verified open spaces clear of new vegetation.
- Do not commit scraped imagery, proprietary models, private student information, credentials or restricted campus details. Publicly viewable does not mean redistributable.
- Obtain appropriate permission for campus photography or drone surveys. Avoid identifiable people and private interiors.
- Prefer original or explicitly licensed assets; document attribution and license separately from code.

## Verification

```bash
npm run data:normalize
npm run world:verify
npm run assets:build
npm run assets:validate
npm test
npm run test:e2e
npm run build:demo
```

Browser tests use installed Google Chrome; set `SSN_BROWSER_CHANNEL=msedge` to use Edge (PowerShell: `$env:SSN_BROWSER_CHANNEL = 'msedge'`). Run `npm run qa:capture` to refresh visual QA captures. The static demo output is `apps/web/dist/`.

**Important:** `npm run build` intentionally requires an approved campus dataset. Use `npm run build:demo` for development and demo deployment; do not bypass the production approval gate.

## Documentation and sources

- [Detailed project status](docs/STATUS.md) — historical implementation and verification records.
- [Data provenance](docs/DATA-PROVENANCE.md) — geographic sources and reference requirements.
- [Building evidence](docs/building-evidence.md): what each building is based on.
- [Pinned toolchain](docs/TOOLCHAIN.md).
- [Original master plan](SSN-WORLD-CODEX-MASTER-PLAN.md).
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) — geographic data, ODbL.
- [SSN campus greenery inventory](https://www.ssn.edu.in/wp-content/uploads/2025/02/7.1.6_Details-of-Campus-Greenary.pdf) — aggregate reference data.

## License

SSN World is open source under the [MIT License](LICENSE). You can use, change and share the code, including for your own campus, as long as you keep the copyright notice.

Map data and some models come from other people and keep their own terms. [THIRD-PARTY.md](THIRD-PARTY.md) lists each one, along with the files that are not covered. Map data is © OpenStreetMap contributors, under the ODbL.

## Vision

The goal is not merely a 3D map. It is a campus that students can recognize and explore, built collaboratively from reliable evidence and accessible through an ordinary browser.
