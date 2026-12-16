# SSN WORLD — Codex Master Project Plan

**Version:** 1.0 · December 16, 2026  
**Project:** A geographically grounded, beautifully art-directed, explorable 3D recreation of SSN College of Engineering, Tamil Nadu, India.  
**Primary workflow:** Code-first, Sculta (Forma) + Three.js, no Blender dependency.  
**Audience:** Codex running locally in VS Code, project maintainers and campus contributors.  
**Status:** Implementation specification, not a completed or surveyed digital twin.

---

## 0. Read this first — instructions for Codex

You are the lead 3D technical artist, GIS engineer, rendering engineer and frontend engineer for this project. Build a real working application and a reproducible asset factory, not a mockup, slideshow, generic university scene or single enormous GLB.

Read this entire file before editing. Inspect the repository and existing work first; do not overwrite useful files. If starting from an empty folder, initialize the structure in §4. Create a root `AGENTS.md` with the non-negotiable rules below and a living `docs/STATUS.md` recording completed work, evidence, blockers and the next action. Follow the phase gates in §16. Do not claim a milestone is complete without running its tests and examining its visual outputs.

### Non-negotiable rules

1. **No Blender, Unity or Unreal Engine required.** Sculta is the primary architecture/prop modelling engine; Three.js handles rendering and environmental scene composition. Use other small CLI tools or direct mesh generation when appropriate. Do not silently introduce a heavyweight DCC application.
2. **Recreate SSN, not an imaginary university.** Use verified coordinates, footprints, labels, real photographs and measured or explicitly estimated dimensions. Missing data must be labelled, never fabricated as confirmed fact.
3. **Visual quality is a deliverable.** Avoid generic box buildings, flat grass, plastic materials, monotonous vegetation, overdone bloom, excessive fog and boilerplate UI. Architecture should be recognizable without labels.
4. **Build offline-capable, deterministic pipelines.** Pin dependencies and Sculta version after validation. Store source scripts, input manifests, random seeds and content hashes. Do not regenerate geometry on the visitor's device unless a feature specifically requires it.
5. **Preserve semantic structure.** Buildings, landmarks, routes, material slots, collision meshes and zones have stable IDs. No giant boolean union or monolithic campus GLB.
6. **Prefer existing, appropriately licensed photographic textures and authored models.** No AI-generated campus photography or invented facade imagery masquerading as real references. Use real visual evidence, not AI image substitutes. Do not extract proprietary Google Earth models or imagery for redistribution.
7. **Quality gates before expansion.** First validate a single model, then a reference-grounded 100 × 100 m pilot zone, then expand. Do not postpone performance, mobile, or scale validation until the end.
8. **Keep implementation local and practical.** Windows PowerShell is the primary operator environment; support macOS/Linux where practical. Never require an API key for the base experience. Never execute an unreviewed remote shell script. Inspect external skills and docs before adopting them.
9. **Be honest about evidence.** If mapping or source downloads fail, preserve the blocker and use a conspicuously marked synthetic fixture solely for testing. Never publish it as surveyed campus geometry.
10. **Finish each phase with runnable code, tests, screenshots and a brief handoff.** Ask for campus photos or measurements only where necessary; continue independent tasks using documented assumptions. Do not invent successful tool executions or performance results.

### Product priorities

P0: geographic correctness, recognizable exterior architecture, beautiful pilot zone, smooth aerial and walking experience, reliable asset pipeline.  
P1: campus-wide exterior coverage, search and walking navigation, mobile controls, cinematic tours.  
P2: weather/time presets, selected interiors, memories, VR, optional photographic reconstruction.  
P3: multiplayer and expanded community features; only after the core is proven.

## 1. Product vision and experience

Build an interactive campus digital twin with the visual care of high-end architectural visualization and the responsiveness of a lightweight open-world game. SSN's officially described 230-acre campus is roughly 0.93 km²; verify the actual project boundary from the campus plan or authorized GIS data rather than treating this area as a square.

The experience should support an incoming student exploring buildings, an alumnus revisiting familiar places, and a current student finding a destination. It should feel like an actual place, not a collection of generic assets.

### Core modes

| Mode | Experience | Priority |
|---|---|---|
| Explore | Orbit, pan and zoom across a coherent aerial campus; choose a named building | P0 |
| Walk | Ground-level first-person movement with collision and terrain following | P0 |
| Search | Search confirmed departments, public landmarks and destinations; fly camera to result | P1 |
| Navigate | Select start and destination; see accessible/public walking route on campus | P1 |
| Cinematic | Authored camera tours, tasteful transitions, photo mode | P1 |
| Time of day | Daylight and golden hour initially; optional night/rain later | P1/P2 |
| WebXR | Opt-in VR via compatible browsers and devices, comfort locomotion | P2 |
| Memory mode | Moderated student/alumni stories and consent-cleared photos | P2 |

Do not implement accounts, chat, multiplayer, AI guides or a database before P0/P1 unless the project owner explicitly changes scope. The first version should be hostable as static files.

### Visual design direction

- **Style:** architectural stylized realism, not low-poly toy style and not a promise of photorealism. Prioritize the real silhouettes, facade rhythms, greenery and spatial layout.
- **Architecture:** sunlit off-white or warm neutral materials only where verified; concrete roughness, shaded recesses, believable glass, accurate window proportions, rooflines and signage.
- **Environment:** Tamil Nadu tropical vegetation based on reference images, varied canopy sizes, real path edges, kerbs, shaded seating and landscape boundaries. Avoid randomly scattering trees into roads or buildings.
- **Lighting:** daylight with plausible sun/shadow direction; warm golden-hour preset; soft ambient fill from an environment map; restrained exposure and contrast.
- **Interface:** discreet light/glass-inspired controls with legible text, understated typography, map/search panel and mode controls. The scene is the hero. Avoid excessive translucency that compromises readability.
- **Motion:** slow, deliberate camera easing for transitions, responsive walking, reduced-motion option. Disable cinematic depth-of-field while navigating or reading labels.
- **Audio:** opt-in ambient nature/campus sound, no autoplay with audio; licensed or self-recorded material; volume and mute controls.

## 2. Architecture overview

```mermaid
flowchart TD
  A[Authorized campus maps / OSM / photos / survey] --> B[GIS ingestion and provenance]
  B --> C[Canonical campus model in local metres]
  C --> D[Building and prop specifications]
  D --> E[Sculta scripts and reusable components]
  E --> F[Strict CLI compile + previews + GLB]
  C --> G[Direct terrain / roads / paths / placement meshes]
  H[Licensed PBR textures and vegetation assets] --> I[Asset optimization and validation]
  F --> I
  G --> I
  I --> J[Versioned asset catalog and chunk manifests]
  J --> K[Three.js / React Three Fiber world runtime]
  K --> L[Explore / Walk / Search / Navigation / Tours]
  K --> M[Desktop / mobile / later WebXR]
  N[Reference comparisons and QA] --> D
  N --> I
  K --> N
```

The authoritative data is the campus data plus modelling specifications. Sculta source and optimized GLBs are derived assets. World placement and runtime state are separate from geometry generation. A single building can be regenerated without rebuilding the rest of campus.

### Why Sculta rather than Blender

Sculta is a lightweight Rust/WASM modelling kernel with agent-friendly textual modelling and CLI/MCP workflows. It is well suited to exact hard-surface architectural parts, repeated modular structures, Boolean openings, and deterministic asset generation. It is not a full game engine, organic sculptor, texture painting suite, GIS package, or guaranteed replacement for all DCC workflows. Its executable size does not imply arbitrary complex geometry is cheap to generate.

Use Sculta for facade modules, custom architecture and monuments. Use direct Three.js/buffer geometry or a small geometry library for irregular terrain, roads and polygon triangulation. Use existing licensed meshes for trees and complex organic forms. Use real rendering in Three.js, not Sculta preview images as the final website.

