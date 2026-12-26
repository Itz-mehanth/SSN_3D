# Third-party material

The [MIT License](LICENSE) covers the code, documentation and original artwork of SSN World. The items below come from other people. They keep their own terms, and the MIT License does not apply to them.

## Map data

Building outlines, roads, paths, the campus boundary and the reservoir come from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This covers `data/campus/osm-snapshot.json`, `data/campus/geo-evidence/osm-feature-index.csv`, `data/normalized/` and the map data derived from them, including the campus JSON files the build writes to `apps/web/public/world/`.

If you publish something made with this data, credit OpenStreetMap contributors. If you publish a changed version of the database itself, share it under the same license.

## Models

| File | Author | License | Changes |
| --- | --- | --- | --- |
| `apps/web/public/characters/kenney/` | [Kenney](https://www.kenney.nl) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Outfits in `characters/students/` redrawn for this project |
| `apps/web/public/vehicles/race-car-01.glb` | "Race Car 01" by [vinish.dev](https://vinish.dev/free-3d-models/low-poly-cars/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Wheels made to turn and steer when loaded |
| `apps/web/public/vegetation/cycad.glb` | "Cycad" by [vinish.dev](https://vinish.dev/free-3d-models/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Scaled when loaded |
| `apps/web/public/vegetation/date-palm.glb` | "Date Palm" by [vinish.dev](https://vinish.dev/free-3d-models/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Scaled when loaded |
| `apps/web/public/vegetation/washingtonia-robusta-miami-fan-palm-trio-willitblender.glb` | [WillItBlender](https://willitblender.dev/assets/01445efe-5024-4977-974b-4f04e582e1f6) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Scaled when loaded |
| `school-bus.glb`, `apps/web/public/vehicles/school-bus.glb` | [Quaternius](https://quaternius.com) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None |
| `apps/web/public/vehicles/cars/*.obj` | [Quaternius, Cars Bundle](https://poly.pizza/bundle/Cars-Bundle-FE5IWe6OMk) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None |
| `Motorcycle by Poly by Google` | [Poly by Google](https://poly.pizza/m/dse64pqMKAR) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Converted to GLB |
| `Bicycle by Poly by Google` | [Poly by Google](https://poly.pizza/m/19VoUuA2pcN) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Converted to GLB |
| `Bus by Poly by Google` | [Poly by Google](https://poly.pizza/m/4CPpvEmrMoF) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Converted to GLB |
| `Ambulance by Poly by Google` | [Poly by Google](https://poly.pizza/m/8NOFImgkI5N) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Converted to GLB |
| `CAR Model by Ignition Labs` | [Ignition Labs](https://poly.pizza/m/5zUWP5UsLg-) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Converted to GLB |
| `SCHOOL BUS by Kyle Li` | [Kyle Li](https://poly.pizza/m/2_1dZHNPJqJ) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Converted to GLB |

## Tools and type

- `.agents/skills/sculta/` is an unmodified file from [Sculta](https://www.npmjs.com/package/sculta-3d), under the GNU General Public License v3.0 in that folder. Sculta itself is a build tool and is not part of the website.
- Voices were generated with [Kokoro-82M](https://github.com/thewh1teagle/kokoro-onnx) (Apache 2.0). Every character is fictional.
- [Instrument Sans](https://github.com/Instrument/instrument-sans) is under the SIL Open Font License 1.1.
- Packages installed by npm keep the licenses listed in `package-lock.json`.

## The college's filed papers

Floors, heights and the campus edge were read from papers the college submitted to public authorities. The papers themselves are not in this repository.

## Outlines read from satellite pictures

Some outlines in `data/campus/` were traced from [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9), including older pictures in its Wayback archive. Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community. No picture is stored here. Esri's terms for shapes traced from older pictures, and for commercial use, have not been confirmed, so check them before reusing these outlines. See [docs/DATA-PROVENANCE.md](docs/DATA-PROVENANCE.md).

## Source not confirmed

Nobody has recorded where these files came from or on what terms. They are not offered under the MIT License. Do not reuse them outside this project.

- `apps/web/public/characters/Casual_Hoodie.fbx`
- `assets/supplied-campus/*.glb`

## The college

SSN's name, logo and buildings belong to their owners. The planting counts in `data/campus/geo-evidence/` are facts from SSN's published greenery inventory. SSN World is an independent student project and is not endorsed by SSN College of Engineering. The license does not give permission to use the college's name or marks.

If something here is yours and is credited wrongly, please [open an issue](https://github.com/Itz-mehanth/SSN_3D/issues/new).
