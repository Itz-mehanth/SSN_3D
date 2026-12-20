# Gameplay visual QA

Start the local demo with `npm.cmd run dev -- --port 5173 --strictPort`.

The baseline Chrome review used Low graphics and a Windows software renderer after the default full-size capture timed out. The existing [CDC landscape archive](../reports/visual-qa/pilot-landscape-overview.png) and [street-view archive](../reports/visual-qa/campus-drive-desktop.png) show the same area in an earlier UI version.

The asset previews show an upright 1.80 m bicycle and 2.10 m motorcycle, distinct tyres and front assemblies, and saddles above their frame centers. Their placements are estimated gameplay parking on mapped or reference-guided paving. The actual campus vehicle inventory remains unverified.

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `campus-bicycle.glb` | 108,184 | `c6b1f0f4a153a326aadcec00d29f5e842a2d1dbe101fe46a4774f82936e25ce0` |
| `campus-motorcycle.glb` | 105,412 | `5036bc91ba2e7fd81a15fbfe7c161dbe4962c88f20e8ac6a212e8caea19c9cb4` |

Rebuild the asset previews with `node scripts/build-rideables.mjs`. The script writes four-view previews under `reports/asset-builds/phase-0/` and reports the actual hashes.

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
