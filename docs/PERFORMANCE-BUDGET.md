# Browser performance budget

| Metric | Target | Measurement |
| --- | --- | --- |
| Desktop free roam | 60 FPS, roughly 16.7 ms per frame | Record 30 s of movement and camera orbit on suitable hardware at 1440 × 900 |
| Mid-range mobile | Sustained 30 FPS, roughly 33.3 ms per frame | Repeat the same loop on a physical phone with touch input, balanced and Low |
| Two-wheeler payload | At most 250 KB of additional model data for both vehicles | Sum generated GLB bytes and confirm the browser skips parked fleet files |
| High-frequency state | No React state changes for each frame of vehicle motion | Track React commits and simulation movement separately |

The generated bicycle and motorcycle total 213,596 bytes before transport compression. Positions and animation remain in the render loop, with the existing 120 ms HUD report cadence. Trunk clearance uses 8 m cells to limit repeated collision queries.

The full street scene measured 4.6–9 FPS across six-frame samples in Chrome at 640 × 440 with Low graphics on Intel Iris Xe through ANGLE/D3D11. A forced SwiftShader run measured 0.1 FPS under load. These short samples describe this environment. A sustained hardware benchmark and a physical phone run remain open.

| Low street view from the initial car position | Frame rate | Draw calls | Triangles per frame |
| --- | ---: | ---: | ---: |
| 640 × 440 before simplified shrubs and palms | 5–6 FPS | 442 | 7.37 million |
| 1440 × 900 before simplified shrubs and palms | 4–6 FPS | 474–475 | 7.61 million |
| 640 × 440 after simplified shrubs and palms | 22–26 FPS | 441–442 | 0.97 million |
| 1440 × 900 after simplified shrubs and palms | 18–21 FPS | 476 | 1.21 million |

Low reduces the grass cap from 16,000 to 4,000 clumps, uses simpler grass shading and broadleaf meshes, and swaps in simpler shrub and palm meshes. The matched stationary street samples used the same camera and device. At 1440 × 900, the shrub and palm pass reduced the triangle count by approximately 84%. Draw-call counts were similar. A moving route benchmark and physical phone test remain pending.

The current Fountain and Clock Tower GLBs contain 275,828 and 104,448 triangles respectively. Profile their contribution from the starting street camera and from the landmark approaches before setting a distance-based budget for exterior detail.