## 3. Technology decisions and official sources

Do not guess library APIs. At bootstrap, read the official docs, resolve compatible current versions, pin package versions/lockfile and record them in `docs/TOOLCHAIN.md`. Do not upgrade mid-phase without a reason and tests.

| Layer | Preferred choice |
|---|---|
| Local tooling | Node.js supported LTS, npm workspaces, TypeScript, Python 3 optional for GIS |
| UI | React, Vite, TypeScript, CSS custom properties |
| Renderer | Three.js WebGL renderer (WebGL2), React Three Fiber, Drei selectively |
| Geometry | Sculta CLI (`sculta-3d` npm WASM or native Rust executable) |
| Spatial data | GeoJSON RFC 7946, proj4 or pyproj; Shapely optional for GIS repair |
| Triangulation | earcut or tested equivalent; handles holes |
| Physics | Rapier via compatible R3F integration or direct adapter |
| Camera | Three.js controls + custom state machine; GSAP optional for authored transitions |
| State | Zustand or simple typed store; per-frame data outside React state |
| Validation | Zod, glTF validator, unit/integration tests |
| GLB optimization | glTF Transform, meshoptimizer, KTX2/Basis optional with installed tooling |
| Tests | Vitest, Playwright, deterministic camera snapshots |
| Deployment | Static site + same-origin assets initially, optional object storage/CDN for world chunks |
| Optional VR | Three.js WebXR / compatible R3F XR package after walking is stable |

### Reference links (recheck at setup)

- Sculta repository: https://github.com/wrong-nebula/sculta
- Sculta agent setup: https://github.com/wrong-nebula/sculta/blob/main/docs/agent-setup.md
- Sculta official skill: https://github.com/wrong-nebula/sculta/blob/main/SKILL.md
- Sculta language reference: https://github.com/wrong-nebula/sculta/blob/main/docs/reference/language-and-formats.md
- Three.js: https://threejs.org/docs/
- GLTFLoader: https://threejs.org/docs/pages/GLTFLoader.html
- React Three Fiber: https://r3f.docs.pmnd.rs/
- Drei: https://drei.docs.pmnd.rs/
- Rapier: https://rapier.rs/docs/
- glTF Transform: https://gltf-transform.dev/
- glTF Transform CLI: https://github.com/donmccurdy/glTF-Transform/tree/main/packages/cli
- glTF Validator: https://github.com/KhronosGroup/glTF-Validator
- glTF format: https://www.khronos.org/gltf/
- Vite: https://vite.dev/guide/
- Playwright: https://playwright.dev/
- OpenStreetMap: https://www.openstreetmap.org/ ; license https://www.openstreetmap.org/copyright
- Overpass: https://wiki.openstreetmap.org/wiki/Overpass_API ; https://overpass-turbo.eu/
- GeoJSON: https://www.rfc-editor.org/rfc/rfc7946
- Official SSN campus map: https://www.ssn.edu.in/campus-map/
- Poly Haven (CC0 assets, verify individual source): https://polyhaven.com/
- ambientCG: https://ambientcg.com/
- Optional reconstruction: https://github.com/colmap/colmap ; https://github.com/playcanvas/supersplat
- Optional capture permissions/airspace information: https://digitalsky.dgca.gov.in/ (check current rules before any drone work).

## 4. Repository structure

```text
ssn-world/
  AGENTS.md
  SSN-WORLD-CODEX-MASTER-PLAN.md
  README.md
  package.json
  package-lock.json
  .gitignore
  .agents/skills/
    sculta/SKILL.md                 # reviewed upstream version, pinned provenance
    campus-gis/SKILL.md             # create from this plan
    campus-architecture/SKILL.md
    campus-environment/SKILL.md
    campus-visual-qa/SKILL.md
    campus-performance/SKILL.md
  docs/
    STATUS.md
    TOOLCHAIN.md
    DATA-PROVENANCE.md
    ART-DIRECTION.md
    PERFORMANCE.md
    DECISIONS.md
    CONTRIBUTING.md
  data/
    raw/                           # immutable input snapshots, not necessarily public
    normalized/                    # local-coordinate campus features
    surveys/                       # authorized measurements and confidence records
    buildings/                     # one specification per building
    zones/                         # pilot and campus zone boundaries
    routes/                        # verified public pedestrian network
    fixtures/                      # synthetic, explicitly flagged test world
  references/
    index.json                     # source, permission, view, asset ID, date
    architecture/
    landscape/
    art-direction/
  assets/
    source/sculta/
      components/
      buildings/
      landmarks/
      props/
    source/textures/
    source/external/
    registry.json                  # source rights and identity of every asset
    generated/raw/                 # strict builds
    generated/optimized/           # content-addressed GLBs, LODs, colliders
    previews/                      # Sculta and runtime screenshots
  packages/
    schemas/                       # shared Zod schemas, data types
    geo/                           # CRS conversion, geometry cleaning, fixtures
    asset-pipeline/                # Sculta adapter, generation, glTF validation
    world-builder/                 # placement, roads, terrain, chunk manifests
    world-runtime/                 # loaders, streaming, LOD, physics, navigation
  apps/web/
    src/
      app/
      scene/
      camera/
      controls/
      rendering/
      environment/
      ui/
      state/
      styles/
    public/world/                  # published generated world assets ONLY
    tests/
  scripts/
    bootstrap.mjs
    doctor.mjs
    fetch-campus.mjs
    normalize-campus.mjs
    build-assets.mjs
    build-world.mjs
    verify-world.mjs
    capture-qa.mjs
  tests/
    fixtures/
    integration/
  reports/
    asset-builds/
    visual-qa/
    performance/
```

Large raw photos and generated assets should be ignored by Git or tracked with an appropriate large-file strategy; never commit private images, credentials, or arbitrary cache binaries. Include a small licensed test fixture so a new contributor can run the project without access to private campus materials. Publish only intentionally approved assets.

## 5. Local installation and toolchain qualification

Assume Windows PowerShell and VS Code with Codex. Check before installing; do not force a global environment change. All snippets are intended commands, not evidence they were executed when this plan was authored.

```powershell
node --version
npm --version
git --version
python --version
# Optional native Sculta build only if WASM is insufficient:
rustc --version
cargo --version
```

Create root `package.json` with workspaces `apps/*` and `packages/*`. Scaffold the web app in its empty target directory with a compatible Vite React TypeScript template (or create files directly); do not overwrite existing source. Install Sculta and glTF Transform as project dev dependencies after checking their npm metadata; record versions.

```powershell
npm view sculta-3d version
npm view @gltf-transform/cli version
npm install --save-dev --save-exact sculta-3d @gltf-transform/cli
npx --no-install sculta-3d --help
npx --no-install sculta-3d spec
npx --no-install sculta-3d eval --help
npx --no-install gltf-transform --help
```

If npm packaging or executable names differ, inspect the installed package's `bin` metadata and official setup guide; do not invent a CLI. Use native Rust build or official release as fallback, pin the release/commit, and document why. Do not require both engines. On Windows, resolve `.cmd` wrappers safely or invoke the verified Node entrypoint using `spawn` without untrusted shell interpolation.

Download/read the Sculta upstream agent skill and reference at the pinned revision. Save the reviewed skill to `.agents/skills/sculta/SKILL.md` and record source and hash. The installed tool's `spec` is authoritative for syntax. MCP is optional; CLI automation is the baseline and should work without an MCP connection.

### First compile smoke test

Create `tests/fixtures/sculta/smoke.sculta`:

```text
units("m")
base = box(4, 2, 0.4) | mat("concrete", color=(0.9, 0.88, 0.82), roughness=0.85)
post = box(0.4, 0.4, 2.5) | mat("post", color=(0.8, 0.8, 0.76), roughness=0.75)
```

This deliberately tests simple multi-part export and is not a finished architectural assembly. Adapt syntax to the installed `spec` if necessary. Create the output directory first.

