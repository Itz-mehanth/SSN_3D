# SSN World

SSN World opens a geographically grounded overview of the SSN College of Engineering campus in Kalavakkam. Phase 1 displays mapped building volumes, roads, paths, landmarks, and the proposed Career Development Centre pilot. The Phase 0 fixture viewer is available through the header.

## Run locally

Use Node.js 22.12 or newer in the Node 22 series and npm 10. In Windows PowerShell, run these commands.

```powershell
npm.cmd ci
npm.cmd run doctor
npm.cmd run dev
```

Open the local URL printed by Vite. The dev command rebuilds the campus overview from the checked-in OpenStreetMap snapshot and compiles the four Sculta fixtures. Choose aerial or plan view, drag to pan, scroll or pinch to zoom, and select a landmark to focus the map. The viewer labels the candidate boundary, heights and terrain confidence.

Choose **Landscape** or open `/?view=landscape` for the Career Development Centre environment. Drag to orbit and scroll or pinch to zoom. The sidebar links to the photos and records what the model estimates.

Choose **Drive** or open `/?view=drive` to steer on or off the mapped roads. Use **W/S** to accelerate or reverse, **A/D** to steer, **Space** to brake, and **R** to reset. Use the **arrow keys** to orbit or raise and lower the camera. The **mouse wheel** and **+/−** change camera distance. The on-screen controls support touch. The live map tracks the car and its heading, and the hotspot list jumps to a clear nearby spawn.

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
