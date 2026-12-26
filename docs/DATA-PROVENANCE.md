# Campus data provenance

## Sources and usage

| Source | Role | Usage |
| --- | --- | --- |
| [OpenStreetMap map extract](https://api.openstreetmap.org/api/0.6/map.json?bbox=80.1879,12.7478,80.2047,12.7563) and [college boundary way 128920944](https://www.openstreetmap.org/way/128920944) | Candidate perimeter, buildings, paths, roads, pitches, green areas, and point anchors | © OpenStreetMap contributors. The source and derived map data are available under [ODbL 1.0](https://www.openstreetmap.org/copyright). The viewer links to attribution and the derived dataset download. |
| [Official SSN campus map](https://www.ssn.edu.in/campus-map/) and [institutional site plan](https://www.ssn.edu.in/wp-content/uploads/2025/02/SSN-NAAC-SSR-2017.pdf#page=164) | Institutional identity and general campus layout | Reference links. The viewer uses the OSM vector data for coordinates. |
| [SSN energy audit](https://www.ssn.edu.in/wp-content/uploads/2025/03/7.1.6_ENERGY-AUDIT-REPORT-SSN-23.06.2022.pdf#page=9) and [SSN auditorium page](https://www.ssn.edu.in/infrastructure-auditorium/) | Administration, Mechanical, and auditorium identities. The audit also shows the Career Development Centre and its setting. | Reference links. Phase 1 contains generated geometry and UI. |

The extract was retrieved on 16 December 2026 at 01:44:59 UTC. The original response SHA-256 is `80556c77f6a6126aaf23bab637a3dc62c733ee4e5675ff34b4f6a2763a80afbe`. The local original is under `data/raw/`. The checked-in [reduced snapshot](../data/campus/osm-snapshot.json) retains 1,491 relevant elements and geometry dependencies, source IDs, tags, versions, and edit timestamps. Contributor account fields and unrelated elements were removed. The original response and reference imagery are outside the browser bundle.

The Overpass mirror returned a database socket error and the main instance returned HTTP 406 for the bounded query. The read-only OpenStreetMap map API served the same geographic area. The local offline build uses the checked-in snapshot. `npm run data:fetch` explicitly requests a new snapshot and preserves its raw response by hash.

## Extent and coordinates

The candidate OSM ring is version 7 and encloses **758,150 m²** in [WGS 84 / UTM zone 44N](https://epsg.io/32644). It is around 1,705 m east–west and 821 m north–south by its bounding box. SSN and SNU Chennai share the Kalavakkam site, so the relationship between the candidate and the institutions’ full property extent needs an approved perimeter. [SSN FAQ](https://www.ssn.edu.in/faq-to-students-parents-ssnce/)

The canonical [boundary GeoJSON](../data/normalized/campus-boundary.geojson) uses WGS84 longitude and latitude. The Three.js scene is in local metres with the WGS84 origin at **80.196100° E, 12.752200° N**, or 412,735.708 m E and 1,409,867.851 m N in UTM. Positive X is easting, positive Y is up, and negative Z is grid north. The north arrow accounts for the 0.177° difference between grid and true north at the origin. Height zero is a display datum.

| Anchor | OSM point | Longitude | Latitude | Identity cross-check |
| --- | --- | ---: | ---: | --- |
| Administration Block | [5147015165](https://www.openstreetmap.org/node/5147015165) | 80.1954201 | 12.7516582 | Listed as Admin Block in SSN’s audit. |
| Mechanical Block | [5147015166](https://www.openstreetmap.org/node/5147015166) | 80.1943436 | 12.7516582 | Listed as Mechanical Block in SSN’s audit. |
| Main Auditorium | [5147015167](https://www.openstreetmap.org/node/5147015167) | 80.2001685 | 12.7528520 | SSN documents two auditoria. The point and main-auditorium label come from OSM. |

The three point pairs measure 116.9 m, 532.1 m, and 646.0 m on the projected grid. Each agrees within 2 m with an independent distance approximation from the source coordinates. The tests cover the closed campus ring, projection round trips, east and north directions, courtyard holes, line clipping, and the pilot square. The institution references establish landmark identities. Landmark coordinate accuracy remains at OSM confidence pending field or survey checks.

## Inventory and gaps

- **55 building footprints** include multipart polygons and holes. One height comes from an OSM `height` tag. Fifty are coarse estimates using 3.2 m per mapped level. Four lack height tags and use visibly marked 5 m placeholders. Facades, openings, materials, and roofs need reference coverage.
- **25 roads, 8 paths and 10 mapped open areas** fall within the candidate boundary. Road and path widths are display estimates. The map records OSM access tags for later review. Path coverage and access require confirmation, including two converging OSM footways near the circular feature north of the pilot.
- **13 source features** were outside the candidate boundary and zero were omitted for geometry defects. The normalized snapshot retains the excluded IDs. The map displays a flat campus base. Elevation, vegetation, complete building coverage, and campus property limits remain unverified.

## Candidate pilot

The 100 × 100 m square is centered on the mapped [Career Development Centre footprint](https://www.openstreetmap.org/way/1435780748). Its local bounds are X −28.556 to 71.444 m and Z 2.137 to 102.137 m. The OSM extract contains one mapped path crossing the square with unspecified access. The audit identifies the CDC and shows its entrance landscape, providing a reference for the selection. Confirm the walkway, public access, and the pilot boundary before detailing the site. [SSN energy audit](https://www.ssn.edu.in/wp-content/uploads/2025/03/7.1.6_ENERGY-AUDIT-REPORT-SSN-23.06.2022.pdf#page=9)

Collect reference photos that the project can use for the CDC front, both sides, rear if accessible, roofline, signage, main entrance and the approach along the adjacent path. Include the adjoining buildings and nearby paved and landscaped edges visible within the square. Record where and when each view was taken, its usage permission, and at least one horizontal and one vertical measured dimension with uncertainty.

## Pilot landscape references

| Photo | Observations used in the model | Local reference SHA-256 |
| --- | --- | --- |
| [CDC approach aerial](https://assets.findmycollege.com/FMC_IMAGES/75/assets/sri-sivasubramaniya-nadar-college-of-engineering-kalavakkam-featured.jpg) | Muted drive surface, raised pale kerbs, open grass, palms, and broadleaf shade canopy. | `15f36f2bfb721a00fd33bffdbf48be836090fd69d12676916946144b8566756a` |
| [CDC courtyard photograph](https://www.highereducationdigest.com/wp-content/uploads/2019/04/Img-3_800x480-5.jpg) | Pale slab paving, low clipped hedges, lawn edges, and mixed planting heights. | `54f634b9dc3959cdf1f44656afbb800ad06be4aa07aa2cfe4aeb52751a0f5118` |
| [SSN campus brochure](https://www.ssn.edu.in/wp-content/uploads/2025/02/SSN-Brochure-2023.pdf#page=1) and [SSN energy audit](https://www.ssn.edu.in/wp-content/uploads/2025/03/7.1.6_ENERGY-AUDIT-REPORT-SSN-23.06.2022.pdf#page=9) | Institutional context for the CDC, paving, ornamental planting, and the circular garden. | Links to the source publications. |

The two photographs were inspected at full size. The workspace copies live under ignored `data/raw/pilot-references/`. The viewer links to the original sources and uses generated materials and plant geometry.

The [landscape input](../data/campus/pilot-landscape.json) defines a 284 × 263 m context covering the 100 m pilot and adjacent mapped roads. Nine road and path centerlines come from the Phase 1 snapshot. Surface widths follow the Phase 1 display estimates. The visual pass uses a 0.24 m kerb band, a 0.14 m kerb rise and generated paving textures. Building footprints are excluded from the generated road, path and lawn surfaces.

Seventeen palms, fourteen broadleaf trees, and eight low shrubs are approximate placements in two OSM grass polygons. Their sizes, positions, and appearance use the photos as visual guidance. The build checks the proposed crown clearance against mapped routes and footprints. Near-camera grass follows the lawn polygons and estimated 1.31 m verges outside the pilot kerbs. The two photos show a fountain and planted pergola. Aligning them to a reliable map footprint remains open. The roads use the mapped centerlines as captured, including the footways in the adjacent northern lawn that still need a field check.

## Campus asset library

The supplied `3d_assets/` folder contains eleven landmark packs and four campus snapshots. All 190 GLB files passed a container and embedded-resource check. Content hashes identify 42 distinct GLBs across the folders. The v0.5 snapshot contains the asset registry, baked previews, six tree LOD models, seven procedural material sets, collision masks, and a GIS workbench. Its layout uses a schematic coordinate frame. The individual building assets are described by the pack as procedural reconstructions.

The GIS workbench identifies four candidate matches already present in the live OSM snapshot. These four files load in Three.js and returned zero Khronos glTF Validator errors or warnings. The table compares axis-aligned spans before any alignment, and the heights are GLB model dimensions.

| Asset | OSM feature | Model X × Y × Z | OSM footprint X × Z |
| --- | --- | --- | --- |
| CDC | `way/1435780748` | 68.7 × 12.0 × 27.2 m | 33.4 × 30.3 m |
| CSE exterior | `way/1435780741` | 74.0 × 9.0 × 64.0 m | 40.7 × 63.7 m |
| IT | `way/1435780742` | 38.2 × 8.5 × 27.2 m | 44.2 × 63.5 m |
| ECE | `way/525641243` | 42.2 × 8.5 × 27.2 m | 178.6 × 71.5 m |

The CDC preview shows a tall glazed bay and a low attached wing. Confirm the orientation and whether the footprint covers both volumes before selecting a transform. Use the standalone architectural shell for that review so its baked landscape can be evaluated independently against the live roads and planting.

The viewer uses eight supplied exterior GLBs from the v0.5 library. [Placement inputs](../data/campus/model-placements.json)

| Supplied exterior | Placement reference |
| --- | --- |
| Career Development Centre, CSE, and IT | Candidate way matches from the library GIS workbench. |
| Administration Block, Mechanical Block, and Main Auditorium | Building polygons containing their named OSM landmark nodes. |
| Electronics and Communication Engineering and Biomedical Engineering | Supplied geographic evidence identifies their OSM way and multipolygon relation. |

The provisional transforms preserve horizontal model proportions, fit each visible shell inside the oriented footprint bounds, and estimate frontage using nearby mapped roads. Vertical scaling uses tagged, estimated, or model heights as available. The web scene hides the listed landscaping meshes where the pack combines them with architecture. The Campus Plan continues to show OSM footprints. Facade orientation, missing wings, and survey accuracy still need field or reference checks.
## Supplied geographic evidence and fountain

The repository retains the supplied `SSN-Campus-Geo-Data` OSM feature index, WGS84 reference points and vegetation-zone inventory in [geo-evidence](../data/campus/geo-evidence/). The importer checks feature identities against the pinned OSM snapshot, projects the reference points into the existing EPSG:32644 grid, and checks the historic inventory totals. The representative points do not determine building outlines. The inventory has no planting coordinates or zone polygons.

The ECE model uses `way/525641243` and Biomedical uses `relation/19682649`. Both GLBs come from the v0.5 open world pack. The mapped outlines determine the provisional fit. Architectural proportions are retained horizontally and mapped levels guide the estimated height.

The [Water Fountain pack](../assets/source/sculta/landmarks/water-fountain/) describes the pool and flowering pergola beside the CDC. The user-supplied satellite close-up shows the fountain in the courtyard west of the CDC, aligned with the path entering from the north. The placement extends the mapped end of `way/529921193` by an estimated 13 m into the mapped lawn. The screenshot informs the relative position. The model coordinates come from the OpenStreetMap path and the estimated offset. [SSN 2022 energy audit, page 9](https://www.ssn.edu.in/wp-content/uploads/2025/03/7.1.6_ENERGY-AUDIT-REPORT-SSN-23.06.2022.pdf#page=9)

The [Clock Tower pack](../assets/source/sculta/landmarks/clock-tower/) was distributed as `SSN-Fountain-3D-Asset-Pack`. It depicts the central monument and terraced circular plaza. The tower is centred on `way/765659607`. Both placements are provisional and use the [landmark placement inputs](../data/campus/landmark-placements.json). [SSN IDP Clock Tower photograph](https://idp.ssn.edu.in/public/assets/images/slides/2.jpg)

The build removes overlapping demo ground and standalone Clock Tower approach slabs, thins repeated vine and blossom geometry, compiles each asset in strict batches, and joins and compresses the meshes for browser rendering. The normalized campus JSON records both content hashes.

## CDC frontage and fountain entry

R006 shows blue glazing with sky reflections and planting beside the CDC entrance. R042 and R043 identify the fountain-facing frontage. R040 and R054 show lower planting and palms in the surrounding lawn. The mapped CDC footprint remains `way/1435780748`. In the provisional fit, the CDC model center and fountain center share local Z `58.925 m`. The transformed front axis is about 0.72° from due west toward the fountain.

The supplied CDC shell remains the same asset. The [placement registry](../data/campus/model-placements.json) identifies its five glazing materials `g0`–`g4` and the importer checks those names in the actual GLB. The browser supplies an offline, procedurally generated reflection for those materials. The 299,996-byte source GLB has SHA-256 `1b0637de74ce93c05c50ad468c3d367c3b4d9dd37869a26e18a2174bc79c4ee7`. Two palms and one low shrub were placed from the entrance photographs and cleared against the generated paving and mapped building outlines. Their positions and dimensions are estimates.

The Fountain Explore entry uses the CDC-side approach. Its pedestrian collider follows the 3.86 m outer coping radius in the [Sculta fountain source](../assets/source/sculta/landmarks/water-fountain/architecture.sculta), with the standard 0.32 m player clearance. Both the basin and rim are authored dimensions. Field measurements and present-day entrance grades remain unverified.

## Fountain garden planting

R054 shows a continuous flowering ring with uneven edges, short trailing growth and clipped beds around open lawn. The [planting generator](../scripts/fountain-planting.mjs) uses that pattern with four overlapping canopy rows, smaller pink bracts, short vine trails, hedge leaf tips and low groundcover behind the inner hedge. It builds in the supplied fountain model's metre frame and uses deterministic sampling. Individual plant placement and size are estimates.

The fountain and Clock Tower remain independent Sculta exports. Three.js applies a small generated leaf pattern to the fountain's leaf and flower materials to give the larger surfaces visible detail at walking distance. The texture uses drawn shapes and the published model uses generated geometry. The supplied photographs remain private.

The fountain's thin bracts follow the irregular edges of the planted ring in R054. The Clock Tower reference frames show clipped borders, palms and scattered color in the beds. The update refines the existing bed geometry and uses estimated flower colors and positions. The foliage texture is shared by both landmarks. The fountain's spill starts at the authored bowl rim and lands in the blue basin. Its rate, height and spray radius are visual estimates because the still reference cannot establish flow.

## Roadside planting

The [2023 species rows](../data/campus/geo-evidence/species-selected-zones.csv) inform the weighted mix of palms and broadleaf trees along the [selected road corridors](../data/campus/roadside-planting.json). The main-road and CSE/IT species totals are checked against their inventory zones before sampling. The mapped centerlines anchor estimated setbacks and spacing. A fixed seed controls species selection, size, and placement. Climbing Bougainvillea is excluded from the roadside tree sample.

Modeled tree counts depend on the selected lengths and available clearance. The importer checks the campus boundary, other plants, building footprints, model envelopes, scenic plazas, pitches, water, roads, and paths. The runtime uses lower-detail instanced tree geometry and adds the generated trunks to driving collision.

## CSE corridor and Central Library approach

The private reference kit's annotated R063 image identifies the corridor between the Brew Lounge junction and the junction east of the IT block. The world uses all 325.35 m of pinned OSM `way/384463572` in the existing EPSG:32644 frame. Its local endpoints are `[-89.738, 134.073]` and `[235.608, 132.503]` in X/Z metres. The continuous route uses this centerline as its geographic anchor. Vehicle access at intersecting mapped roads is preserved by subtracting the crossings from the pedestrian-only mask.

R061 shows alternating concrete grooves, clipped hedges and branching trees. R068 shows a continuous paved approach from the corridor to the Central Library entrance, with low planting on both sides. The 4 m corridor, 0.6 m paver modules, 3.4 m library approach, landing dimensions and planting positions are reference-guided estimates. The extension runs north from its calculated junction at approximately `[10, 133.59]` to the Sculta landing. Its direction follows the modeled entrance. The photographs establish the relationships and appearance. Present-day entrance dimensions, grades, material reflectance and individual plant positions remain unverified.

The [Sculta library source](../assets/source/sculta/buildings/central-library.sculta) contains the landing and entrance assembly. The [world normalizer](../scripts/normalize-campus.mjs) generates the continuous pavement, crossing mask and planting around the fixed centerline. The original photo and map files remain in the ignored local reference kit. Browser captures use generated world geometry and materials.

## Vama Sundari Park

The user-provided aerial reference identifies the Clock Tower grounds as Vama Sundari Park and shows dense canopy, a west path fork, and two planted islands in the east promenade. The [park layout](../data/campus/park-landscape.json) uses OSM green area `way/765659608` as a candidate planting envelope. The real inventory boundary remains unverified. The mapped walk around the plaza and the two east approach features anchor the paving. The east medians and west path fork are reference-guided estimates. The normalized landscape clips paving to the mapped park, protects the Clock Tower plaza and nearby roads, and keeps trunks and median planting off the walks.

The 2023 species inventory informs the mix of palms, shade trees and underplanting. A seeded layout fills openings between the mapped paths and the existing reference-guided pilot planting. Tree positions, canopy sizes and the circulation dimensions are estimates.

## Gameplay vehicle parking

The initial bicycle and motorcycle are original gameplay props. Their estimated parking positions are selected from the existing paved surface polygons near the starting road, `way/384463571`. The placement checks the expanded vehicle footprint against paving holes, road clearance, building collision, tree trunks, and the adjacent vehicle. The road tangent sets the initial heading.

| Vehicle ID | Initial local X, Z in metres |
| --- | ---: |
| `bicycle` | −46.98, −16.23 |
| `motorcycle` | −43.49, −14.04 |

Players can move either vehicle during a session. These positions describe deterministic gameplay starts. The presence of real campus racks, parking bays, and vehicles remains unverified.

## Added in December 2026

| Source | Used for | Terms |
| --- | --- | --- |
| The college's own papers filed for environmental clearance (site plan of 2009, building tables and plans of 2023), and its NAAC self study report of 2017 | Floors, heights, names, what was being built, the official boundary: `official-papers.json`, `official-boundary.json` | Facts are used and named as such. The papers are in `references/official-papers/`. They belong to their authors, and some hold people's names, numbers and signatures. |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Roads, footprints and the neighbourhood: `osm-snapshot.json`, `mapped-around.json`, `locality.json` | ODbL, credited |
| Esri World Imagery Wayback, pictures of 2022 to 2026 | Outlines and places read by eye: `orbit-survey.json`, `amenities.json`, `utilities.json`, `boundaries.json`, `roofs.json`, parts of `locality.json` and `surroundings` | **Rights to publish shapes traced from these pictures are not confirmed.** No picture is stored in the repo. |
| Students and the project's owner, in their own words | Entrances, gates, fences, shops, corrections: marked in each file | Told directly, no names kept |

Every item says what was seen, what was told and what is a guess, in `docs/building-evidence.md` and in the `guess` and `estimated` fields of the data.
