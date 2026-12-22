# Campus world

Everything visible in the campus is generated in the browser by `apps/web/src/world/`, from data prepared at build time. No GLB is loaded for buildings, landmarks or trees.

```text
data/campus/osm-snapshot.json ─ normalize-campus.mjs ─ campus.json ─┐
data/campus/world-extras.json ──────────────────────────────────────┴ build-world.mjs ─ world.json, forest.bin,
                                                                                        ground-cover.webp, ground-light.webp
scripts/art/make-textures.py ─ apps/web/public/world-art/ (committed; needs Python only when editing the art)
```

| File | Responsibility |
| --- | --- |
| `world.tsx` | Loads the data, builds the scene, moves the shadow map, applies the time of day |
| `architecture.ts` | Raises one footprint into a building: bays, reveals, glazing, parapets, roofs, solar rows, porch and sign |
| `landmarks.ts` | Clock tower, fountain garden, main gate, library, cafe, open-air theatre, kerbs, lamps, benches, coaches |
| `tree-models.ts`, `forest.ts` | Species geometry at two detail levels, plus impostors baked once on load |
| `grass.ts` | Grass that wraps around the camera and reads the ground map |
| `materials.ts`, `sky.ts` | Ground, asphalt, paving, plaster, glass and water shaders; morning, sunset and night rigs |
| `drone.tsx` | The orbit camera and its composed views |

## Change a building

Edit its entry in `data/campus/world-extras.json`, then run `npm run data:normalize`.

- `style`: `academic`, `hostel`, `tile` (clay roof), `hall`, `auditorium`, `sports`, `admin`, `pavilion`, `cdc` or `plain`
- `floors`, `solar` and `name` (lettering on the front)

## What is measured and what is estimated

- **Mapped:** building footprints, road and path centrelines, the campus boundary, pitches, the reservoir and Old Mahabalipuram Road come from the pinned OpenStreetMap snapshot (ODbL) at one unit per metre.
- **Estimated:** nine structures listed under `buildings` in `world-extras.json` are missing from OpenStreetMap and were placed by eye: School of Management, School of Law, the second Shiv Nadar University block, two staff blocks and four villas. Their ids start with `estimate/`. Mapping them in OpenStreetMap is the best fix.
- **Estimated:** storey counts not tagged in OpenStreetMap, storey heights, window layouts, road widths, tree positions, soil clearings, the Thiruporur bypass, salt pans, and everything beyond the campus wall.
- **Flat ground:** no elevation survey is available yet.
- **From photographs:** the clock tower, gate, fountain garden, CDC front, hostels and academic facades follow the public galleries at [ssn.edu.in](https://www.ssn.edu.in/gallery/infrastructure/) for proportion, colour and character. No photograph is included in the repository or in any texture.

## Performance

Measured with `?debug` at 1280 × 720 in software Chrome. The totals describe the workload, not a frame rate; frame rates on real laptops and phones still need measuring.

| View | Tier | Draw calls | Triangles |
| --- | --- | ---: | ---: |
| Opening view | Balanced | 105 | 0.30 million |
| Fountain garden | Balanced | 74 | 0.35 million |
| Driving, start point | Balanced | 164 | 0.53 million |
| Opening view, phone size | Low | 81 | 0.18 million |
| Driving, phone size | Low | 132 | 0.27 million |

The first visit downloads 2 to 3 MB before compression savings on code. Distant districts switch to simpler facades beyond 130 m, and the shadow map is reused in the air until the view moves. Auto quality starts from the hardware it finds, lowers resolution first, then steps down a tier if frames stay slow.
