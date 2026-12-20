# Gameplay implementation status

The transformation branch starts at `c8ffdf8`, the remote main tip verified by Git fetch. Existing working files were carried into the branch. The pre-change TypeScript check and demo build passed.

| Area | Audited behavior and changes |
| --- | --- |
| Parked vehicles and normalization | The prior runtime activated only a decorative imported motorcycle. The imported bicycle and motorcycle each contain one mesh. Original articulated Sculta assets now use metre-scale geometry and explicit steering, axle, crank, saddle, hand and foot locations. |
| Movement and interaction | The existing car controller remains. Walking can mount the nearest vehicle. The bicycle coasts and pedals. The motorcycle has ignition, RPM and a higher speed range. Both stop before dismounting and keep their positions during switching. |
| Vehicle collision and camera | Parking probes the full padded ground footprint against paving, road clearance, obstacles and neighbouring vehicles. Each two-wheeler uses its own footprint and view distance. Tree queries use a spatial grid with the existing radii. |
| Input and HUD | The original Explore CTA now enters on foot. Direct drive links still start in the car. Bike controls use acceleration and braking pedals, with accessible vehicle-specific mount labels and an ignition control. |
| Audio and haptics | The existing audio engine adds a bicycle drivetrain mix and an RPM-linked motorcycle mix. Vibration preference persists locally. |
| NPCs | Existing ambient pedestrians use an independently persisted simulation ref. Pedestrian destinations, crossing and richer behaviors remain on the roadmap. |
| Multiplayer | The original car payload and solo fallback remain. A rider using a two-wheeler currently appears through the walker payload. Shared bikes, rider animation synchronization and authoritative ownership remain pending. |

See the [visual QA log](VISUAL-QA.md), [performance budget](PERFORMANCE-BUDGET.md) and [known issues](KNOWN-ISSUES.md) for verification status.

Chrome passed the car-to-bicycle-to-motorcycle walkthrough and the 390 × 844 touch interaction. The 20 integration checks and standalone campus verification passed. Review sustained street rendering before advancing the environment art gate.
