# SSN World game roadmap

SSN World is a locally playable campus recreation. Preserve the geographic dataset, stable world identifiers, and staged release gates in the [campus master plan](../SSN-WORLD-CODEX-MASTER-PLAN.md).

| Phase | Playable deliverable | Exit gate |
| --- | --- | --- |
| 0. Stabilization | Establish a clean local build and a repeatable guest walkthrough | Type check, demo build, route and asset checks, desktop and mobile screenshots, input smoke test |
| 1. Core gameplay | Keep the original car and add a bicycle and motorcycle with persistent parking, camera, controls and feedback | Mount, ride, brake, dismount and switch on keyboard and touch. Review wheel contact and rider alignment |
| 2. Environment | Improve the CDC pilot loop with materials, lighting presets, rain and visual landmarks | Compare approved references and capture the same route at representative settings |
| 3. Living campus | Add persistent pedestrian destinations, activity groups and road-graph traffic | Verify rerender persistence, paths, crossing and avoidance in a bounded pilot |
| 4. Activities | Add a polished checkpoint time trial and campus errand, then progression and recreation | Complete each loop, retry it, and verify saving and recovery |
| 5. Multiplayer | Synchronize vehicle identity and occupancy, parties and race events | Verify with two clients, including reconnect, stale seats and solo fallback |
| 6. Presentation | Refine startup, HUD, navigation, photo tools and mobile rendering | Review capture sets and measure performance on physical devices |

Phase 1 begins at the existing central paved approach. Ship further campus gameplay in small, repeatable slices after testing the preceding gate. Keep release commits local until release approval.
