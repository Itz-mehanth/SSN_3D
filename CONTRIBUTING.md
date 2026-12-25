# Contributing to SSN World

Anyone can help, including students without coding or 3D modelling experience. Start with one building, path, landscape area or reproducible bug.

## Where files belong

| Contribution | Path |
| --- | --- |
| Building GLB | `assets/supplied-campus/ssn-<building>.glb` |
| Editable Sculta model | `assets/source/sculta/buildings/<building>/` (create for new buildings) |
| Landmark Sculta source | `assets/source/sculta/landmarks/<landmark>/` |
| Props | `assets/source/sculta/props/` |
| Building placement | `data/campus/model-placements.json` |
| Geographic evidence | `data/campus/geo-evidence/` |
| Local architectural photos | `references/architecture/<building>/` |
| Local landscape photos | `references/landscape/<area>/` |
| Shareable reference metadata | `references/catalog/<building-or-area>.md` (create as needed) |
| Web UI and rendering | `apps/web/src/` |
| Data and asset generation | `scripts/` |
| Tests | `tests/integration/`, `apps/web/tests/` |

The architecture and landscape photo folders are intentionally gitignored. Do not force-add photos. Share permission-cleared references via an issue or an approved accessible link, and commit their metadata in the catalog. Never commit unlicensed images or identifiable people without appropriate permission.

## Path A: Photos and campus knowledge (no coding required)

Open a GitHub issue titled `Reference: <building or area>`. Include official/common name, latitude/longitude if known, date, photo direction, approximate dimensions if measured, and permission or license. Attach only photos you are authorized to share; otherwise provide a link and usage restrictions. Useful views: front, back, both sides, entrance, roofline and surrounding roads. Avoid private interiors and sensitive information. For trees, capture canopy extent and nearby landmarks. Maintainers can integrate the evidence without requiring you to clone the repository.

Example catalog entry:

```md
# Building or area name
- Location: latitude, longitude (WGS84)
- OSM feature: way/<verified-id> or relation/<verified-id>
- Capture date:
- Photographer/source:
- License or permission:
- Reference links:
- Views and measured dimensions:
- Uncertainties:
```

## Path B: Build a 3D model

1. Check the roadmap and existing issues. Confirm the building identity, exterior references and mapped footprint before modelling.
2. Fork and clone the repo. Use Node 22.12+ (Node 22 series) and npm 10. Run `npm ci`, `npm run doctor` and `npm run dev`.
3. Read [the bundled Sculta skill](.agents/skills/sculta/SKILL.md) and existing landmark source examples. Use the pinned Sculta CLI for procedural modelling. Other code-based tools may export GLB as well.
4. Keep editable source in the appropriate source directory. For a new building, export a self-contained GLB to `assets/supplied-campus/ssn-<building>.glb`. Use lowercase kebab-case, metres, Y-up, ground-level base and a documented front orientation. Avoid baked roads, trees and surrounding buildings. Keep materials and geometry efficient.
5. Register the model in `data/campus/model-placements.json`. Example (replace the placeholder with the independently verified existing feature ID):

```json
{
  "feature": "way/REPLACE_WITH_VERIFIED_ID",
  "file": "ssn-example-building.glb",
  "label": "Example Building",
  "omit": []
}
```

The importer requires a mapped footprint, unique feature ID, valid GLB with no external resources and an omit array. Optional prefix and omit names filter architectural meshes; optional evidence must match an existing identity. See [the importer](scripts/campus-models.mjs). Placement is provisionally fitted to the footprint; inspect scale, entrance orientation and collisions. If the footprint is missing, submit geographic evidence first rather than inventing a location. New Sculta building sources are not automatically compiled by the current landmark pipeline: include the export command and resulting GLB.

6. Run the checks below and review the model in aerial and drive views. Include source evidence, export instructions, model size and before and after pictures in the PR.

## Path C: Geographic and vegetation data

Use `data/campus/geo-evidence/` for evidence and the existing planting configuration files in `data/campus/` for placement rules. Preserve WGS84 source coordinates and the established local-metre transform. Record source, date, license, uncertainty and feature IDs. Distinguish actual measured tree positions from estimated canopy. Do not copy proprietary satellite imagery into Git or infer exact tree locations from aggregate counts. Keep pitches, roads, buildings, water and verified open areas clear.

## Path D: Web development and QA

Use `apps/web/src/` for UI, rendering and controls. Use `scripts/` for generation logic. Add regression tests for changes to geometry, collisions or interactions. Report bugs with location, view, device/browser, reproduction steps and screenshots.

## Validation and pull requests

```bash
npm run data:normalize
npm run world:verify
npm run assets:build
npm run assets:validate
npm test
npm run test:e2e
npm run build:demo
```

Use a focused branch, e.g. `feat/library-model`. Do not commit generated files under `apps/web/public/world/`, node_modules, dist or raw imagery. Do not bypass the approved-dataset production build gate. Open a PR with a summary, evidence, changed files, checks actually run and known limitations. If you cannot run a check, say so.

**Before and after pictures are required in every PR that changes how the campus looks or behaves.** Take both on the 3D site from the same spot, at the same time of day, and drag them into the PR description. For something new, the before picture is the empty place. If nothing on screen changes, write "No visual change". Keep people's faces and private details out of the pictures.

See [README](README.md), [data provenance](docs/DATA-PROVENANCE.md), [status](docs/STATUS.md) and [toolchain](docs/TOOLCHAIN.md). The project is under the [MIT License](LICENSE), and contributions are accepted under the same license. Contribute only material you have rights to submit, and add anything made by someone else to [THIRD-PARTY.md](THIRD-PARTY.md) with its author, source and license.
