# Project status

The campus viewer includes a drivable compact car, walkable free-roam mode, and Sculta-reconstructed buildings grounded in the supplied aerial and ground-level references.


## Lights in the corner slots of the clock tower (27 December 2026)

- Strips of blue light stand in the four corner slots at night, brighter beside the clock, from a contributor's night photo. Their exact colour and strength are estimates. By day they are not drawn.

## 2026-12-27: food counters

Done: ten food places sell 74 dishes for the game's money, each with its own drawn-in-code model that is eaten bite by bite (`apps/web/src/food/`, guard `food.test.mjs`).

Not settled:

- Menus, prices and the kind of food at each place are made up for the game. Fresh Crush sells candy here, though its sign says sugarcane juice.
- Central Perk and Ashwin's have no counter in the model: the spot is on the open ground nearest to them.
- Other players do not see you eating. The bought food is saved in the browser only.
- UG Mess, PG Mess and Food Park have no menu yet.
- Checked in headless Chromium with software rendering, not on a real phone or graphics card.

## 2026-12-27: directions and guided tour

Done: arrows on the ground and a line on the map to the chosen place (`apps/web/src/wayfinding/`), and a guided tour of 79 places (not the ladies' hostels or staff homes) (`apps/web/src/tour/`), with a list to jump to any of them. The arrows and the yellow mark go once the player is within 10 m. Guard: `wayfinding.test.mjs`. `makeWalkArea` and `makeDriveArea` now settle the outline test once per small square, with the same answers, because a route asks it very often.

Not settled:

- The tour captions were drafted from the map data. They need the team's review, and the recordings were not checked by ear.
- A route ends at the nearest open ground, which may not be the door.
- Gents 5, Gents 6, Ladies 1 and PG ladies A are not reached on foot from the gate: the route stops about 15 m short. Why is not known yet. Places far outside the wall are only partly routed.
- Such unreached places take several seconds before arrows appear. The search runs a few milliseconds a frame.
- Checked in headless Chromium with software rendering, not on a real phone or graphics card.

## 2026-12-26: photos compared with the model

Done: the low circular slab to sit on round the red walk at the clock tower, open at five paths; red tiles now reach it. Guard: `tower-ring-seat.test.mjs`. Its height and width are estimates.

Done after that, all guarded by `five-photos.test.mjs`:

- Fountain: slab walk with grass joints, white kerb blocks and clipped hedges to the Career Development Centre; golden hedge arcs; slimmer, paler pillars; higher basin wall; date palms on the lawn. Estimates: stone sizes, and the palms' places (about 3 m).
- Career Development Centre: the whole projecting corner is glass. Central Library: flat white edge on groups of columns, with palms growing through the open corner. Estimates: width of that edge and spacing of the columns.
- Main gate: the college names on a black wall on the left, English and Tamil on the island wall, white `ssn` boards on the barriers. Before this the left wall wrongly repeated the university's name. Estimate: its exact spot on the verge.

Seen in real pictures or papers, and still wrong or missing here:

- Walks with grey tiles and red edge bands (one photographed; which walk is unknown).
- About 418 rainwater pits: only counted in the papers.
- Rear road, missing service roads, court shapes and tree counts by zone from the college's plan.

## 2026-12-26: owner's corrections

- Power towers, lake waves and reflections, dawn and opening at the visitor's own hour: `towers-water-ar.test.mjs`, `time-of-day.test.mjs`. Tower heights, waves and wind are estimates.
- Gents 9: no way to Biomedical, tiled walk, benches by the T, planted dome court; `gents-nine.test.mjs`. Estimates: number and spots of benches, the tiles and plants.
- 9A faces west and 9B faces Gents 7 and 8. The line of the T of paving north of the block is a guess.
- Administration Block: the way in is at the round tiles, set in under the roof: `admin-entrance.test.mjs`. Photographs of it came later the same day, see below.

## 2026-12-26: three fronts after photographs

Drawn from photographs a contributor supplied; the list is `data/campus/fronts.json`, the checks are `fronts.test.mjs` and `admin-entrance.test.mjs`. Every height, size and exact spot is read by eye, not measured.

- School of Law: the curved front hall with its roof on columns, granite step and ramp, paved court with dark joints, the name wall in its bed. The outline of the hall and of the paving are estimates.
- Administration Block: the roof on paired columns with its grey stripe, the walls set back under it, black steps, arched glass door, planted oval at the corner and grass joints in the paving. This replaces the plain cut-away corner. The way in is still at the round tiles.
- Auditorium: six tapering white pillars round the bed and a row of seven stone balls beside the walk. Their number and spacing are estimates.

## Local browser baseline

`npm.cmd run dev -- --port 5173 --strictPort` rebuilt the local assets and served the campus. The rebuild reported 52 mapped footprints, 21 fitted exteriors, and 3,534 inventory-guided estimated trees. The first 1440 × 900 Chrome capture hit Playwright's screenshot timeout under SwiftShader. Follow-up captures used the Low graphics preset, so this review does not measure hardware rendering performance. `npm.cmd test` passed 15 of 16 checks. The campus integration test's `normalize-campus.mjs --check` subprocess exceeded its 120-second limit during the concurrent rebuild.

## P0 backlog verification

The merged baseline includes the rideables, reference-guided Library and CDC approaches, and the fountain planting pass. The local work fixed Capture's failed offline module lookup and added rendered-frame checks for orientation changes and graphics restart. Drive controls now use an anchored vehicle action, compact thumb controls and icon-only visible actions. The geometry audit retains prior survey limitations. [Backlog](../TODO.md#local-audit-and-verified-slices) · [Browser evidence](VISUAL-QA.md#p0-backlog-verification)

## Social overlays

Social menus now share a selection, and settings, photo mode and wardrobe dismiss the active social panel while retaining its draft. Short-landscape chat aligns left to keep the right-side walking buttons visible. The local browser check covers panel switches, focused input, Escape and two phone viewports. Hardware keyboard behavior and hosted multiplayer moderation still need testing. [Browser evidence](VISUAL-QA.md#social-overlays)

## Local car, bicycle and motorcycle walkthrough

The street scene now keeps independent positions for the original car and the two Sculta rideables while switching. A Chrome walkthrough drove the bicycle, parked it, then mounted the motorcycle and verified ignition and simultaneous touch steering and acceleration at 390 × 844. Strict asset export, the web demo build, standalone world verification and all 20 integration checks passed after the cold normalization timeout was increased. The approved-dataset requirement still gates the public build.

Simpler shrub and palm meshes reduced the sampled Low street view at 1440 × 900 from 7.61 million to 1.21 million triangles per frame on Intel Iris Xe. Frame rate rose from 4–6 to 18–21 FPS and remains below the desktop target. The [performance budget](PERFORMANCE-BUDGET.md) and [visual QA log](VISUAL-QA.md) record the sample conditions and captures. Persistent shared vehicles and measurements on a physical phone remain open.

## Phase 2 Social Multiplayer v0.2

The server side described here was replaced on 23 December 2026 by `20261223_people_chat_and_safety.sql`; the earlier `social_phase2` file was never applied to the live project and had a hole in its friendship rule. See [Safety](SAFETY.md).

- **Identity & Wardrobe (`apps/web/src/multiplayer/profiles.ts`, `wardrobe-modal.tsx`, `player-character.tsx`)**: Extended `public.player_profiles` migration (`supabase/migrations/20261219_social_phase2.sql`) with `avatar`, `skin`, `car_color`, `bio`, `created_at`, and display-name validation. Added onboarding/wardrobe modal with live rotatable 3D preview across Kenney models (`kenney-medium`, `kenney-feminine`, `kenney-large`, `kenney-small`), Kenney skins (`skater-masculine`, `skater-feminine`, `adventurer`, `cyborg-feminine`, `criminal-masculine`), and `casual-hoodie`.
- **Proximity Chat & Speech Bubbles (`apps/web/src/multiplayer/network.ts`, `remote-players.tsx`, `social-hud.tsx`)**: Ephemeral Broadcast chat (default 30 m radius, configurable 10–80 m), Unicode/Tamil support, 160-char limit, rate limiting (1/s, 5/10s), duplicate suppression, floating camera-facing speech bubbles with wrap/fade, Enter/Escape keyboard handling, and session history. Note: client-side proximity filtering is a presentation feature, not a privacy boundary.
- **Nearby Players, Friends & Safety (`apps/web/src/multiplayer/social-service.ts`, `social-hud.tsx`)**: Distance-sorted nearby list, 3D click-to-select player menu, persistent `friend_requests` / `friendships` with `respond_friend_request` RPC, local mute, persistent `player_blocks`, and write-only `player_reports`.
- **Synchronized Emotes & Shared Vehicle Hooks**: Radial emote wheel (`B` shortcut + mobile button) with 7 synced emotes (`wave`, `greeting`, `celebrate`, `dance`, `sit`, `clap`, `laugh`), procedural + clip blending, horn broadcast, and atomic `vehicle_seats` RPCs (`claim_vehicle_seat`, `release_vehicle_seat`) in the migration.
- **Performance**: Distance culling (`85 m`), animation mixer throttling beyond `30 m`, non-raycasted labels/bubbles, and zero continuous movement or chat writes to PostgreSQL.

## Phase 1 Multiplayer (Supabase Realtime Broadcast & Presence)

- **Client & Auth (`apps/web/src/multiplayer/supabase-client.ts`)**: Pinned `@supabase/supabase-js`, configured with anonymous authentication (`signInAnonymously()`), persistent sessions, and graceful single-player fallback (`Solo mode`) when `VITE_SUPABASE_ANON_KEY` is not provided.
- **Realtime Sync (`apps/web/src/multiplayer/network.ts`, `types.ts`)**: Adaptive movement broadcasting (up to 10 Hz when moving, 0.5 Hz idle heartbeat, immediate publish on mode/state change) over Supabase Realtime Broadcast + Presence on `ssn-campus-main`. Incoming payloads are schema-validated, bounds-checked, and per-sender rate-limited; stale peers are pruned automatically, and disconnects trigger exponential-backoff reconnection.
- **Remote Rendering (`apps/web/src/multiplayer/remote-players.tsx`)**: Smooth position/rotation interpolation with teleport snapping (`>15 m`), shared `Casual_Hoodie.fbx` skeletal animation (`idle`, `walk`, `run`, `jump`, `seated`), independent remote `race-car-01.glb` vehicles, and floating name labels.
- **Database / RLS (`supabase/migrations/20261219_realtime_rls.sql`)**: Continuous movement is never written to PostgreSQL; RLS policies authorize `authenticated` (including anonymous) users for `ssn-campus-*` Realtime topics and optional `public.player_profiles`.
- **Verification**: `npm.cmd run build:demo`, `node --test tests/integration/multiplayer.test.mjs` (2/2 passed), and `npx.cmd --no-install playwright test apps/web/tests/multiplayer.spec.mjs` (passed across desktop & mobile viewports with zero console/page errors).

## Reference-grounded Sculta reconstructions & CSE pedestrian corridor

- **Reference kit geography pilot** — matched the R063 corridor scope to the pinned 325.35 m centerline, used R061 to refine the alternating concrete grooves and canopy, and extended the path to the Sculta library landing with the hedge rows visible in R068. The Library's Explore button starts a walk at the junction. The ground masks, estimated surface heights and vehicle crossing checks share the generated geography. [Placement evidence](DATA-PROVENANCE.md#cse-corridor-and-central-library-approach) · [Browser comparison and commands](VISUAL-QA.md#reference-kit-geography-pilot)
- **Open gates** — the separate vehicle-road dimensions and final junction layout need corroboration. The remaining fountain approaches, Clock Tower phase review, full campus exteriors and physical-device measurements remain open. `npm.cmd run build` remains gated on approval of a public dataset. The production-optimized local demo builds with `npm.cmd run build:demo`.

- **CDC and fountain approach** — the CDC glazing responds to the viewing angle with a blue reflection, with reference-guided palms beside the landing. Water Fountain opens directly onto the CDC-side pedestrian approach. Chrome walked into the pergola, stopped at the modeled basin rim and walked back out. [Placement evidence](DATA-PROVENANCE.md#cdc-frontage-and-fountain-entry) · [Browser captures](VISUAL-QA.md#cdc-and-fountain-approach)
- **Fountain garden planting** — rebuilt the flowering canopy with layered bracts and short vine trails, refined the clipped hedges, and added low groundcover behind the inner hedge. [Planting evidence](DATA-PROVENANCE.md#fountain-garden-planting) · [Browser comparison](VISUAL-QA.md#fountain-garden-planting)
- **Landmark planting and active water** — added thin bracts to the fountain canopy and finer foliage and flowers to the Clock Tower beds. Replaced baked fountain streams with moving bowl spill, impact spray, and basin ripples. Fixed shader updates to write to the live Three.js uniforms. Flow settings are illustrative and phone GPU performance and Clock Tower stair access remain unverified. [Browser captures and checks](VISUAL-QA.md#fountain-water-and-clock-tower-planting)
- **Landmark build verification** — standalone world verification and the production fountain walk passed. The integration suite's campus check hit its 240-second child-process timeout even on an isolated run after both landmark exports. All 25 integration tests passed with a 480-second timeout per cold build. The normalize and byte-for-byte verification pair took 379 seconds in the passing run.

- **CSE pedestrian corridor (`way/384463572`)**: Reclassified to pedestrian `path` (`4 m` width, `access: foot`), excluded from `driveRoads` so vehicles do not route on it, with continuous alternating grooved concrete paving, clipped low hedges, shade canopy trees, localized `LIBRARY` / `CENTRAL SEMINAR HALL` cyan-blue signs, and concrete benches.
- **Water Fountain collision**: Preserved walking access to the concentric fountain ring while adding collision polygons for the 24 pergola columns and inner hedge arcs.
- **Central Library & Metro Cafe**: Modeled in Sculta (`scripts/campus-buildings.mjs`) from the May 2018 entrance photo, ground-level Metro Cafe photo, and satellite pin/roof references, compiled in `--strict --scene` mode, and validated with `gltf-validator`.
- **CSE, IT, CSE Annexure & Campus Blocks**: Reconstructed 15 buildings (`way/1435780741`, `way/1435780742`, `way/1435780743`, `relation/19682650`, `relation/19682651`, `relation/19682652`, `way/765619680`, and hostel/mess blocks) directly from their verified OSM footprints and courtyard holes in Sculta, with parapets, window bands, raised longitudinal roof spines, individual solar panel arrays, and exact polygon/hole collision.

## Vama Sundari Park

The Clock Tower grounds have a denser inventory-guided canopy, a paved east promenade with two planted medians, and an estimated fork in the west paths. The Vama Sundari Park view frames the full layout. Browser geometry uses the mapped green area and east path centerlines. Plant positions and the supplementary path dimensions remain provisional. [Park placement provenance](DATA-PROVENANCE.md#vama-sundari-park)

- [Park overview](../reports/visual-qa/campus-vama-sundari-park.png)

## Inventory-guided roadside planting

The main-road and CSE/IT corridors now include 190 estimated palms and broadleaf trees sampled from the supplied 2023 species counts. The aerial, landscape, and drive views share compact tree geometry across spatial batches that the renderer culls independently. The car checks the generated trunks for collision, and close grass follows the camera into the new verge strips. The mapped centerlines, estimated setback, and seed make the same placements rebuild offline. [Roadside planting provenance](DATA-PROVENANCE.md#roadside-planting)

## Sculta landmarks and geographic evidence

The pinned Sculta CLI compiles the Water Fountain and Clock Tower from the two supplied packs in strict scene mode. The Water Fountain and its flowering pergola sit in the courtyard west of the CDC, aligned with the mapped approach from the north. The circular plaza is the Clock Tower anchor. Each landmark has a Landscape close-up and Drive hotspot. Their exact positions, scale, and orientations remain provisional.

The supplied geographic evidence links the ECE way and Biomedical multipolygon to their asset pack exteriors, bringing the fitted building total to eight. Projected IT and CSE reference points are available as hotspots. The landscape overlay links to the 45-zone 2023 inventory and identifies the 19,316 counted entries as aggregate records. [Fountain and geo pack provenance](DATA-PROVENANCE.md#supplied-geographic-evidence-and-fountain)

- [Fountain garden in the campus viewer](../reports/visual-qa/campus-fountain-garden.png)
- [Clock Tower in the campus viewer](../reports/visual-qa/campus-clock-tower.png)

## Supplied exteriors and full-width viewer

Six standalone exteriors from the v0.5 asset pack are fitted to mapped footprints for the Career Development Centre, CSE, IT, Administration Block, Mechanical Block and Main Auditorium. The importer checks the GLBs, measures the architectural meshes, estimates front orientation from the nearest road and publishes self-contained, content-hashed files. The original GLBs are preserved as project inputs. The fit is provisional and the car uses both the mapped footprints and fitted model envelopes for collision.

The canvas takes the full viewer width in every mode. Details, vehicle controls, hotspots, and the minimap appear as overlays. Dragging the drive canvas orbits the car, and pinch, scroll, or on-screen buttons change distance. The landscape orthographic camera keeps enough distance above the near plane at the shallowest allowed angle and maximum zoom-out.

## Street-level rendering

The chase view uses a perspective camera about 1.1 m above the road surface. Street rendering adds daylight, local shadows, a procedural sky, and distance haze. Asphalt uses generated color, bump and roughness maps. Paving and raised kerbs have their own surface detail. An instanced grass patch follows the camera across mapped lawns and estimated road verges with a fixed limit of 16,000 clumps. Palms, branching broadleaf trees, and layered shrubs use shared instanced meshes.

The asset library intake found 190 GLB files representing 42 distinct binaries. Four building candidates validated in Three.js and in the Khronos validator. Their existing transforms and dimensions require review against the current OSM world. [Asset intake and CDC fit](DATA-PROVENANCE.md#campus-asset-library)

## Campus drive

The car starts on the mapped service road near the Career Development Centre. Steering works on roads and open campus ground. Its footprint checks the campus perimeter, mapped building outlines, and tree trunks. Ground height follows the rendered road, kerb, path, or lawn layer. These are simulation boundaries and display elevations.

The original [Sculta car](../assets/source/sculta/props/campus-car.sculta) exports as a 17,496 byte GLB with 564 triangles, four animated wheels and separate lamps and glazing. The chase camera can orbit at road height or zoom out over the campus. The live minimap has car-follow and whole-campus views. Four hotspot buttons choose clear nearby spawn points for the CDC, Administration Block, Mechanical Block, and Main Auditorium.

- [Desktop drive capture](../reports/visual-qa/campus-drive-desktop.png)
- [Mobile drive capture](../reports/visual-qa/campus-drive-mobile.png)

## CDC pilot landscape

The **Landscape** tab places textured drive surfaces, kerbs and paved paths on nine mapped centerlines. The model places palms, broadleaf trees and shrubs in mapped green areas, with offline clearance checks against roads, buildings and landmark plazas. Two inspected photographs guide the materials and vegetation. The details overlay labels the estimates and links to the references. [Sources and model decisions](DATA-PROVENANCE.md#pilot-landscape-references)

- [Landscape overview](../reports/visual-qa/pilot-landscape-overview.png)
- [Orbit and zoom capture](../reports/visual-qa/pilot-landscape-orbit.png)
- [Mobile landscape viewport](../reports/visual-qa/pilot-landscape-mobile.png)

## Phase 1 campus overview

The default local viewer renders **55 building footprints, 25 roads, 8 paths, and 10 mapped open areas** from a pinned OpenStreetMap snapshot. The map supports aerial and plan views, north and metre scales, three named anchor points, and the proposed 100 × 100 m Career Development Centre pilot. The legend distinguishes mapped, estimated, and unknown heights. Terrain stays flat until elevation data is available. [Source register, accuracy gaps, and pilot photo checklist](DATA-PROVENANCE.md)

| Command | Outcome |
| --- | --- |
| `node scripts/fetch-campus.mjs --import data/raw/ssn-osm-map.json 2026-12-16T01:44:59Z` | Recorded the response hash and created the contributor-neutral snapshot from the bounded OSM map API response. |
| `npm.cmd run data:normalize` and `npm.cmd run world:verify` | Built and checked the canonical boundary and local-metre map. The three projected point-pair distances agree within 2 m with an independent approximation. |
| `npm.cmd test` | Eight checks covering geographic transforms, clipping, dataset and pilot integrity, and Sculta fixture exports. |
| `npm.cmd run test:e2e` | Six Chrome tests covering the campus and fixture viewers. The static demo build passed with Vite's chunk-size warning. |

- [Aerial campus view](../reports/visual-qa/phase-1-aerial.png)
- [Campus plan view](../reports/visual-qa/phase-1-plan.png)
- [Career Development Centre pilot](../reports/visual-qa/phase-1-pilot.png)
- [Mobile viewport](../reports/visual-qa/phase-1-mobile.png)

## Phase 0 fixture results

The [asset builder](../scripts/build-assets.mjs) exports each [Sculta source](../tests/fixtures/sculta/) in strict mode, validates the GLB with Khronos glTF Validator, and loads it through Three.js for measurements. It emits Sculta preview PNGs and JSON reports under `reports/asset-builds/phase-0/`. The reports contain the exact CLI arguments, SHA-256 hashes, measured geometry and Sculta diagnostics. All fixtures pass before the browser manifest is replaced.

| Fixture | Scene meshes | Triangles | Material slots | GLB bytes | Size X × Y × Z in metres |
| --- | ---: | ---: | ---: | ---: | --- |
| Wall opening | 8 | 148 | 4 | 10,704 | 6.4 × 3.66 × 3.53 |
| Multipart assembly | 2 | 24 | 2 | 3,452 | 4 × 2.9 × 2 |
| Scale and placement | 1 | 12 | 1 | 1,860 | 0.5 × 3 × 1.6 |
| Footprint extrusion | 1 | 40 | 1 | 2,860 | 5 × 1.4 × 4 |

Scene meshes count loaded mesh instances. The glTF Transform inspection of the wall shows five unique mesh definitions. Three of the scene nodes share the same mesh definition.

## Verification commands

| Command | Outcome |
| --- | --- |
| `npm.cmd install --cache .npm-cache --no-audit --no-fund` | Installed the pinned workspace dependencies and wrote the lockfile. |
| `node node_modules/sculta-3d/bin/sculta.mjs spec` and `node node_modules/sculta-3d/bin/sculta.mjs eval --help` | Confirmed Sculta-Pipe transform syntax and strict scene export options. |
| `npm.cmd run doctor` | Confirmed Node, npm, Sculta 0.4.7, glTF Transform 4.5.1 and the installed Sculta language spec. |
| `npm.cmd run assets:build` and `npm.cmd run assets:validate` | Four strict, watertight GLBs with zero glTF validator errors and warnings. |
| `node node_modules/@gltf-transform/cli/bin/cli.js validate reports/asset-builds/phase-0/opening.glb` | The initial wall GLB passed independent CLI validation. The builder also validates every regenerated GLB programmatically. |
| `npm.cmd test` | Five checks passed. Each fixture re-exported byte-for-byte, and strict mode rejected a zero-thickness part without emitting a GLB. |
| `npm.cmd run test:e2e` | Three Chrome tests passed against the static demo, including the screenshot captures. |
| `npm.cmd run build:demo` | TypeScript and the static Vite build passed. Vite reported a chunk-size warning for the Three.js viewer. |
| `npm.cmd run build` | Exited with the expected failure because the production target requires an approved dataset. |

## Browser review

Playwright tested Google Chrome 159.0.8154.58 on Windows x64. The checks cover WebGL 2, four successful fixture requests, live counts, both material presets, orbit and reset, and a 390 × 844 mobile viewport. The desktop captures use a 1440 × 900 viewport. Visual review confirmed the open window, visible material differences and complete framing in both layouts. This is a fixture smoke test. Real-device performance and campus likeness belong to later phases.

- [Desktop, exported materials](../reports/visual-qa/phase-0-desktop-exported.png)
- [Desktop, clay preset](../reports/visual-qa/phase-0-desktop-clay.png)
- [Mobile viewport](../reports/visual-qa/phase-0-mobile.png)

## Pilot confirmation

Confirm the 100 m Career Development Centre square and its pedestrian approach, then capture usable references and dimensions for the pilot building and its immediate surroundings.


## Reference-first expansion gate

New named facilities must not receive invented exterior geometry. Require identifiable exterior imagery and independently grounded placement before modelling. Interior-only evidence is insufficient. Do not duplicate existing footprints.

| Facility | Evidence | Decision |
| --- | --- | --- |
| New sports complex | [Official NSS report, p.16](https://www.ssn.edu.in/wp-content/uploads/2025/02/3.6.2_Evidence_4.pdf#page=16), geotagged interior at 12.75343, 80.194655 (2023-06-21) | Hold exterior |
| Old sports complex | [Official sports facilities](https://www.ssn.edu.in/infrastructure-sports-annexes/) | Hold pending identified exterior |
| Gym | [Official facilities gallery](https://www.ssn.edu.in/gallery/facilities/) | Hold pending exterior and location |
| Rishabh Food Court | Public map pin 12.7512534, 80.1950824; roof visible from above; signed exterior in visitors' photos (2023 to 2025) | Built, estimated size; direction given by a student |
| Ashwins Store | Public map pin 12.753456, 80.1967001; roof visible from above; exterior in visitors' photos (2017 only) | Built, needs a current photo |
| Metro Cafe | Named by campus user | Hold pending identified exterior and independent location |
| Open-air theatre | Exterior and footprint not yet verified | Hold |

[2023 campus brochure, p.44](https://www.ssn.edu.in/wp-content/uploads/2025/02/SSN-Brochure-2023.pdf#page=44) provides campus context, not sufficient identification of individual missing structures.


## SSN Capture (field survey PWA)

Standalone `/capture/` app with local IndexedDB photos and measurements, permission-based GPS/attitude, map outlines derived from the pinned OSM snapshot, optional Mapbox satellite, view checklist, and private ZIP/JSON/GeoJSON export. No uploads. Unit checks (3/3) and JavaScript syntax passed. Mobile Playwright test authored; local execution blocked by absent Chromium executable, so actual browser/hardware and deployment validation remain pending. [Capture instructions](CAPTURE.md).



### Capture field guide and UI refresh

Reworked the standalone survey app with high-contrast mobile-first styling, compact sensor/camera controls, a live contextual hint overlay, subject-specific missing-view suggestions, and a dedicated field guide with a copyable external live-assistant prompt. Updated the scoped service-worker cache to v2; IndexedDB name and schema unchanged. Five capture unit tests and static element-ID/cache-asset checks passed. Actual mobile browser visual QA remains pending because the selected executor has no working local Chromium executable.

## Speed at night, in AR, and phones that could not start (23 December 2026)

- Night: frame time at street level on Low, 412 x 860, software renderer: 862 ms before, 646 ms now, against 626 ms by day. All live lamps are gone; `world/night.ts` paints them into one map.
- AR: 398 to 407 ms a frame before, 307 to 313 ms now, and 75,000 triangles instead of 109,000. Buildings and landmarks are unchanged. These are software timings, so a real phone still has to confirm them.
- Two iPhone visits were counted as unable to start 3D. The cause is not known. The site runs in WebKit 2.44 and 2.52 (Linux builds of Safari's engine, close to iOS 17 and 26), so it is probably memory or a browser setting on those phones. The page now retries twice on the lightest settings, asks for a plainer 3D surface if the first is refused, and records what went wrong.

## Security pass before launch (23 December 2026)

- Found on the live site: the multiplayer channel was open to anyone holding the public key, without signing in, and messages were trusted to say who sent them. The second database file had never been run, so friends, reports and saved outfits did not work. There were no security headers.
- Changed: private rooms, chat that only the server can send, signed movement, no direct table access, a word and contact filter, limits, switches and bans, rooms of 12 with a message budget, no account until someone steps into the campus, and a strict page policy. Details in [Safety](SAFETY.md).
- Checked on a local Postgres with PostgREST and a small stand-in for Supabase's sign-in and realtime servers: 100 attempts to break the database rules, and a two-player run with a third client forging movement and chat. This is not the real Supabase service, so the live site still needs one check after the file is run.
- Until `20261223_people_chat_and_safety.sql` is run in the Supabase SQL editor, the site shows Solo mode on purpose.
- `npm audit`: nothing in what visitors download; four moderate findings in a build-only tool.

## Opening, invites, clips and notifications (24 December 2026)

- The campus builds itself on opening, invite links put friends next to each other, and clips and photos carry the campus address. See `docs/WORLD.md` and `docs/SAFETY.md`.
- Checked in Chrome with a software renderer: the opening on Low and Balanced, day and night, upright and wide; invites with two players on one machine; clips and photos opened with ffprobe. On an Intel Iris Xe laptop, filming made no measurable difference to frame time.
- Notifications: 71 checks against the real SQL on a local Postgres and the real function under Node, including attempts to read the phone list, take over a phone, send without permission and aim the server at another address. The section was used end to end in Chrome with Google's delivery service stood in for.
- Not checked yet: a real notification on a real phone, and clips on an iPhone.
- Until `20261224_notifications.sql` is run and the `push` function is deployed, the News section says notifications are being set up.

## Final security test (24 December 2026)

- Fixed: anyone in a room could freeze another player for everyone by flooding fakes in their name. In a local run 18% of the victim's moves arrived during the attack before the change and 100% after it.
- Passed on a local copy of the database and servers: 129 checks on players and chat, 71 on news and notifications, and a hostile client that tried forged moves, impossible and repeated hits, teleport hits, malformed messages and thirty made-up people.
- Passed on the live site, reading only: private files, source maps and repository files answer 404; rooms refuse listeners who are not signed in; a signed-in visitor is refused the sending key, the phone list and other players' cards.
- Known limits: the free database plan allows 200 live connections and 100 messages a second. Someone could use those up. The campus then carries on in Solo mode.

## origin/main joined (26 December 2026)

- Kept from this branch where both sides had drawn the same thing: Metro Cafe, Rishabh, Ashwin's, the fountain, the clock tower, the controls and the ground plan. The other versions of Rishabh and Ashwin's are not drawn, and their Sculta sources stay in `assets/source/sculta/buildings`.
- Taken from origin/main: sitting on chairs (`E`), the two shopkeepers called Anna (`T`), arriving outside the main gate, map names that do not cover each other, the running welcome board at the fountain, the closed roofs round courtyards, the steadier aerial camera, and the Vinayakar Temple. The small guessed shrine is gone.
- The cafe's 24 chairs and the marble benches before the clock tower can be sat on. The cafe's tables, chairs, railings and bin, and Rishabh's standing tables, are now solid. `world/seating.ts` lists them from the positions the drawing uses.
- Fixed while joining: flickering slabs on the temple's path, a gap between that path and the paving, bushes drawn as cubes beside it, and a sewer chamber that could stand in a plant.
- The temple's place (within about 5 m of the white roof seen from orbit), its size, colours and path are estimates; see `references/catalog/vinayakar-temple.md`.
- Guarded by `shops.test.mjs`, `closed-roofs.test.mjs`, `drive.test.mjs`, `campus.test.mjs` and `furniture.test.mjs`.

## Buildings against evidence (26 December 2026)

- `docs/building-evidence.md` lists all 118 campus buildings by how well each is known. It is written by `scripts/write-building-evidence.mjs`; `building-evidence.test.mjs` fails when a building has no dated evidence or the list is stale.
- Redrawn from satellite pictures: School of Management (also from the school's photographs), ECE as three wings and a south block, every roof except the hostels', three wells, and the abandoned building beside the laundry.
- The laundry shows only what was seen. Its heights, plain walls and doorway are estimates.
- Sewer covers and hostel chambers follow a student's description. Their exact places are estimates.
- Tamilnad Mercantile Bank in the Management block rests on one student's word; no public source was found, so it is only a pin.
- Outlines still wrong: `orbit/law-main` (up to 5 m) and `orbit/staff-slab` (slits between its wings missing).
- Outlines and roofs traced from Esri pictures are part of the project by the owner's decision of 2026-12-26. The right to publish them is still not confirmed.
- `campus.test.mjs` rewrites the campus map while it runs, so it must not run beside the other integration tests.

## Walls, the covered drain and other corrections (26 December 2026, later)

From a student, checked against the pictures of 30 June 2026 and the 2017 site map where they show anything:

- One wall goes round the campus, following the mapped edge and the college's own plan.
- Left out on purpose, and not to be added: hostel walls, fences and gates, entry checks, the treatment works, the electric yards and the power plant. See `docs/SAFETY.md`.
- Nothing stands between the hostels of either group. The campus wall is "huge"; it is drawn 3.6 m high, an estimate.
- The drain beside the avenue has a lid, which is the pavement from the main gate to the park. The picture shows its slabs in pieces. The mouth at the pond outside the gate, and which pond, are guesses.
- The path east of CSE was a guess and is gone. The clinic is pinned in Biomedical on a student's word; the 2017 report confirms a two-bed clinic but not where. Its place inside the block is a guess.
- Benches before the clock tower are bars of three blocks with a black marble top, from a student's words. Size, number, block colour and places are guesses.
- The drone flies along the middle of the screen; an untouched camera flies level.
- People: the sculpted figures, the strollers of the opening view and the Humanoit trial were taken out at the owner's request on 26 December 2026. Everyone is again one of the people in the origin repository. Guarded by `origin-people.test.mjs`.
- Gents 9: 9A and 9B have one entrance each, face to face across the court, and floors 0 to 7 with the terrace above, from a student. Which arm is 9A (drawn north) and which court the doors open on are guesses. Guarded by `hostels.test.mjs`.
- State authority minutes, 641st meeting (27 and 28 July 2023), read: the trust applied for a second, larger plan. They name Academic Block 2 and the Law School as already started, and EEE and Chemical/Biomedical as ground plus 3 floors with more floors proposed (the 2021 filing proposes ground plus 7 for new EEE and Chemical/Biomedical blocks; a student confirms four floors today, as drawn). They hold no drawing and do not mention hostels. The drawings would be in the conceptual plan and the impact report filed on the Parivesh portal; neither has been found. The expert committee minutes of 13 July 2023 (391st) were read too: no drawing. They give the proposals as SIA/TN/INFRA2/429590/2023 and SIA/TN/INFRA2/429313/2023, and pages 44 and 45 of the conceptual plan as the EEE and Chemical/Biomedical pages.
- Tests on 26 December 2026: every integration test passes. Walking on the drain lid is proven with the game's walking rule (`covered-drain.test.mjs`), not by a walk in the browser. Not checked: night, phone, end-to-end tests, `world:verify`, `build:demo`.

## Canteen, round island, sports halls and the map from the air (27 December 2026)

- The Main Canteen, the round island on its road, the Sports Complex, the hall south of it, both tennis courts, the basketball court and the pale slab strips along the roads were drawn again over two satellite pictures sent by a student. The outlines lie within about 1.5 m of the pictures. On 28 December the canteen was drawn again after a closer picture: a one-storey roof between its wings, a cut corner with the door, porch and name on it, blue sheet roofs behind. The round white grid behind the sports hall is a covered well, says the student.
- Estimates: every height, the cage over the covered well behind the sports hall and how near the well stands to the hall, two floors for the flat strip south of it, what the blue-roofed shed behind the canteen is for, what the two dark patches on the canteen roof are, and the stretches of slab under trees.
- No pavement, brick or walk lies on a road any more, anywhere: `normalize-campus.mjs` cuts each at the road's edge as drawn. A wide road that ends on a narrower one no longer bulges out on its far side. Guarded by `canteen-and-courts.test.mjs`.
- The painted lines of the sports grounds never get thinner than about one screen pixel, so they stay whole from high up. Guarded by `ground-lines.test.mjs`.
- From the air the map slides in every direction: "Move" and a drag, the arrow keys (two together go diagonally), a right-button drag or two fingers. "From above" looks straight down with north at the top. "Walk here" then starts at the spot in the middle. Guarded by `map-move.test.mjs`. Not tried on a real phone.

## Corrections from a student, and two official documents (26 December 2026)

- Sources added: the college's Self Study Report of 2017 (its site map, page 163, read for names, numbers and the way between the hostels) and the 2021 environmental clearance filing (floors and years of each building). Both were read only; the map itself is not in the repository.
- Hostels are now Gents 1 to 9; none is called PG. Site map and student agree on 1 to 6. Which half of the next building is 7 and which is 8 is not known.
- Gents 9: the grey oval on the roof had been misread as glass. It is an opening: a white dome cut off at the top over an inner court. Height, court size and drain are estimates.
- Park before Gents 5: a lamp in the middle of a round lawn, a taller pole, red seats and trees, from the picture of 2026-06-30, good to about 3 m. The small lamps and the second lightning rod stand at guessed spots.
- Hostel basketball court: colours from the picture, fence from the student and dots along its edge. Fence height, way in and benches are estimates.
- Gate: the long shed is plain, bus stops follow street photographs, and water, a grey wall and thick scrub are drawn beside the highway.
- The way from the departments follows the CDC to the flagpole; the L-shaped road is gone. The bank pin is in the left wing of Management.
- `student-corrections.test.mjs` guards all of this.
- Ladies' hostels and Gents 2 now have four floors, as the 2021 filing lists them.
- Seats, small lamps, bins, washing lines, notice boards and the guard's cabin between the hostels are guesses; none is seen in a picture.
- Filing and model still differ, and need a look before changing: ECE (filing 2 floors, drawn 3), PG mess (2, drawn 1), CSE building of 2018 (4, the annexe is drawn with 3).

## Place names on the first screen

- A name is hidden while a building stands between it and the camera. A building never hides its own name. Trees do not hide names. The rule is in `apps/web/src/sight.ts`.
- Rishabhs and Ashwins are listed under Landmarks as well as Food: a place in `data/campus/places.json` may name further groups in `also`.
- A marker and the list may shorten a name ("Fountain", "CDC", "Temple"), but only to part of the full name or its initials, never to another name: `short` in `places.json`. A name gives way when it would cover a nearer one.
- The two auditoriums read "Main Auditorium" and "Mini Auditorium". Guarded by `pins.test.mjs`.

## Sitting down (27 December 2026)

- People walk round to clear ground beside a chair, turn and then sit, and get up the same way. Before, they slid straight through the chair and its table in 0.45 s.
- Moving stands people up, but only a new push does: the one that walked them to the chair has to be let go first.
- On a seat the body plays the calm standing movement. Before, a crouch started again every 0.4 s and threw the head about 30 cm.
- Long skirts and coats fold over the lap, and the camera glides instead of jumping when something passes behind it.
- This holds for the chairs of the cafe, the food court and the store, and for the benches in the park and at the clock tower. Guarded by `shops.test.mjs`. Not checked with a second online player.

## Cars and the slab walks (27 December 2026)

- The three pale slab walks past the Metro Cafe, Rishabhs and Snow Cube count as roads, so a visitor's own car used to be left standing on them. Now it waits on the nearest real road, about 80 m from the cafe. The walks can still be driven on. Guarded by `drive.test.mjs`.

## The clock tower on the loading screen (27 December 2026)

- The loading picture showed the earlier tower of two slabs with a round clock. The tower and the stepped mound under it were replaced by the present model, with its three flights of steps and hedge-topped walls, traced in the same light; sky, trees, bank and water are untouched. `scripts/art/splash/render.sh` still renders the whole picture anew and gives the same tower.

## Rishabhs and Snow Cube (27 December 2026)

- Both follow a contributor's photographs: Rishabhs with its yellow picture board in front and a counter that is open in front and round the corner on the left-hand side, under a navy name board, and Snow Cube as a navy kiosk with a white roof. What is seen and what is guessed: `docs/food-places-evidence.md`.
- New places to sit: twelve at three black tables outside Rishabhs. Tables, posts, bins and the basins are solid.
- Someone stands behind the left of the counter to take orders and can be greeted, and a wash basin hangs on either side wall, as a student asked. The voice is the browser's own, as at Ashwins.
- People can now walk under Rishabhs' roof up to the counter. Before, the whole outline was one solid block.
- No advertisement is lettered.
