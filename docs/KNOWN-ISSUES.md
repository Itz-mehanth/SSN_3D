# Gameplay known issues

- A full-size desktop screenshot hit Playwright's 30-second timeout under SwiftShader. Lower graphics and smaller captures reduced the load. Desktop and mobile frame-rate targets need measurements on hardware.
- Early integration runs hit the 120-second cold campus rebuild limit during concurrent work. The rebuilt demo and standalone world verification passed. After increasing the per-invocation budget and running the integration suite separately, all 20 checks passed.
- The original browser suites retain selectors from an earlier campus header and minimap. Check the current guest flow and use focused assertions when validating the new controls.
- The campus baseline still exposes coarse building massing and visibly estimated planting. Improve the reference-grounded CDC route before expanding art changes.
- The two-wheeler fleet is local to each client. Shared vehicles need an identity/occupancy protocol and two-client validation.
- Parked positions live for the current page session. A full reload starts from the deterministic paved placement.
- The tested street view fell below the frame-rate targets. The next performance pass needs a matched route and a breakdown of draw calls, triangles and CPU frame time.
- Imported fleet assets remain outside the rideable runtime. Validate their licenses, orientation and geometry before enabling them.
