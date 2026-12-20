# SSN World — Open World v0.3 tracker

Working branch: feat/open-world-camera-v03. Draft PR #2.
Update this tracker after every implementation or validation session. Distinguish committed code from verified behavior. Preserve existing campus coordinates, mobile controls, social features and production deployment.

The [game roadmap](MASTER-GAME-ROADMAP.md) and [implementation status](IMPLEMENTATION-STATUS.md) track the subsequent transformation branch.

## Sprint 1 — camera and movement
- [x] Audit existing drive scene and social implementation.
- [x] Commit delta-time chase camera and target smoothing, reset handling, speed FOV (53e4582).
- [x] Commit conservative footprint-aware camera obstruction handling (b87cd74).
- [ ] Validate obstruction handling near buildings, trees, boundary and elevated camera angles; 2D footprints may over-restrict elevated views, and blocked origins skip sampling.
- [x] Commit directional sprint input fix (0b446e1).
- [ ] Validate keyboard/touch sprint behavior, including any dedicated mobile sprint control.
- [x] Commit character acceleration, deceleration, analog speed and bounded turning (d5955e1).
- [ ] Validate movement tuning, collision sliding, reversal, stopping and animation speed on desktop/mobile.
- [x] Commit constant-gravity jump integration (97d58cb) and one-shot airborne clip blending (838d344).
- [ ] Verify takeoff, landing, jump clip duration, emotes and remote avatar transitions.
- [x] Commit walk/run hysteresis and smoothed speed-dependent animation cadence (4c90c59).
- [ ] Validate foot sliding, clip naming, actual stride lengths and remote avatar transitions; tune nominal clip speeds from assets.
- [ ] Review airborne steering.
- [x] Commit eased vehicle door and character travel, ground-to-seat height interpolation (1f7e044).
- [ ] Validate vehicle entry/exit, door alignment, camera transitions, seat position and remote representation.
- [ ] Run typecheck, build:demo, unit and browser tests; capture desktop/mobile evidence.
- [ ] Resolve PR mergeability and review before merging.

## Sprint 2 — vehicles and HUD
- [ ] Audit existing vehicle physics and minimap.
- [x] Audit stepDrive and commit analog throttle, tapered acceleration and speed-sensitive steering (d1245fd).
- [ ] Validate steering radius, analog input, braking, reversing and collision regression.
- [x] Commit bounded tire slip and exponential grip recovery, with reduced grip during braking (1138f94).
- [ ] Verify slip reset on vehicle transitions, reverse steering, collisions and braking; tune grip in gameplay.
- [x] Commit separate handbrake physics, KeyX binding and mobile DRIFT pedal (6b5cf30, b20f4cb, 581132c).
- [ ] Validate handbrake release, simultaneous brake/throttle, drift handling and mobile pedal layout.
- [x] Commit damped suspension, acceleration pitch and cornering roll (2a779ed).
- [ ] Verify wheel contact, tilt direction, ground clearance, seat alignment and camera response.
- [x] Commit separate wheel steering/spin pivots, speed-sensitive front steering and reset (12974c2).
- [ ] Verify GLB wheel axes, pivot centers, rolling radius, reverse spin and steering direction in browser.
- [x] Commit load-responsive engine synthesis and slip/brake tire audio (d1b636b, b10cde8).
- [ ] Verify audio mix, mute lifecycle, mobile playback and drift response; remote spatial vehicle audio pending.
- [x] Audit existing seat RPC wrappers and movement payloads; reject offline manager claims and release on disposal (f749cf0).
- [x] Read-only live backend audit: public schema contains player_profiles only; claim_vehicle_seat and release_vehicle_seat absent.
- [ ] Locate and review existing social/seat migrations before deploying any schema changes; verify authorization, atomic claims and stale-seat expiry.
- [ ] Complete passenger entry/exit, remote vehicle attachment, occupancy synchronization and disconnect recovery; test with two clients.
- [ ] Improve HUD, GPS routing, interaction prompts and mobile controls.

## Sprint 3 — living campus
- [ ] Audit existing night mode, audio and lighting.
- [ ] Add bounded pedestrian simulation with collision-aware paths and LOD.
- [ ] Add traffic simulation with spawn/despawn budgets.
- [ ] Improve ambient audio, time-of-day and weather within device budgets.

## Sprint 4 — gameplay and expansion
- [ ] Mission framework, checkpoint racing and validated leaderboard.
- [ ] Progression and rewards; avoid trusting client scores.
- [ ] Enterable interiors with licensed/reference-grounded assets.
- [ ] Multi-campus data schema and contributor toolkit.

## Release gates
- [ ] Verify live Supabase auth, RLS, two-player sync, chat and reconnect.
- [ ] Profile actual desktop and mobile FPS, memory and network traffic.
- [ ] Check accessibility, input conflicts and offline fallback.
- [ ] Audit asset licenses and update README.
- [ ] Verify preview deployment before production promotion.

## Current blockers
Live browser/build QA not yet performed for this branch. PR #2 previously reported not mergeable; investigate before merge. No production changes authorized by this tracker alone.
