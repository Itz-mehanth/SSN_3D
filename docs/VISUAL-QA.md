# Gameplay visual QA

Start the local demo with `npm.cmd run dev -- --port 5173 --strictPort`.

The baseline Chrome review used Low graphics and a Windows software renderer after the default full-size capture timed out. The existing [CDC landscape archive](../reports/visual-qa/pilot-landscape-overview.png) and [street-view archive](../reports/visual-qa/campus-drive-desktop.png) show the same area in an earlier UI version.

The asset previews show an upright 1.80 m bicycle and 2.10 m motorcycle, distinct tyres and front assemblies, and saddles above their frame centers. Their placements are estimated gameplay parking on mapped or reference-guided paving. The actual campus vehicle inventory remains unverified.

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `campus-bicycle.glb` | 108,184 | `c6b1f0f4a153a326aadcec00d29f5e842a2d1dbe101fe46a4774f82936e25ce0` |
| `campus-motorcycle.glb` | 105,412 | `5036bc91ba2e7fd81a15fbfe7c161dbe4962c88f20e8ac6a212e8caea19c9cb4` |

Rebuild the asset previews with `node scripts/build-rideables.mjs`. The script writes four-view previews under `reports/asset-builds/phase-0/` and reports the actual hashes.

## Reference kit geography pilot

The fixed-camera Low preset review compared the corridor to R061, its extent and adjacent buildings to annotated R063, and the Library approach to R068. The revised renders show smaller grooves, alternating paver orientation, and continuous paving and hedges leading to the Library landing. Low preset foliage still has visibly simplified crowns and repeating trunk silhouettes compared with the photo. The Library facade and approach grade still need field dimensions. The path surface and modeled landing use display heights of 0.475 m and 0.39 m respectively.

- [Corridor before](../reports/visual-qa/reference-kit/before-corridor.png) and [corridor after](../reports/visual-qa/reference-kit/final-corridor.png)
- [North-up plan before](../reports/visual-qa/reference-kit/before-plan.png) and [north-up plan after](../reports/visual-qa/reference-kit/final-plan.png)
- [Library approach](../reports/visual-qa/reference-kit/final-library.png) and [portrait corridor](../reports/visual-qa/reference-kit/final-corridor-mobile.png)
- [Library walk in the production demo](../reports/visual-qa/reference-kit/library-playable-desktop.png) and [portrait touch controls](../reports/visual-qa/reference-kit/library-playable-mobile.png)

The fixed Chrome cameras sampled 319 draw calls and 744,211 triangles at 1100 × 720, and 202 draw calls and 577,095 triangles at 390 × 844. The original views sampled 317/617,655 and 203/463,035 respectively. These measurements are draw statistics for the rendered frame. The extra visible hedge and branch detail adds geometry. The portrait capture and browser checks used desktop Chrome, with physical phone speed and memory still unmeasured.

Sculta 0.4.7 exported `ssn-central-library-sculta-4a0aa8458585.glb` at 107,992 bytes. The normalized snapshot reports SHA-256 `4a0aa845858519e99da64617fa84e951d95af641fb116a57738b37fd92f33081`. The browser loads the content-addressed GLB through the normal asset loader. The fixed-camera review loaded 26 model files and 33 mapped routes.

The production demo built and all 20 integration tests passed. Chrome verified the Library spawn, keyboard approach, portrait joystick movement and touch cancellation. In a separate live walkthrough, the avatar sprinted west from the Library junction, turned near the Brew Lounge junction at `[-94.26, 133.56]`, and followed the corridor east through the junction to `[240.06, 133.03]`. The fixture viewer passed. The broader non-capture run found failures in the overview heading assertion and multiplayer status assertion. The motorcycle touch run timed out on displacement in that batch and passed on an isolated rerun. Its separate 640 × 440 Low street sample on Iris Xe reached 20 FPS over six frame intervals.

```powershell
npm.cmd run build:demo
npm.cmd test
npx.cmd --no-install playwright test apps/web/tests/reference-corridor.spec.mjs apps/web/tests/rideables.spec.mjs
```

For the fixed-camera captures, leave `npm.cmd run dev -- --port 5173 --strictPort` running and execute `node scripts/capture-reference-pilot.mjs` in a second terminal. For the playable view, open `http://127.0.0.1:5173/?place=central-library` and choose **Explore**.

## CDC and fountain approach

The fixed-camera review used R006 for the blue glass and entrance planting, R042–R043 for the fountain-facing orientation, and R054 for the relationship between the open approach and the pergola. The glazed entrance now reads blue against the pale facade and the new palms frame the landing. The Low render still simplifies the foliage and entrance framing compared with the photographs.

