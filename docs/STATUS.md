# Project status

The campus viewer includes a drivable compact car, walkable free-roam mode, and Sculta-reconstructed buildings grounded in the supplied aerial and ground-level references.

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

## Fronts of buildings

Drawn from photographs supplied by the user. They are not stored in the repository, nothing was measured on site, and all sizes are estimates by eye.

- **How it works**: `shelter` in a building's style (`data/campus/world-extras.json`) puts its roof, and any upper rooms, out over walls that are set back at the ground. The footprint then holds the walls (`outlines` in `data/campus/footprint-corrections.json`), so people can walk in under the roof. The columns are solid. Raised floors, planters and low walls are in `data/campus/frontages.json`.
- **Administrative Block**: a flat white roof with a grey stripe on pairs of columns, three black steps to an arched glass door set back in the south-east corner behind an oval hedge, slabs laid in circles round it, and on the roof the vent boxes, glass pyramid, planted well, tank and bougainvillea. The west and north sides are not visible in the photographs, so their windows are guesses.

## Front of the fountain garden

Low pale walls with stone tops, hedges, a raised platform, a stone ball and a map board (`data/campus/fountain-garden.json`), read by eye from photographs supplied by the user. The board shows the campus map as the site draws it, and walking up to it opens the site's own map, once for each visit (`mapBoardReach` in `apps/web/src/campus.tsx`). Sizes are estimates.

## Walk from the Administrative Block to Rishabhs

Follows two photographs supplied by the user: a concrete walk, three steps with a ramp and a handrail beside them, a landing, and a slope down to the road (`terraces`, `ramps`, `bins` and `boards` in `data/campus/frontages.json`). The photographs do not show how the walk goes on to the road, so the slope is a guess, and so are the names on its blue board, which cannot be read.

## Positions in the middle of campus

The library, theatre, Rishabhs and the walks between them were checked against a wide aerial view supplied by the user, fitted to twenty corners of the mapped buildings (they agree within about 4 m). Everything here is an estimate by eye, not a survey, and the picture is not stored in the repository.

- **Central Library**: now a two-storey solar-roofed block right behind the CDC with a low red-roofed hall in its south-east corner. `libraryParts` in `scripts/campus-buildings.mjs` holds the layout; the drawing, walls and tree clearing read it. Floor counts and the covered entry are guesses.
- **Career Development Centre**: its south-east corner is square. `data/campus/footprint-corrections.json` adds the corner that the map leaves out.
- **Open-air theatre**: turned so the stage and its curved canopy are in the south-east, on an open field. The steps can be climbed; the stage, posts and back of the seats are solid. The shape of the seats is a guess.
- **Rishabhs** is 5.5 m further north, the same distance from the road.
- **New**: a walk between the two CSE blocks, a walk to the theatre, and the bare parking ground beside the CSE Annexure.
- **Left alone**: the CSE walk. The map's line and the aerial's road label differ by about 5 m, and trees hide the paving.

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

## Flicker and open roofs (24 December 2026)

- Fixed: the clock tower's red ring and the fountain's paving flickered from the air. The aerial camera's near plane sat at 1 m, too coarse for paving 4 to 5 cm above the lawn; it now rises with the camera.
- Fixed: all 13 tiled roofs (hostel blocks, guest house, PG mess, villas, School of Management) looked open from the air. Their slopes were built facing indoors, so they were never drawn. The School's courtyard edge was missing too.
- Lettering on academic blocks sits 40 cm higher, because the first-floor ledge hid its lower half from the ground.

## Rishabh Food Court (24 December 2026)

- Added Rishabh Food Court, with a name pin on the opening view. Sources and guesses are listed in [World](WORLD.md).
- Tables, chairs, benches, posts and the basin at Metro Cafe and Rishabh are solid, and their 24 seats can be sat on (`E`). They are listed once, in `apps/web/src/world/shops.ts`.
- Not checked: nothing was measured on site, and how sitting looks to a second online player. A current photo of each side is needed. The AR model has not been rebuilt, so it does not show the food court yet.

## Ashwins Store (24 December 2026)

- Added Ashwins Store, with a name pin on the opening view. Its furniture is solid and its 8 seats can be sat on. Sources and guesses are listed in [World](WORLD.md).
- Two shopkeepers can be greeted (`T`). Both are simply called Anna, and no real person is named. Their looks and words are invented, and their replies are subtitles without a recorded voice.
- The white floor inside lies 3 cm above the paving that runs under it. At the same height the two flickered.
- Not checked: nothing was measured on site, and the only photos found are from 2017. The AR model has not been rebuilt, so it does not show the store yet.

## Shop positions (24 December 2026)

- Metro Cafe moved 8 m south and turned to face the CSE walk; Rishabh moved with it and faces the road; Ashwins opens towards the hostel road. The directions come from a student and were not measured on site.
- On the campus map, a name with no room above its dot goes beside or below it, so neighbouring names all show.

## Welcome display at the fountain (25 December 2026)

- A small lit board hangs between the two pillars of the fountain garden's north entry, facing the car park, with "Welcome to SSN College of Engineering" running across it. It follows a contributor's photo; the size and height are estimates. People walk under it.
- For anyone whose device asks for less motion, the whole message stands still.
- The script lettering uses whichever script font the device has, so its shape differs a little between devices.

## Clock tower and Vama Sundari Park (25 December 2026)

- Rebuilt the clock tower after three pictures the user supplied: a daylight close-up, a night photo and an aerial view. It is four slabs around an open core, each curving out into a leg in the pool, with a clock on every face, slots at the corners and concrete ties across them. The clocks do not run.
- The steps and the two rings of flower beds are the ones that were there before. The red walk now fills the mapped plaza around them (36.7 m radius, the same as the aerial view shows).
- The promenade is one wide walk with two planted strips and clipped trees on both sides, ending in a paved forecourt. Six garden walks are new or moved. They replace three schematic paths from OpenStreetMap, listed in `data/campus/park-landscape.json`.
- Not checked: nothing was measured on site. The height (17 m, judged from a fourth picture of the whole plaza), slab sizes and step layout are estimates. That picture also shows three wide flights of steps, hooked planters and palm beds, and the aerial view shows the planting in three wedges; both were built, then left out because the earlier flower beds were preferred. The AR model and the app icon still show the earlier tower.
- Loading picture (26 December 2026): the new tower was traced on its own with the picture's camera, sun and sky, brightened to the grey it has on the site, and set into the existing picture. Everything else in the picture is unchanged, including the tower's faint reflection in the lake. A full run of `scripts/art/splash/render.sh` would draw it all afresh from the built site.

## The CSE walk's ends (25 December 2026)

- The walk used to run on to the middle of the road and stop there in a rounded stub. Both ends now stop at the kerb, open out with rounded corners, and the kerb is dropped across them. The corner radius (1.8 m) is an estimate.

## Walk from the fountain to Rishabhs (25 December 2026)

- A paved walk now leaves the fountain garden's west entry, passes the south-east corner of the Administrative Block and joins the north end of the road that Rishabhs stands on. It is in `data/campus/extra-walks.json`, because OpenStreetMap does not have it.
- Its line, widths and the paved corner are estimates from an aerial view the user supplied, fitted to the mapped building and road. In that view the fountain stands about 6 m further south than it does here, so the walk bends to meet the corner of the building.