```powershell
npx --no-install sculta-3d eval --strict --scene --out assets/previews/smoke.glb --render assets/previews/smoke.png tests/fixtures/sculta/smoke.sculta
npx --no-install gltf-transform inspect assets/previews/smoke.glb
```

Verify both scene parts, material distinction, dimensions and metre scale. Follow with an actual transform/placement test, a Boolean-cut window opening, and a footprint extrusion test using the installed language spec. Sculta uses a Z-up modelling convention; GLB uses Y-up; confirm the exporter conversion with an asymmetric axis fixture. Do not apply a second conversion blindly. If multipart output or material export fails, investigate before continuing; scene assembly in Three.js is an allowed fallback if documented and validated.

### Runtime smoke test

Load smoke GLB in a real browser, set a floor plane/grid in metres and an orbit camera. Render a fixed camera screenshot. Confirm no console errors, correct up axis, correct material slots and correct unit size. Use a runtime preview to assess visual appearance; the Sculta PNG is for mesh inspection only.

## 6. Campus data acquisition, accuracy and provenance

### 6.1 Source hierarchy

| Source | Use | Rules |
|---|---|---|
| College-approved campus master plan / survey | Primary boundary, footprints, building identities and measured dimensions | Request permission and publication scope; keep confidential material private |
| Official campus map | Landmark identities and rough layout | Do not assume it is metrically accurate or openly licensed; cite/obtain rights |
| OSM vector data | Candidate footprints, road/path geometry and tags | Preserve raw snapshot and attribution; verify coverage and licensing obligations |
| Self-captured campus photographs | Facades, landscaping, entrances, roof silhouettes and textures | Campus permission where needed; avoid identifiable people/private areas |
| Measured site observations | Floor counts, heights, road widths, key dimensions | Record method, uncertainty and date |
| Authorized elevation or orthophoto data | Terrain and validation | Verify license, resolution, access and redistribution rights |

Do not build off proprietary map screenshot textures. Google maps/earth may have usage restrictions; do not scrape, extract or package their tiles/3D models. Do not assume official campus photos are free to redistribute. If an image is for internal reference only, mark it accordingly and do not include it in the public site.

### 6.2 Discover the actual campus extent

1. Locate SSN College of Engineering in Kalavakkam using reliable sources; distinguish it from other institutions and nearby unrelated features.
2. Identify a candidate campus polygon from a permitted dataset or trace a college-authorized plan with a known scale/control points.
3. Verify boundary and north orientation against actual landmarks and at least 3 surveyed or reliable map anchors where possible. Record uncertain boundary sections.
4. Save canonical `data/normalized/campus-boundary.geojson` in WGS84, plus metadata. Until verified, use a candidate AOI and mark it approximate.
5. Query OSM features using the approved/candidate polygon or a tightly bounded bbox. Never make up a numeric boundary just to proceed.

Example Overpass template (replace placeholders with validated coordinates, do not execute literally):

```text
[out:json][timeout:60];
(
  nwr["building"](SOUTH,WEST,NORTH,EAST);
  way["highway"](SOUTH,WEST,NORTH,EAST);
  nwr["leisure"](SOUTH,WEST,NORTH,EAST);
  nwr["landuse"](SOUTH,WEST,NORTH,EAST);
  nwr["natural"](SOUTH,WEST,NORTH,EAST);
  nwr["waterway"](SOUTH,WEST,NORTH,EAST);
  nwr["amenity"](SOUTH,WEST,NORTH,EAST);
  nwr["barrier"](SOUTH,WEST,NORTH,EAST);
);
out geom;
```

Use one bounded acquisition, caching, retries with backoff, and endpoint usage policies. Convert relations and multipolygons with holes correctly; clip to AOI; deduplicate IDs; don't silently drop malformed geometry. Retain source timestamps, OSM IDs, original tags and geometry. Do not query a public Overpass endpoint on every visitor request. Store data snapshot license/attribution and evaluate ODbL obligations for the derived database versus produced works; get advice before publishing if uncertain.

### 6.3 Coordinates and scale

- Store source GeoJSON coordinates as `[longitude, latitude]` (EPSG:4326).
- Use a verified local metric projected CRS (e.g. WGS84 / UTM zone 44N, EPSG:32644 if appropriate for the actual site). Confirm area of use and coordinate transform at setup.
- Define stable world origin `E0,N0,H0`, near the site centre. Never change after asset placement begins without a migration.
- World convention: metres, Three.js Y-up; `x = E - E0`, `z = -(N - N0)`, `y = H - H0`. North is negative Z; east is positive X.
- Keep geodetic GeoJSON and local-metre geometry in distinct files/formats. Do not label projected geometry as RFC 7946 GeoJSON. Use typed JSON local geometry with explicit CRS metadata.
- Sculta local building origin: agreed base-level footprint anchor, documented facade orientation and pivot. Store building placement separately. Confirm axis mapping and rotation signs via known anchor tests.
- Terrain elevation and building bases must share one height datum. If no reliable terrain, use explicitly approximate flat/graded terrain and avoid fake elevation measurements.
- Validate round trip, anchor distances, polygon winding and holes, and display north arrow in QA views.

### 6.4 Accuracy statuses

Every site feature has `geometryStatus`: `surveyed`, `verified_reference`, `map_derived`, `estimated`, or `synthetic_fixture`; independent `appearanceStatus` with same applicable values; confidence/uncertainty notes and source IDs. Do not use an arbitrary probability as if statistically calibrated. Never replace measured data with a generated guess. Show approximation status in building detail where meaningful and exclude synthetic objects from production.

### 6.5 Field capture checklist

For each building (publicly permitted areas only):
- Front, back and both sides, two oblique photos and contextual views; include reference IDs and date.
- Floor count, footprint outline, height or approximate range, facade bay count and spacing.
- Entrance position, stairs/ramps, column dimensions, window type, roof/parapet, sign placement.
- Reference scale such as a measured doorway or known survey distance; do not infer exact metres from a single perspective image.
- Detail crops of materials and nearby vegetation with rights confirmed.
- Avoid faces, vehicle plates, private hostel interiors, restricted facilities; redact metadata and personal information in public assets.

Drone capture is optional and never required for P0. Obtain institutional approval and comply with current airspace and drone rules before flight. Don't publish restricted areas or private details. A ground-photo workflow is sufficient for stylized exterior fidelity.

### 6.6 Asset/reference registry

```json
{
  "id": "ref-example-001",
  "kind": "photo",
  "sourceType": "self_capture",
  "sourceUrl": null,
  "localPath": "references/architecture/example/front.jpg",
  "capturedAt": null,
  "rights": {"license": "permission_pending", "publicRedistribution": false},
  "featureIds": ["example-building"],
  "view": "front",
  "notes": "Illustrative entry only; replace with verified capture."
}
```

Check every published asset against the registry. Retain attribution and license files in deployment. Avoid publishing raw source photos unless rights and privacy allow.

## 7. Canonical schemas and data contracts

Implement shared runtime validation (Zod or equivalent), JSON schemas for contributions, schema version and migration notes. Examples below are synthetic, not actual SSN measurements.

### 7.1 World metadata

```json
{
  "schemaVersion": 1,
  "worldId": "ssn-world",
  "datasetId": "pilot-fixture-v1",
  "isSynthetic": true,
  "coordinates": {
    "sourceCrs": "EPSG:4326",
    "metricCrs": "EPSG:32644",
    "originENH": null,
    "units": "m",
    "up": "Y",
    "north": "-Z"
  },
  "chunkSizeM": 100,
  "initialView": {"target": [0,0,0], "position": [80,100,80]},
  "manifestUrl": "chunks/index.json"
}
```

A real release requires non-null validated origin coordinates and source provenance. Fixture uses local test origin without claiming geographic position.

### 7.2 Building specification

