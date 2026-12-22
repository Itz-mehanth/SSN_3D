# SSN World

**Explore SSN College of Engineering as an interactive, geographically grounded 3D campus.**

[Live demo](https://ssn-3d.vercel.app/) · [Roadmap](#roadmap) · [Contributor TODO](TODO.md) · [Contribute](#contributing) · [Report an issue](https://github.com/Itz-mehanth/SSN_3D/issues)

![The promenade and clock tower from the opening view](reports/visual-qa/world-home.jpg)

SSN World is a student-led digital twin project for the SSN campus in Kalavakkam, Tamil Nadu. Our goal is a recognizable, navigable, realistic campus that runs directly in a browser, including on mobile devices. This is an independent project, not an official survey or college navigation service.

## Why this project exists

We want students, alumni and prospective students to explore the campus virtually. We also want to create a reusable pipeline for turning real geographic evidence into efficient interactive 3D environments. The largest current bottleneck is accurate, reusable source data, not simply generating more geometry.

## Current features

| Feature | Status |
| --- | --- |
| Geographic foundation | Pinned OpenStreetMap snapshot, projected local-metre coordinates, candidate boundary, building footprints, roads, paths and open areas |
| Campus viewer | Aerial, plan, landscape and driving modes; landmark selection and mobile controls |
| Architecture | Eight supplied exterior models fitted provisionally: CDC, CSE, IT, Administration, Mechanical, Main Auditorium, ECE and Biomedical |
| Landmarks | Sculta-built Water Fountain and Clock Tower |
| Landscaping | CDC pilot, Vama Sundari Park, procedural palms, broadleaf trees, shrubs, grass and textured surfaces |
| Vegetation expansion | Main Road depth bands, CSE/IT planting, cricket/football margins and thirteen supplementary internal road corridors; estimated placement |
| Driving | Car, chase camera, minimap, hotspot navigation and collision checks against mapped obstacles |
| Rendering | Shared instanced geometry, spatial tree batches, procedural textures, daylight and haze |
| Validation | Geographic and asset checks, integration tests, Playwright smoke tests and screenshot capture tooling |

These are implemented capabilities, not a claim that the latest build has been visually verified. Recent vegetation commits require fresh build and browser validation. Historic screenshots below are reference captures, not necessarily the latest appearance.

| Fountain | Clock Tower |
| --- | --- |
| ![Fountain](reports/visual-qa/campus-fountain-garden.png) | ![Clock Tower](reports/visual-qa/campus-clock-tower.png) |

### Campus world

The campus is generated in the browser from the mapped footprints: window bays, parapets, roofs, solar rows, kerbs, lamps, lawns and about 15,000 plants. How it works, what is measured and what is estimated: [docs/WORLD.md](docs/WORLD.md).

| Clock tower at night | Water Fountain garden |
| --- | --- |
| ![Clock tower at night](reports/visual-qa/world-night.jpg) | ![Water Fountain garden](reports/visual-qa/world-fountain.jpg) |

Useful URL parameters: `?place=clock-tower`, `?light=sunset` or `?light=night`, `?view=drive`, and `?cam=x,y,z,tx,ty,tz` for an exact camera.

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

- Aerial / Plan: pan, zoom and select landmarks.
- Landscape: orbit the CDC, fountain and Clock Tower environments.
- Drive: W/S accelerate/reverse, A/D steer, Space brake, R reset. Drag to orbit; scroll or pinch to zoom. Touch pedals and hotspot navigation are available in the controls overlay.
- Ride: Walk up to the bicycle or motorcycle on the paved area beside the starting road. Press E or tap the interaction button to mount. Use W to pedal or accelerate, A/D to steer, and Space to brake. Stop before dismounting. Press I or tap the ignition button to toggle the motorcycle engine.
- Direct driving URL: [/?view=drive](https://ssn-3d.vercel.app/?view=drive).

## Technology and architecture

React, TypeScript, Vite, Three.js, React Three Fiber, Sculta 3D (0.4.7), GLB/glTF, proj4, polygon-clipping, Node.js and Playwright.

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
- [ ] Add first-person walking, drone exploration and guided tours.
- [ ] Improve vehicle physics and accessibility of mobile controls.
- [ ] Explore optional time-of-day, fountain animation and ambient audio.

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
5. Run the relevant checks below; include results and before/after screenshots in the PR.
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
- [Pinned toolchain](docs/TOOLCHAIN.md).
- [Original master plan](SSN-WORLD-CODEX-MASTER-PLAN.md).
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) — geographic data, ODbL.
- [SSN campus greenery inventory](https://www.ssn.edu.in/wp-content/uploads/2025/02/7.1.6_Details-of-Campus-Greenary.pdf) — aggregate reference data.

## Licensing and release status

Open-source release is planned. A repository-wide code license and third-party asset rights audit are pending; no blanket redistribution permission is asserted by this README. OSM data retains its applicable ODbL terms and attribution requirements. Third-party models, photographs, institutional marks and reference data may have separate rights. Do not assume that public repository visibility grants permission to reuse all content.

## Vision

The goal is not merely a 3D map. It is a campus that students can recognize and explore, built collaboratively from reliable evidence and accessible through an ordinary browser.
