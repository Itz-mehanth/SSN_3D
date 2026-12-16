# SSN World

SSN World opens a geographically grounded overview of the SSN College of Engineering campus in Kalavakkam. Phase 1 displays mapped building volumes, roads, paths, landmarks, and the proposed Career Development Centre pilot. The Phase 0 fixture viewer is available through the header.

## Run locally

Use Node.js 22.12 or newer in the Node 22 series and npm 10. In Windows PowerShell, run these commands.

```powershell
npm.cmd ci
npm.cmd run doctor
npm.cmd run dev
```

Open the local URL printed by Vite. The dev command rebuilds the campus overview from the checked-in OpenStreetMap snapshot and compiles the Water Fountain, Clock Tower and fixture assets with Sculta. Choose aerial or plan view, drag to pan, scroll or pinch to zoom, and select a landmark to focus the map. The viewer labels the candidate boundary, heights and terrain confidence.

Choose **Landscape** for the Career Development Centre environment. Select **Water Fountain** or **Clock Tower** for separate close-ups. Drag to orbit and scroll or pinch to zoom. The details overlay links to the photos and historical vegetation inventory.

Choose **Drive** or open `/?view=drive` to steer on or off the mapped roads. Use **W/S** to accelerate or reverse, **A/D** to steer, **Space** to brake, and **R** to reset. Drag the canvas to orbit or tilt the camera. Scroll, pinch, or use **+/−** to zoom. Open the **Drive controls & hotspots** overlay for the touch pedals and landmark jumps. The live map tracks the car and its heading.

The aerial, landscape, and drive views use eight supplied exterior models with provisional footprint fits and two Sculta-built landmarks. The plan view shows the mapped outlines. Map details and driving controls open over the 3D canvas.

## Verify the project

```powershell
npm.cmd run data:normalize
npm.cmd run world:verify
npm.cmd run assets:build
npm.cmd run assets:validate
npm.cmd test
npm.cmd run test:e2e
npm.cmd run build:demo
```

The browser tests use installed Google Chrome. Set `$env:SSN_BROWSER_CHANNEL = 'msedge'` to use installed Edge. `npm.cmd run qa:capture` refreshes screenshots in `reports/visual-qa/`. The static demo build is in `apps/web/dist/`. The public campus build requires an approved campus dataset.

See the [project status](docs/STATUS.md), [campus data provenance and pilot reference checklist](docs/DATA-PROVENANCE.md), [pinned toolchain](docs/TOOLCHAIN.md), and [master plan](SSN-WORLD-CODEX-MASTER-PLAN.md).
