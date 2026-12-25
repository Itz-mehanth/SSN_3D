---
name: add-campus-item
description: Add or change anything people can walk up to in SSN World, such as a table, chair, bench, counter, stall, shop, post, bin, statue, machine or shopkeeper. Use whenever something new is placed on the campus, or when someone reports walking through an object, a flickering floor, or a missing "Sit down" or "Say Hi" prompt. Decides what must be solid and what visitors should be offered.
---

# Add an item to the campus

Drawing something does not make it real. Every new item needs three answers before it is done: **can people pass through it, what can they do with it, and does it stay steady on screen?**

## 1. Decide for each item

| Item | Solid? | Offer |
| --- | --- | --- |
| Chair, stool, bench, picnic table | Yes | `Sit down` / `Stand up` for each place to sit |
| Table without seats, standing table | Yes | Nothing |
| Shopkeeper, guard, any named person | Stand them behind a counter, or on clear ground | `Say Hi to <name>`, with a reply |
| Counter, fridge, shelf, basin, machine | Yes | Nothing yet. Suggest an action to the user if one is obvious |
| Wall, pillar, roof post, sign post | Yes, including thin posts | Nothing |
| Floor, slab, step, mat | No, people stand on it | Give its height, so feet do not sink in |
| Roof, hanging board, lamp above 2 m | No | Nothing |
| Grass, flowers, painted lines | No | Nothing |

If an item suggests an action that does not exist yet (buy, read, open), tell the user what could be offered and ask before building it. Never show a prompt that does nothing.

## 2. Put it in the shared list

`apps/web/src/world/shops.ts` holds what stands at each place, in metres from its centre before it is turned. Drawing, collisions, seats, floors and staff all read it.

- **Existing kind of table or a post:** add its position to `tables` or `posts`. It is drawn, solid and sittable with no other change.
- **New kind of furniture:** add the kind to `Table`, its solid shape to `outlines`, and its seats to `chairs` (position, seat height `y`, and the `yaw` a sitter faces). Then draw it in `landmarks.ts` by looping over the list. Never type positions a second time in the drawing code.
- **Other solid object:** add a rectangle to `blocks`.
- **Raised floor:** set `floor` to its top height and area.
- **Person:** add to `staff`. Write at least two short greetings under the same `voice` name in `apps/web/src/life/voice.ts`. They are subtitles until recorded. Use a friendly name the user gave, and claim nothing about a real person.
- **New place:** add its id to `shops`, and to `draw` in `tests/integration/shops.test.mjs`. The id must be one of `scenicSpots` in `scripts/normalize-campus.mjs`, whose `collisions` cover the building's walls only. If they reach over the tables, nobody can get to the seats.

Things that are not at one of these places are made solid through the `walkFits` and `fits` lists in `apps/web/src/drive-scene.tsx`. Low furniture belongs in `walkFits` but not in `wallFits`, or the camera jumps forward when it passes behind a table.

## 3. Keep it steady on screen

- Keep stacked floors at least 2 cm apart. Two surfaces at the same height flicker.
- Pass the outward direction as the normal when calling `solid.quad` for a sloping face. Otherwise it may face inwards and never be drawn, which looks like an open roof.
- Keep trees off the front: add the place to `floors` in `scripts/build-world.mjs`.

## 4. Check it

1. Run `npm run data:normalize`, then `npm test`. `shops.test.mjs` fails if anything drawn between knee and head height can be walked into, a seat or person cannot be reached, or two floors share a height.
2. Open the site and walk into the item from every side. Sit on it, stand up with `E` and by moving, and greet any person.
3. Look at it from the ground and from the air, and move the camera slowly to look for flicker.
4. Label guesses about size or position in `docs/WORLD.md`.

Report to the user, for each item: solid or not, what visitors can do with it, and what is still a guess.