- [CDC baseline](../reports/visual-qa/hero-area/cdc-before.png) and [CDC at sunset](../reports/visual-qa/hero-area/cdc-sunset.png)
- [CDC in the morning](../reports/visual-qa/hero-area/cdc-morning.png) and [CDC at night](../reports/visual-qa/hero-area/cdc-night.png)
- [Portrait capture](../reports/visual-qa/hero-area/cdc-mobile.png), [fountain approach](../reports/visual-qa/hero-area/fountain-entry.png) and [courtyard oblique](../reports/visual-qa/hero-area/fountain-oblique.png)

The matching Low sunset camera recorded 351 draw calls at 1100 × 720 and 227 at 390 × 844 both before and after. Triangle counts rose from 839,075 to 840,559 and from 670,635 to 672,119 respectively. These are fixed-frame Chrome draw statistics. A production-build browser test walked from 18 m out, passed under the pergola, reached the basin clearance boundary, then walked back to the approach. The Library touch and keyboard regression also passed.

Run the local demo as above, then use the hero camera presets. Choose Water Fountain in the campus view and select **Explore** for the playable entry.

```powershell
$env:SSN_CAPTURE_ZONE = 'hero'
$env:SSN_CAPTURE_LIGHTING = 'Sunset' # Morning and Night also work
node scripts/capture-reference-pilot.mjs
npx.cmd --no-install playwright test apps/web/tests/fountain-approach.spec.mjs apps/web/tests/reference-corridor.spec.mjs
```

## Fountain garden planting

R054 was the reference for the continuous bougainvillea crown, hanging bracts, and low hedges around open lawn. The two browser iterations refined the larger clumps with a generated leaf pattern and brought the groundcover lower into the inner bed. The match is clearest from the path and inner walkway. Individual planting and the canopy profile remain estimates, and the low-detail foliage masses are still visible at close range.

- [Entrance before](../reports/visual-qa/fountain-planting/entry-before.png) and [entrance after](../reports/visual-qa/fountain-planting/entry-after.png)
- [Inner hedge before](../reports/visual-qa/fountain-planting/beds-before.png) and [inner hedge after](../reports/visual-qa/fountain-planting/beds-after.png)
- [Courtyard oblique](../reports/visual-qa/fountain-planting/oblique.png) and [portrait entrance](../reports/visual-qa/fountain-planting/entry-mobile.png)

On the Low preset the matched entrance drew 273 calls on desktop and 188 in portrait both before and after. Triangles rose from 851,366 to 881,146 at 1100 × 720 and from 713,042 to 742,822 at 390 × 844. The fountain GLB shrank from 7,317,320 to 7,186,332 bytes. The new SHA-256 is `cb6b58f9cee6175eef2520fb926bc31dd28982b6887e237efe81733cd96e5a4c`. The render checks used Chrome on desktop with a resized viewport for portrait. Phone GPU performance remains unmeasured.

With the dev server running, set `$env:SSN_CAPTURE_ZONE = 'fountain'` and run `node scripts/capture-reference-pilot.mjs`. The production browser smoke test loads the fountain GLB and checks entry, clearance at the basin, and return through the pergola.

## Fountain water and Clock Tower planting

The fountain garden now has green foliage beneath separate pink bracts and shorter hanging sprays. The Clock Tower keeps its clipped bed shapes and scattered flower color. The bowl spill falls to a narrow ring in the basin and throws up a second, smaller spray. Chrome confirmed that both shader clocks advance in Explore.

- [Fountain bowl and basin](../reports/visual-qa/landmark-detail/landmarks-after-fountain-water.png) and [pergola approach](../reports/visual-qa/landmark-detail/landmarks-after-fountain-entry.png)
- [Clock Tower beds](../reports/visual-qa/landmark-detail/landmarks-after-clock-beds.png) and [outer flower bed close-up](../reports/visual-qa/landmark-detail/landmarks-after-clock-flowers.png)
- [Portrait fountain](../reports/visual-qa/landmark-detail/landmarks-after-fountain-water-mobile.png)

The captures use desktop Chrome on Low at 1100 × 720 and 390 × 844. Some outer bracts still read as separated shapes against the sky, and the Clock Tower hedge shoulders and stair seams are visible in the close-up. Physical phone GPU testing remains open. The fountain flow settings and individual plant sizes are estimated.

At the matched basin camera, desktop draw calls dropped from 237 to 235 and triangles rose from 779,730 to 815,430. Portrait calls dropped from 138 to 136 and triangles rose from 646,518 to 682,218. The fountain model shrank from 7,186,332 to 6,304,196 bytes. The Clock Tower model grew from 1,771,704 to 1,927,224 bytes.

- Fountain SHA-256 `39b92667123a03c46786cad62e65436526f478a605b90fcbc8dad62cbcb665c3`
- Clock Tower SHA-256 `e337f878c013550de5e5e6b117abd4ecf5502b638d12c3a5a820d61bca418030`