```json
{
  "schemaVersion": 1,
  "id": "fixture-academic-01",
  "displayName": "Synthetic Academic Block",
  "category": "academic",
  "geometryStatus": "synthetic_fixture",
  "appearanceStatus": "synthetic_fixture",
  "sourceIds": [],
  "placement": {"position": [10,0,-20], "yawDeg": 0},
  "footprintLocalXZ": {
    "outer": [[0,0],[30,0],[30,18],[0,18],[0,0]],
    "holes": []
  },
  "levels": [{"heightM":3.5},{"heightM":3.5},{"heightM":3.5}],
  "facades": [
    {"edgeIndex":0,"type":"recessed-bay","bays":8,"windowWidthM":1.8,"windowHeightM":1.4,"sillM":0.9,"materialId":"concrete-warm-white"}
  ],
  "entrances": [{"edgeIndex":0,"offsetM":15,"widthM":3,"publicAccess":true}],
  "roof": {"type":"flat","parapetHeightM":0.8},
  "detailOverrides": {},
  "lodPolicy": "standard-building",
  "notes": "Synthetic pipeline fixture, not a real SSN building."
}
```

Actual buildings need documented elevations, facade-specific parameters, irregular shapes, optional courtyards and custom scripts for exceptional geometry. Define how edge indexes follow ring orientation. Enforce positive dimensions, valid polygons and feature ID uniqueness. Allow explicit unknown fields; don't coerce unknown heights to measured heights.

### 7.3 Asset record

```json
{
  "schemaVersion": 1,
  "assetId": "fixture-academic-01",
  "sourceHash": "<sha256>",
  "buildToolVersion": "<pinned-version>",
  "pivot": [0,0,0],
  "boundsMin": [0,0,0],
  "boundsMax": [30,11.3,18],
  "lods": [
    {"level":0,"url":"assets/<hash>-lod0.glb","triangles":0,"bytes":0},
    {"level":1,"url":"assets/<hash>-lod1.glb","triangles":0,"bytes":0},
    {"level":2,"url":"assets/<hash>-lod2.glb","triangles":0,"bytes":0}
  ],
  "colliderUrl": null,
  "materialSlots": ["concrete-warm-white","glass-neutral"],
  "rightsIds": [],
  "buildStatus": "example_only"
}
```

Metrics must be computed from actual GLBs, not copied from target values. Validate coordinate bounds after compilation. Public manifest must not contain placeholders or private source paths.

### 7.4 Chunk manifest

```json
{
  "id": "x0_z-1",
  "boundsXZ": [0,-100,100,0],
  "assets": [
    {"featureId":"fixture-academic-01","assetId":"fixture-academic-01","position":[10,0,-20],"yawDeg":0}
  ],
  "terrainUrl": "terrain/x0_z-1.glb",
  "roadsUrl": "roads/x0_z-1.glb",
  "vegetationUrl": "instances/x0_z-1.json",
  "colliderUrl": null,
  "neighbors": ["x1_z-1","x0_z0"]
}
```

A building crossing a chunk boundary has one canonical owner. Maintain spatial coverage metadata and reference dependencies so it remains visible when approached from neighboring chunks. Never duplicate its mesh or collider per tile.

## 8. Sculta architectural asset factory

### 8.1 Pipeline responsibilities

Implement `ScultaCompiler` as a small tool adapter, not a dependency on internal undocumented kernel APIs. Input: a validated model specification, source script or generated script, variant/LOD, tool version and output directory. Output: GLB, preview PNG, log, bounds/metrics and reproducible build report. Exit nonzero on compile failure, missing output, geometry validation failure or timeout. Keep previous good artifacts until the new build passes validation.

Use the installed spec for exact functions and transform semantics. Generate script text from typed, sanitized input; never interpolate arbitrary user-supplied executable statements or paths. Use temporary output directories and atomic promotion. Store source files in Git. Cache by normalized spec + generator version + Sculta version + material dependency hashes; deterministic seeds and sorted keys. Limit parallel builds initially to 1–2 processes and benchmark native versus WASM when necessary. Capture peak RAM and build time; large Boolean operations may be expensive regardless of binary size.

Suggested pipeline API (implementation contract, not an upstream Sculta API):

```ts
interface ModelBuildRequest {
  id: string;
  sourcePath: string;
  lod: 0 | 1 | 2 | 3;
  outputDir: string;
  timeoutMs: number;
}
interface ModelBuildResult {
  glbPath: string;
  previewPath: string;
  sourceHash: string;
  triangleCount: number;
  byteLength: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  durationMs: number;
}
```

### 8.2 Reusable architectural kit

Create independent, testable generators, with parameters in metres, stable pivots and meaningful material slot names. For each component create at least one simple fixture, a reference-driven variant and visual preview. Start with the smallest reusable pieces:

| Module | Parameters / details | LOD strategy |
|---|---|---|
| Wall section | length, thickness, height, openings, finish | plane/solid distant |
| Window | width, height, sill, reveal, frame, mullions, glass | baked facade or simple inset far |
| Column | rectangular/circular, base, shaft, cap | basic extrusion far |
| Archway | radius, width, pier, depth | silhouette-preserving far |
| Door/entrance | recess, canopy, steps, signage | simple doorway far |
| Balconies | slab, parapet, rail profiles | rail texture or solid far |
| Stairs/ramp | rise/run, width, landings, railings | ramp collider separate |
| Roof | flat/verified pitched form, parapet, cornice | silhouette only far |
| Building volumes | footprint, holes, floors, offsets | simplified footprint extrusion |
| Benches/lamps | reference shape, dimensions, materials | instanced reuse |
| Fountain/monument | base, rings, profiles, unique curves | custom Sculta source |
| Kerbs/walls | dimensions, segment/end caps | merged linear geometry |

Define composition helpers such as `buildFacade`, `buildFloor`, `buildRoof`, `buildEntrance`, `buildBuildingVariant`. Those names are project APIs, not assumed Sculta built-ins. Prefer shared meshes and runtime instancing for repeated windows or columns. Do not emit a separate draw call per pane or railing segment. Separate architectural components where needed; merge compatible opaque meshes offline by material after preserving the building ID. Reserve Boolean cuts for visible openings where they add real depth. Avoid microscopic features and coincident faces/z-fighting.

### 8.3 Irregular geometry and special cases

For complex footprints: clean rings, preserve holes and concavity, use documented Sculta polygon extrusion if suitable. Otherwise triangulate the footprint with earcut and generate walls/roof directly using Three.js or an offline glTF writer. Check concave corners and winding. Geometry exceptions do not violate the Blender-free rule. Avoid silently replacing concave buildings with rectangles. Use custom authored Sculta files for distinctive monuments and entrances.

### 8.4 LOD generation

Generate source-level variants first, then optional mesh simplification. Preserve exact building pivot, floor height, roof silhouette, terrain contact and material identity across levels. Never simplify collision geometry from an arbitrary visual model without inspection.

| LOD | Proposed distance bands (tune after testing) | Content | Starting triangle budget / typical building |
|---|---|---|---:|
| 0 | 0–40 m | Real facade depth, window frames, main details | 10k–35k |
| 1 | 40–150 m | Simplified components, fewer recesses | 2k–8k |
| 2 | 150–400 m | Silhouette + textured facade | 300–2k |
| 3 | 400+ m / overview | Footprint-based volume and roof | 50–500 |

Use screen-space size/error as primary runtime criterion, distance bands as initial tuning. Add hysteresis to prevent rapid swapping. Higher budgets for hero landmarks must be measured and explicitly approved. A facade with photographic texture is useful only if imagery rights and perspective rectification are established.

### 8.5 Materials and textures

