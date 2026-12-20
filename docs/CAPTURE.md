# SSN Capture

Open /capture/ on the deployed HTTPS site, or serve apps/web/public with a local HTTP server for localhost testing. The app is independent of the 3D runtime and needs no backend. On Android use browser install/add to home; on iOS use Safari Add to Home Screen. GPS and orientation permission are optional; verify the actual devices before field collection.

## Workflow
1. Select the building and view category. Enable GPS/orientation and rear camera, then take photographs. GPS and attitude are estimates; stale samples older than 15 s become null. Raw alpha/beta/gamma and available iOS compass readings stay separate from absolute optical-axis heading. Camera roll and field of view are unknown.
2. Walk around permitted exterior areas, capture overlapping views, and record tape/laser measurements with endpoints and uncertainty. Imported original files preserve bytes and do not receive current GPS/attitude or inferred EXIF data.
3. Review coverage, map and library. Satellite is optional: enter a least-privilege URL-restricted public Mapbox pk token; never enter a secret token. Tile requests transmit map area and token to Mapbox, not private metadata. No tile caching or imagery export. OSM outlines come from the pinned repository snapshot, with stable feature IDs and approximate representative points; unlabeled capture categories have no invented location.
4. Export ZIP to a private folder OUTSIDE the public repository. Keep backups: IndexedDB may be evicted or cleared. Local storage is not encryption or an authentication boundary; other code served on the same origin can access it. For stronger isolation deploy Capture on a separate trusted origin. Do not expose device data to shared devices or untrusted scripts.

## Export
manifest.json lists WGS84 pose samples, photo paths, subject IDs, capture sessions, visual tags and related capture-time neighbors; captures.geojson uses longitude/latitude and null geometry when GPS is absent. measurements.json includes methods and optional uncertainty. Images remain original on import or JPEG snapshots of live video. No measured heading/height is fabricated. UTM 44N is the intended metric CRS; use the existing campus geo conversion when fitting assets. Do not treat phone GPS as survey control.

## QA
Run node --test tests/integration/capture.test.mjs and npm run qa:capture. Actual hardware camera, compass, iOS and live satellite still require device acceptance. The local implementation has no upload endpoints, analytics, external JavaScript or database integration.


## Guided survey interface

Use the Survey tab for the camera and live sensors. The next-view card recommends the first missing category for the selected subject; Road and Landscape use different checklists. Selecting "Set next view" changes the label for subsequent captures. The camera's Guide button toggles contextual advice without stopping the stream. View-category completion is not actual image-overlap or reconstruction-quality validation.

The Guide tab contains a capture walkthrough, example viewpoint diagram, scale-measurement instructions, privacy reminders, and a copyable prompt for a separate Gemini Live (or other live assistant) session. SSN Capture does not integrate with Gemini, send screen contents itself, or automatically evaluate images. Screen sharing is an explicit choice in the assistant and may expose any visible content to that provider. Do not share unapproved imagery, private notes or notifications.