```powershell
$env:SSN_CAPTURE_ZONE = 'landmark-detail'
node scripts/capture-reference-pilot.mjs
npm.cmd run world:verify
npm.cmd run build:demo
npx.cmd --no-install playwright test apps/web/tests/fountain-approach.spec.mjs
```

## P0 backlog verification

- [Capture before the cache fix](../reports/visual-qa/backlog-p0/capture-before.png) and [offline library after reload](../reports/visual-qa/backlog-p0/capture-offline.png)
- [Landscape](../reports/visual-qa/backlog-p0/desktop-landscape.png), [plan](../reports/visual-qa/backlog-p0/desktop-plan.png) and [walk after restarting WebGL at 844 × 390](../reports/visual-qa/backlog-p0/recovered-walk.png)
- [Driving controls at 390 × 844](../reports/visual-qa/backlog-p0/car-portrait.png) and [at 844 × 390](../reports/visual-qa/backlog-p0/car-landscape.png)

Capture previously loaded its shell offline and then failed on `app.mjs`. Vite returned `Vary: Origin` and the precache and module requests used different Origin headers. The fixed lookup applies only to the versioned Capture shell's public file list. Chrome confirmed the imported fixture image decoded after offline reload, the measurement persisted, and the private ZIP export still worked. Physical phone camera, compass, installation and eviction remain open.

The WebGL test sampled rendered pixels before and after orientation changes and a forced context loss. It confirmed that a Low graphics restart repainted the campus. The rideables test measured control bounds and center hit targets at desktop, short landscape and portrait sizes. The narrower portrait chase camera reduces cropping while leaving the landscape camera unchanged. The motorcycle approach timed out twice in the browser batch and passed when rerun alone. The available frame samples were from Intel Iris Xe and vary with workload. These are browser checks on a desktop, with physical-device performance and resume still pending.

Vercel's production alias reported `READY` from `main` at `adbe1de`. Chrome returned HTTP 200 for the world, campus dataset, and Capture page and rendered the campus. The local changes are ahead of that release. The approved dataset still gates the public build. [Public demo](https://ssn-3d.vercel.app/)

```powershell
npm.cmd run doctor
npm.cmd run build:demo
npm.cmd test
npm.cmd run assets:validate
npx.cmd --no-install playwright test apps/web/tests/capture.spec.mjs apps/web/tests/graphics-recovery.spec.mjs apps/web/tests/rideables.spec.mjs
```

## Social overlays

Chrome in Low graphics verified the Friends → Emotes → Chat flow at the Library, then switched into Settings and back. The test used local multiplayer and synthetic bilingual chat text. The draft survived, typing did not feed movement, Escape restored focus to the chat button, and walking controls became active again. The short-landscape panel sits clear of the right-side walk buttons.

The production web build, all three focused browser tests (overlays, local multiplayer and graphics recovery), and ten focused Capture and multiplayer integration tests passed. The graphics test now waits for the old canvas to detach before judging its replacement. Real phone keyboards and hosted multiplayer remain unverified.

- [844 × 390 landscape chat](../reports/visual-qa/social-overlays/chat-844x390.png)
- [390 × 844 portrait chat](../reports/visual-qa/social-overlays/chat-390x844.png)

```powershell
npm.cmd run build:demo --workspace @ssn-world/web
npx.cmd --no-install playwright test apps/web/tests/social-overlays.spec.mjs apps/web/tests/multiplayer.spec.mjs
```

## Browser walkthrough

The final Chrome run used the actual demo build. It exited the original car, mounted and rode the bicycle, braked, dismounted, and mounted the motorcycle. It verified that the parked bicycle kept its position. At 390 × 844, the run checked ignition, simultaneous acceleration and steering, no text selection, and no horizontal overflow.

- [Original car at the pilot start](../reports/visual-qa/rideables/car-baseline.png)
- [Same 640 × 440 view before the shrub and palm reduction](../reports/visual-qa/rideables/street-before-vegetation.png)
- [Low street view at 1440 × 900](../reports/visual-qa/rideables/street-desktop.png)
- [Bicycle after braking on the paved approach](../reports/visual-qa/rideables/bicycle.png)
- [Motorcycle and ignition HUD at 390 × 844](../reports/visual-qa/rideables/motorcycle-mobile.png)

The first portrait capture exposed overlap between the speedometer and social buttons. The final capture shows the speedometer below the social row. The Playwright test checks the separation and verifies both travel and heading change from simultaneous touch input. The desktop capture shows the simpler Low vegetation at the same paved approach.

```powershell
npm.cmd run build:demo
npx.cmd --no-install playwright test apps/web/tests/rideables.spec.mjs --output test-results/rideables-final-qa
```