Maintain a semantic material registry with ID, source/license, base-color texture, normal map, roughness, metalness, optional AO, repeat scale in metres and UV policy. Concrete and asphalt are generally nonmetallic; glass should use a performance-friendly environment reflection and neutral tint. Use transparency only when visually necessary; avoid layer sorting problems and expensive full-building transmission on mobile. Use photographic normal/roughness textures where appropriate, not baked fake lighting in albedo. Base color in sRGB, data textures in linear space. Apply material defaults consistently across meshes. Source originals should be kept separately from web textures. Atlas only compatible materials and maintain adequate padding.

If Sculta's installed UV/material export doesn't meet project needs, remap verified material names and generate planar/triplanar UVs or texture coordinates in the offline pipeline. Never assume Sculta exports an advanced PBR feature without a fixture test.

### 8.6 Asset optimization and release

Inspect first; measure every transformation. Use compatible, verified CLI commands, e.g.:

```powershell
npx --no-install gltf-transform inspect input.glb
npx --no-install gltf-transform optimize input.glb output.glb --texture-compress webp
npx --no-install gltf-transform validate output.glb
```

These are examples; check actual `--help` and validation availability. Use meshopt compression when supported by the chosen loaders; install KTX2/Basis tools only if desired and verified on target devices. WebP reduces transfer size, but unlike GPU-compressed textures does not automatically reduce decoded GPU memory. Inspect optimizer defaults and ensure metadata, names, pivots, normal maps and material slots survive. Add Three.js decoder assets and tests before shipping compressed models. Do not blindly run aggressive simplification or texture resizing on every hero asset.

Validation gates: parseable GLB, finite positions/normals, nonzero triangles, correct unit/axis, expected bounds/pivot, materials present, no forbidden extensions or missing textures, no unexpected external references, known license. Watertightness is required only where the modelling operation requires it, not every render surface. Generate preview contact sheets and a measured build report per asset.

## 9. Terrain, roads, landscape and environmental design

### Terrain and roads

Use a lightweight heightfield or triangulated terrain divided into chunks; support flat fallback clearly marked approximate. Snap chunk boundary samples to a common grid and share seam heights/normals. Do not put buildings on steep slopes accidentally; define foundation elevation and grading. Road and path geometry comes from polygon data or buffered centerlines with verified/estimated widths; use smooth joins, correct intersections, kerbs and markings when supported by references. Avoid overlaps and z-fighting; use terrain-conforming meshes with a controlled offset or integrated surface geometry. Build sidewalks, walkable paths, sports surfaces, public plazas and water only where data supports them. Distinguish walkable and vehicle surfaces. Provide collision surfaces and render surfaces separately.

### Vegetation placement

Source a small diverse library of licensed tropical tree, palm, bush and grass meshes. Choose actual plant types where known; otherwise label the visual approximation. Use per-species variation in scale, yaw, canopy, tint and age from deterministic random seeds. Place large trees individually from field reference/map where possible; only scatter into verified planting regions. Reject points inside building footprints, road buffers, water, entrance clearances, sports fields and collision obstacles. Preserve shade patterns and open visual corridors.

- GPU instancing by shared mesh/material and chunk; use simplified distant trees and billboards if tested.
- Wind: inexpensive vertex displacement, consistent world-space direction, limited amplitude. No per-tree CPU animation loop.
- Grass: sparse near-camera instanced clumps or detail material, mid-distance textured surface; disable costly grass on low quality tier.
- Use reference-driven asset scale; avoid repeated identical large palms or unnaturally saturated greens.

### Water and ambience

Fountains: Sculta for basin and structure, shader/instanced particles for water, with economical reflections; static fallback on low devices. Water polygons use appropriate depth/color and subtle normal animation, avoid expensive full-scene reflections as a default. Ambient sky/fog should be subtle and configurable. Birds or other animation are optional and must not distract from landmarks. Audio layers are sparse, loopable and opt-in; avoid unauthorized recordings of conversations.

## 10. World builder and streaming runtime

### Offline world assembly

1. Read normalized campus features and verified asset catalog.
2. Compute terrain and path meshes, asset placements, landmark metadata, collision shapes and navigation nodes.
3. Partition into 100 m square chunks initially; tune after pilot. Use integer floor division for negative coordinates. Build spatial index for cross-boundary objects.
4. Produce overview LOD geometry for the entire published AOI plus detailed chunk manifests; allow progressive initial render.
5. Generate versioned, deterministic manifests and hashed assets; resolve all references and validate registry/rights.
6. Copy public-safe generated outputs to `apps/web/public/world/`; do not publish raw survey/photos automatically.

### Runtime loading state machine

For every chunk: `unrequested → queued → loading → ready → visible → cached → evicted`; separate `error` with retry/backoff. A priority scheduler loads chunks near the current view and predicted direction first. Use bounded concurrency (initially 3–4 requests), abort stale fetches where supported, generation tokens to ignore stale completion, retry transient failures, and retain the coarse overview on detailed failures. Do not evict a visible resource until replacements are ready. Shared GLB/texture references need reference counting; dispose geometry/material/texture only when no owner uses them. Avoid keeping a hidden duplicate of the whole campus forever.

Aerial mode: keep entire coarse map visible; request detailed visible chunks based on camera footprint and projected importance. Walk mode: near ring high detail, surrounding mid-detail, distant overview, prioritize collider readiness. A fixed 3×3 near ring is only an initial heuristic, not a mandatory render set. Cross-boundary structures load according to bounds rather than just owner tile.

Use an LRU cache bounded by measured memory/asset count, not just chunk count; enforce residency budget and avoid disposal/reload thrashing. Provide developer-only overlay with loaded chunks, current LOD, draw calls, triangles, FPS, cache estimates, pending requests and collider state. Report approximate GPU memory honestly (browser does not expose exact VRAM usage universally).

### Geometry instancing and batching

Use `InstancedMesh` or validated glTF instancing extension for repeated assets. Maintain correct picking IDs by instance index, transform and semantic ID. Group by shared material and geometry, then spatial chunk to preserve culling. Batch static geometry carefully; do not combine the entire campus into one un-cullable mesh. Avoid scene graph nodes and React components for each individual blade of grass/window. Use imperative buffers for high-frequency updates.

## 11. Web rendering, camera and UI architecture

### Scene organization

- One primary Three.js canvas and camera owner. Use compatible React Three Fiber APIs; isolate renderer implementation from UI.
- Shared loader service for GLB, decoder initialization, HDRI and textures. Prefer simple, locally served compressed assets; verify MIME types, CORS and decoder paths.
- Rendering tiers: low/medium/high. Detect capabilities and user preference; do not rely solely on user-agent. Adaptive resolution with hysteresis, capped DPR, reasonable antialiasing and shadow-map sizes. Mobile can select lower detail with preserved recognizability.
- Physically based lighting with sky/environment, one sun-like directional light, ambient fill and contact/ambient occlusion only when affordable. Set color management, exposure and tone mapping deliberately; compare at daylight and golden hour.
- Dynamic shadows limited to local important casters; distant geometry no expensive shadow passes. Use ambient/texture shading for stable distant scenes. Shadow frustum tracks camera target with stable bounds; verify no severe shimmering/acne/peter-panning.
- Post-processing optional by quality tier; avoid strong bloom, chromatic aberration and blur. Golden hour should not turn white concrete orange everywhere.
- Handle WebGL context loss, unsupported browser, failed asset and loading interruptions gracefully; provide lightweight campus list/map fallback if 3D unavailable.

### Camera state machine

```text
BOOT → OVERVIEW ↔ ORBIT_SELECTION ↔ WALK
               ↘ GUIDED_TOUR ↗
Any applicable state → PAUSED / ERROR / RESTORE
Later: XR session with explicit entry and exit
```

One controller owns camera transforms at a time. Cancel previous transition when a user interrupts. Use eased position + look target interpolation and prevent invalid angles/clipping. Frame a selected building from its true bounds, choose safe view positions, and avoid flying underground. When entering walk, spawn on a valid public path/collider, not inside a roof or wall. On return, preserve previous aerial state. Respect reduced motion with shorter or instantaneous transitions.

### Explore mode

Orbit/pan/zoom with bounds and min/max distance. Click building or accessible landmark using a raycast against simplified pick meshes. Show detail panel with verified name, category, description, approximate status, source where helpful, and actions to focus/walk/navigate. Labels fade or cluster by zoom and distance; no label collisions dominating the scene. Compass shows true north using world convention. A mini-map can start as a local 2D SVG derived from normalized geometry, not a proprietary tile image.

### Walk mode

Desktop: WASD, mouse/pointer lock initiated by user click, shift optional sprint, escape to release, clear controls overlay. Touch: left joystick movement, right drag look, mode/exit button; prevent gesture conflicts and respect safe areas. Keyboard-only accessible alternatives, remappable controls if practical. Smooth movement and acceleration independent of frame rate. Use a capsule character controller with fixed timestep, capped delta, collision groups and ground checks. Initial eye height ~1.65 m, walk speed ~1.5–2 m/s, sprint optional ~3.5 m/s, step/slope parameters tuned in test fixture. These are game design defaults, not campus measurements. Do not allow walking into closed or non-public buildings in exterior-only mode. Provide reset-to-safe-position action and pause when tab hidden. Stop movement on blur/unlock.

### Search and UI

Use verified destination index; normalize names and common aliases, without inventing department locations. Provide list, keyboard navigation, selection and deep link using stable feature IDs, e.g. `?place=<id>&mode=explore`. Do not use fabricated event or contact details. Make loading indicator reflect real stages, not an artificial timed progress bar. Show error retry and fallback map/list. Design responsive panels, controls with adequate touch targets, focus states, readable contrast, semantic HTML and keyboard navigation. Canvas alone is not accessible: provide DOM equivalents for destinations and core actions.

### Navigation

Create a pedestrian graph derived from verified paths, intersections and entrance approach points; split segments at genuine intersections, snap using a documented tolerance, do not join roads across grade separation or barriers. Store edge length, allowed access, step/slope status and source confidence. Implement A* using Euclidean admissible heuristic and nonnegative costs; route endpoints snap to valid nodes/edges within threshold. Avoid unverified shortcuts through restricted areas, buildings, gardens or fields. Accessibility routes require verified ramps, stairs and access conditions; mark unknown accessibility rather than assert it. Draw route on terrain offset without z-fighting. Handle disconnected graph and unavailable routes clearly. This is virtual guidance, not a guarantee of live campus access or safety. No current geolocation required for v1.

### Cinematic mode

Use authored camera keyframes with explicit positions/targets, safe interpolation and interruption. Start with 20–40 second tour of pilot; no forced intro that delays exploration. Provide screenshot mode hiding UI with clear restore action. Presets: clear daylight and golden hour initially; night/rain later with reference-guided visual treatment and measured costs. Use photo mode only if screenshots work with canvas/texture CORS settings and licenses.

## 12. Performance plan and budgets

Budgets are proposed targets to validate, not existing benchmarks or guarantees. Define test devices at bootstrap (developer laptop with exact GPU/CPU, one midrange Android or comparable real device, and a constrained profile). Browser emulation is not equivalent to hardware testing. Record browser version, resolution, DPR, quality tier, device, cache and network conditions.

| Metric | Initial target | Notes |
|---|---:|---|
| Initial compressed 3D assets | ≤10 MB | Overview + essential pilot, separate from JS; strive for less |
| Initial JS/CSS transfer | ≤1.5 MB compressed | Measure actual build; defer optional modules |
| First useful overview | ≤5 s | Cold cache, defined fast connection (e.g. 20 Mbps + 50 ms RTT); adapt targets |
| Desktop walking | median ≥55 FPS, p95 frame ≤25 ms | On selected target, not every laptop |
| Mobile walking | median ≥30 FPS, p95 frame ≤50 ms | Low/medium tier on named device |
| Visible triangles desktop | ≤800k typical | Tune via real GPU bottlenecks |
| Visible triangles mobile | ≤250k typical | Lower for weaker hardware |
| Draw calls desktop | ≤300 typical | Including scene passes as measured consistently |
| Draw calls mobile | ≤150 typical | Instancing/merging and reduced effects |
| Typical detailed 100 m chunk | ≤3–8 MB transfer | Shared assets deduped, special zones measured |
| Asset load failures | 0 in baseline scripted run | Recover gracefully under fault tests |
| Streaming memory | Stable after repeated traversal | No unbounded cache/texture growth; log estimates |

Use rAF frame time distributions over 30–60 second fixed tours, not only instantaneous FPS. Collect renderer.info, network transfer size, JS heap where exposed, and scene stats. Test aerial-to-walk transitions and worst dense vegetation facade. Test throttled network, reduced device resolution, cache hit/miss and context loss. Compare before/after for every expensive feature; avoid optimizing solely triangle count when draw calls, overdraw, shader cost or texture memory dominate. Define per-feature budgets for vegetation and shadows. Limit concurrent decodes and prefetch, make quality selection persistent but allow reset. Don't advertise 60 FPS without measured evidence.

## 13. Testing and visual QA

### Automated checks

- Unit: CRS transform and round-trip; distances; polygon holes/concavity; footprint extrusions; chunk math including negative coordinates; building spec validation; deterministic seeds; source hashing; asset registry; route correctness and disconnected graphs; camera state transitions.
- Asset integration: compile smoke fixtures, strict failure behavior, valid GLB, scale/orientation, expected materials, UV/normal correctness, optimized vs raw bounds; duplicate ID and missing manifest detection.
- Browser integration: real WebGL smoke, load overview, select landmark, camera transition, enter/exit walk, movement/collision, cross-chunk load, quality toggle, mobile controls, search, route if implemented, loading failure/retry and keyboard navigation.
- Performance: fixed seeded tour, cold/warm cache, repeated walk loop, record p50/p95 and network metrics; no unbounded growth.
- Data publication: no synthetic features in release dataset, no private sources, all rights IDs resolvable, no missing asset files, manifest hashes match, correct OSM attribution if used.

Use Playwright screenshot tests in a real browser where WebGL works. CI software rendering may be suitable for smoke tests but not final visual/performance judgments. If screenshot automation fails due to environment, document it and provide a manual capture route rather than fake results. Use deterministic fixed seeds, camera, exposure, viewport and time for comparisons. Keep screenshots per phase and reference IDs. Set screenshot diff tolerances only after measuring browser/GPU variation; human approval for actual likeness is mandatory.

### Required visual review shots for each hero building

1. Front orthogonal or near-frontal, matched to source photo when feasible.
2. Left/right and rear views where references exist.
3. 3/4 aerial shot showing roof and adjacent features.
4. Eye-level walking approach, with believable scale and surroundings.
5. Day and golden-hour versions of same camera.
6. All LODs at same position, visible silhouette/pivot consistency.

Evaluate each 0–2 (0 fails, 1 acceptable with issue, 2 meets goal): shape/scale, facade proportions, roof/entrance, material quality, placement, landscaping, lighting, rendering artifacts and reference likeness. Missing evidence is marked unverified, not scored as correct. Gate: no critical inaccuracies, no visual blockers, no score 0 for known reference-backed shape or scale, owner approval before duplicating style across campus. Track comparison images locally in reports; do not distribute internal-only reference photography.

### Quality anti-patterns to reject

- Architecture built solely from cubes with randomly placed windows.
- Same building copy pasted across departments despite reference differences.
- Wrong scale (human taller than windows, trees taller than whole campus buildings without evidence).
- Visible chunk seams, terrain cracks, objects popping on/off, buildings sinking/floating.
- Generic lush fantasy landscape replacing actual campus layout.
- Overexposure, metallic concrete, flat harsh sunlight, flickering shadows, overly saturated grass.
- Unsupported asset claims, missing source provenance, demo scenes passed off as actual SSN.

## 14. Scripts, reproducible builds and contributor workflow

Define these root npm scripts (implement, document, and test; don't just create empty placeholders):

```text
npm run doctor                      # runtime/toolchain/decoder checks
npm run data:fetch                  # explicitly approved bounded network acquisition
npm run data:normalize              # local raw data -> canonical dataset
npm run assets:build -- --id <id>    # compile a single building/prop and LODs
npm run assets:build -- --zone pilot # compile pilot set
npm run assets:validate             # GLBs, metrics, licenses, pivots
npm run world:build -- --dataset fixture
npm run world:build -- --dataset pilot
npm run world:verify                # manifest/data/asset referential integrity
npm run dev                         # local web server
npm run test                        # unit and integration tests
npm run test:e2e                    # browser tests
npm run qa:capture                  # deterministic preview screenshots
npm run perf:tour                   # measured scripted route
npm run build                       # production static web build
```

For approved data only, support `--dataset campus` after pilot approval. Build defaults to fixture in fresh clones to avoid needing private input. Fixture viewer clearly says **Synthetic test world — not SSN**. Public production build should fail closed when the target dataset contains unapproved assets or synthetic fixtures. Allow a separate explicitly named demo build for internal testing.

Build orchestration: `normalize → build specs → compile changed models → optimize → validate → assemble chunks → verify → publish locally → app build`. Cache content-addressed outputs; dry run lists changed assets. Use atomic directory/manifest swap and versioned dataset release. Preserve previous release for rollback. Network errors must not delete cached usable data. For content edits, rebuild only affected assets/chunks and dependent indexes. Hash files after actual optimization and never use placeholder hashes.

Contributor onboarding: provide one building ticket with assigned ID, source references/rights, known measurements, component expectations, example script, required LODs, collider/pivot and visual QA checklist. Contributors do not change origin/coordinate convention. Pull requests include updated registry, spec, script, tests and representative preview; review by an architecture/reference owner and runtime maintainer.

### Agent skills to generate from this plan

Each `SKILL.md` should include YAML frontmatter with name/description, trigger cases, inputs, outputs, checklist, failure behavior, official docs and one tested example. Keep upstream Sculta skill distinct and versioned.

| Skill | Core responsibility |
|---|---|
| sculta | Reviewed upstream language/tool workflow; local spec remains authoritative |
| campus-gis | Provenance, AOI validation, projection, cleaning, feature IDs, map confidence |
| campus-architecture | Reference analysis, reusable parametric components, measured spec, LODs |
| campus-environment | Terrain/path seams, vegetation placement, PBR material mapping, art direction |
| campus-visual-qa | Fixed cameras, reference comparisons, issue classification, human approval |
| campus-performance | Asset inspection, streaming, instancing, benchmark procedure, optimization rollback |

Codex should delegate independent investigations only if supported by the current local configuration. Integrate changes sequentially, preserve test results, avoid concurrent writes to generated manifests and lockfiles. Skills are instructions, not executable proof that a tool exists.

## 15. Hosting, security, privacy and maintenance

P0/P1 static deployment on a static hosting provider with same-origin manifest/assets. Production build has no backend, no private credentials, no live Overpass queries and no mandatory third-party service. For growth use object storage + CDN with immutable content-hashed files, short cache/revalidation for current release pointer, CORS if needed, appropriate MIME (`model/gltf-binary`, JSON, WASM) and compression for text. Preserve old assets long enough for old clients; test manifest compatibility and rollback. Use HTTPS, restrictive CSP compatible with required decoders/workers, dependency audits, safe text rendering and no arbitrary remote asset URL injection.

Publish an attribution/about panel: independent project (unless officially endorsed), sources and licenses, approximate reconstruction notice, contact/correction mechanism. Obtain permission for college marks if needed. No restricted interiors or sensitive campus details. Don't collect student location, identities, telemetry or photographs without clear purpose and permission. Optional privacy-conscious aggregate analytics only after approval. If deploying user memories later, design consent, moderation, reporting, removal and retention controls first. Avoid identifying people in captures. No user data should be required for virtual walking.

Maintenance: dataset versions, correction tickets, provenance updates, schema migrations, periodic browser/decoder checks, regression screenshots. Keep feature flags for optional effects/VR. Provide a lightweight fallback map and list so the site isn't unusable on unsupported devices.

## 16. Implementation roadmap and phase gates

Estimates are planning ranges for AI-assisted work with available data and a small team; not deadlines or guarantees. Do not skip a gate to meet an estimate.

| Phase | Deliverables | Indicative effort | Exit gate |
|---|---|---|---|
| 0: Tool qualification | Repo, pinned toolchain, Sculta smoke, browser GLB viewer | 1–2 days | Strict export, axis/material/scale tests pass |
| 1: Data foundation | Candidate boundary, sources, normalized geometry, fixture overview | 2–5 days, data dependent | Verified/estimated status visible; projection and anchor checks pass |
| 2: Pilot asset kit | One real building + reference-grounded surrounding 100 m zone, LODs, materials, vegetation | 4–10 days, reference dependent | Owner recognizes building, QA shots reviewed, no synthetic elements presented as real |
| 3: World runtime | Chunk streaming, explore/walk, colliders, quality tiers, controls | 4–10 days | Real-browser scripted traversal, mobile usability and performance baseline pass |
| 4: Pilot polish | Day/golden hour, visual refinement, UI, tour, performance optimization | 3–7 days | Publishable pilot approved; rights/performance/reliability checks complete |
| 5: Campus expansion | Remaining verified exterior zones, overview, landmarks, route network | 2–8+ weeks | Coverage audit, source/quality/LOD consistency, measured campus performance |
| 6: Release | Search, navigation, accessibility, hosting, docs and feedback | 1–2 weeks | Release checklist passes; rollback tested |
| 7: Optional extensions | Selected interiors, XR, photographic capture, memory features | Separate scope | Core experience maintained; feature-specific permissions and tests |

### Phase 0 — exact first sprint

- Inspect workspace; create root AGENTS.md, STATUS.md and TOOLCHAIN.md.
- Resolve/install pinned local dependencies; read Sculta setup/spec and create skill.
- Compile simple multi-part fixture, transform/scale fixture, wall with opening, polygon extrusion fixture. Export GLB and previews with strict mode.
- Build minimal real Three.js/R3F viewer using actual exported Sculta mesh. Add floor grid, orbit, two material presets, fixed camera screenshot, HUD showing actual loaded mesh stats.
- Verify GLB inspection, scale/up-axis and material consistency; run unit/browser smoke tests.
- Implement `doctor` and first `assets:build` script, log commands/versions and errors. Commit or report actual changed files.

**Stop at Phase 0 gate if Sculta cannot run.** Investigate native fallback, installed syntax and Windows path issues. Do not silently replace Sculta with hand-written cubes and announce success. If Sculta succeeds but campus inputs are missing, proceed with labelled fixture tasks and request references for the pilot.

### Phase 1 — first geographically grounded campus skeleton

- Open official map and acquire appropriate permission/source data; create provenance report and candidate boundary.
- Ingest raw snapshot, normalize to metres, check known anchors; create feature inventory with missing data list.
- Render coarse aerial footprint volumes, roads, terrain, landmarks with confidence statuses; no architectural fidelity claim yet.
- Select pilot zone by confirmed building recognition, public path, landscaping, available photos, and reasonable complexity. Preferred example: recognizable central landmark and adjacent building, exact identity/location to be verified. Do not invent the landmark or lock an arbitrary AOI before validating references.

### Phase 2 — hero pilot asset production

- Reference sheet for one building, measured/estimated features and issue list.
- Generate Sculta facade modules and complete architectural model; validate material mapping and pivot.
- Ground contact, entrance approach, road/path geometry, reference-guided trees, props, daylight and golden-hour setup.
- Export LODs and simplified colliders. Produce matched camera renders and performance metrics. Iterate from actual screenshots, not subjective text alone.
- Get visual approval before cloning this kit across buildings. Keep missing rear/side measurements visible as uncertainty.

### Phase 3–4 — playable pilot, then polish

Implement loader/streaming and state machine with actual multiple fixture chunks; integrate real pilot. Add walking physics, camera modes, touch, search basics and developer debug overlay. Test load/unload, transitions, motion and device quality tiers. Tune lighting, materials and art based on screenshot comparison. Release a pilot preview only after permissions and data/visual checks pass. Record scope: pilot vs coarse map, not whole-campus completion.

### Phase 5–6 — expansion and launch

Create building inventory by zone and prioritized backlog. Rank high-recognition/public buildings ahead of generic blocks. Assign models to contributors, expand in batches of 3–5, compare against references, profile each batch. Add route graph, campus search and production deployment. Audit coverage against verified feature inventory rather than assumed campus area. If unmapped or unsurveyed structures remain, clearly mark coverage limitations and avoid declaring the entire campus accurately recreated.

### Phase 7 — optional experimental features

- VR: WebXR support check, teleport and snap-turn options, fixed eye height calibration, comfort tests, lower asset budgets, graceful fallback. Do not promise browser/device compatibility until tested on target headset.
- Photogrammetry/splats: permitted site captures, independent pipeline, local scene anchors, optional lazy-loaded mode. Keep mesh-based collision/nav proxies and measure memory. Splat renderers are separate visual systems, not universal editable replacements for geometry.
- Selected interiors: only explicitly approved public spaces and floor plans, separate streamed scenes.
- Memories: optional backend with access control, content moderation and deletion, no unconsented private photos.

## 17. Risks and mitigation

| Risk | Mitigation / decision trigger |
|---|---|
| OSM missing buildings or wrong labels | Field/official map verification; mark unknown; never invent real identities |
| Campus map not survey-grade | Use measured anchors and approved control points; record error and uncertainty |
| Sculta version changes or insufficient features | Pin version, strict fixtures, official docs; native fallback or direct geometry for exceptions |
| Heavy Boolean meshes/timeouts | Smaller modular parts, shared geometry, source-level LOD, bounded parallelism |
| Generic visual result | Reference-driven hero model and human gate; no mass generation before approval |
| Texture/asset rights unclear | Block public release; substitute only verified licensed assets, record source |
| Mobile GPU constraints | Tiered lighting/LOD, low texture memory, benchmark on real phone |
| Chunk seams/popping | Shared coordinates, overlap dependencies, hysteresis and transition tests |
| Large download and cache pressure | Overview-first, CDN hashed assets, LRU and reference counting |
| Unverified route/access | Restrict to verified public paths; distinguish unknown accessibility |
| Scope creep | P0/P1 before optional weather, VR, multiplayer, interiors |
| Campus approval or capture unavailable | Continue fixture tooling; no claim of accurate digital twin until evidence exists |

## 18. Definition of done for public v1

- [ ] Published campus boundary and coverage backed by approved/appropriate sources, with unresolved areas disclosed.
- [ ] All public geometry and appearances carry source/accuracy status; no synthetic fixtures in public real-campus build.
- [ ] Recognizable, owner-approved hero landmarks and distinct architectural models; remaining exterior fidelity accurately described.
- [ ] Aerial view, selection, search, walking mode and mobile controls function with keyboard/DOM alternatives.
- [ ] Streaming, LODs, collision and asset failure handling verified with scripted and manual tests.
- [ ] Route guidance works for verified connected paths and handles no-route cases; accessibility limitations disclosed.
- [ ] Daylight and golden-hour presets and polished UI with reduced-motion and audio controls.
- [ ] Measured performance report with named hardware/browser/network, known deviations and acceptable quality tiers.
- [ ] No missing/invalid GLBs, texture references, unknown material/asset IDs or dangling manifests.
- [ ] All public assets have license/permission and attribution; no private photos, personal data or restricted details.
- [ ] Reproducible source assets, pinned dependency lockfile, README, contribution and recovery instructions.
- [ ] Static production build tested, public fallback usable, deployment and rollback documented.
- [ ] Known limitations listed in release notes; no unsupported photorealism or accuracy claims.

## 19. First prompt to paste into Codex

Place this entire Markdown file in an empty or existing project root. Paste the following prompt into Codex in VS Code:

> Read `SSN-WORLD-CODEX-MASTER-PLAN.md` completely. You are responsible for implementing this project as a real, visually exceptional, Blender-free, code-driven 3D recreation of SSN College of Engineering. Sculta is our primary architectural geometry engine, Three.js is the world renderer, and real campus references are the authority for fidelity.
>
> Start with Phase 0 only. Inspect the current workspace first and preserve existing work. Create AGENTS.md and the living project status/toolchain docs. Read the official Sculta repository's current agent setup and the installed tool's `spec`. Pin compatible dependencies. Qualify the Sculta CLI locally with strict multi-part export, geometry, placement, axis/scale and material fixtures, then render the exported GLB in a real React/Three.js browser viewer. Add a repeatable build command, actual mesh statistics and basic tests. Capture screenshots and report the exact commands executed and outcomes. If syntax or tool availability differs, adapt using official documentation; never fake a successful build.
>
> Do not create a generic university scene and label it SSN. If no actual campus map or photographs are available yet, use conspicuously labelled synthetic fixtures for tooling only. No Blender, Unity, Unreal, AI-generated fake campus images or giant monolithic model. Keep all derived assets reproducible. Don't implement every future feature at once. Complete and validate the Phase 0 gate, then give me the runnable dev command, screenshots, key files, blockers and the next concrete step toward the geographically grounded pilot. Ask only for essential missing data and continue independent work. Prioritize real implementation over planning prose.

After Phase 0 is demonstrated, use this follow-up:

> Read STATUS.md, the master plan and the Phase 0 evidence. Begin Phase 1. Build the source/provenance registry, acquire or import permission-appropriate campus geometry, validate the AOI and coordinates, and display a metrically grounded coarse campus map. Flag all gaps. Propose the pilot boundary and required reference-photo checklist; do not invent campus measurements. Run tests and show fixed camera screenshots before starting detailed buildings.

After pilot data approval:

> Execute Phase 2 for the approved pilot. Create reusable Sculta architecture components from the supplied real reference images and measurements. Generate the hero building, LOD variants, colliders and reference-driven environment. Load into Three.js with materials, daylight and golden hour. Run asset checks and compare rendered views against references. Iterate based on visible inaccuracies and report uncertain areas. Do not mass-generate the rest of campus until the pilot quality gate is approved.

## 20. Project owner preparation checklist

- [ ] Put this master plan in the local repository and open the folder in VS Code with Codex.
- [ ] Install a supported Node.js LTS and Git if missing. Python optional; Rust only if native Sculta needed.
- [ ] Prepare college-approved campus plan or reliable map source and permission scope.
- [ ] Collect reference photos of one recognizable public building and surroundings (front, sides, roofline/oblique, entrances, ground context) with permission.
- [ ] Record a few scale measurements, floor counts and known landmark distances.
- [ ] Decide which laptop and phone are target performance devices and note hardware.
- [ ] Review pilot visual quality and explicitly approve before campus-wide expansion.

**Current evidence and limitations:** This document is a project plan, not a built site or a validated survey. The Sculta documentation and relevant GLB optimization/loader references were checked while preparing the brief, but CLI commands have not been executed against the user's local installed toolchain. No campus map geometry, building measurements, source photos or performance benchmarks were supplied/validated in this task. The stack, 100 m chunk size, pilot scope, target budgets and estimates are proposed engineering decisions that Codex must test and revise based on actual results. All numerical fixture data is synthetic. No claim of official SSN endorsement is made.

**End of master plan.**
