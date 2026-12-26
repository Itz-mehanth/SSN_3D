# Safety

How the multiplayer side is protected, and what to do when someone misbehaves.

## What a visitor can and cannot do

The Supabase address and publishable key are in the site's code, as they have to be, so assume everyone has them. What protects people is on the server, in `supabase/migrations/20261223_people_chat_and_safety.sql`.

| Risk | What stops it |
| --- | --- |
| Speaking as someone else | Chat goes through `say()`, which takes the name from the caller's own card. Browsers cannot write to a chat channel |
| Moving someone else's character | Movement is signed by each browser (`identity.ts`) and checked against the key on the sender's card |
| Invented crowds | A character needs a signed-in account with a card, and must be in the room's member list. A room draws a limited number of people |
| Downloading the player list | No table of people can be read. `who_is()` answers only for ids the caller already has, 50 at a time |
| Adding yourself as a friend | Only the person who was asked can accept. Nobody can write a friendship |
| Abuse, links and phone numbers in chat | Checked on the server, with limits of one message a second, five in ten seconds and fifteen a minute |
| Scripts slipped into the page, or the site framed by another | The page policy in `vercel.json` |

Not covered: someone with many accounts can still fill rooms or use up the project's message allowance, which puts everyone into Solo mode. The campus itself keeps working. The switches below are the quick answer.

## Switches

In Supabase, open Table Editor, `site_switches`, and untick `chat` or `multiplayer`. Chat stops at once. With `multiplayer` off nobody new can join, and people already in a room drop out within the hour.

## Reports

Reports land in the `private` schema, table `player_reports`, with the last ten things the person said. In the SQL editor:

```sql
select created_at, reported_name, category, details, last_messages, reported_id from private.player_reports where not handled order by created_at desc;
select private.ban('reported_id here', 'why', 7);              -- out for 7 days; leave the number out for good
delete from private.player_bans where player_id = 'id here';   -- let them back in
select private.block_word('word');                             -- add a word to the chat and name filter
```

Chat lines are kept for three days so that reports can be checked, and then deleted.

## Invite links

An invite looks like `/?meet=4-9c1f03ab52`: a room, and a mark made from the sender's id and the date. The mark can't be turned back into the id, is recognised only by someone already in that room, and stops working after the next day. Analytics removes it from every address. Six places in a full room are kept for invited friends. Someone who has blocked the sender is not taken to them. The code is in `multiplayer/invite.ts`.

## News and notifications

Visitors turn notifications on under Menu > News. Someone who does gets a row in `private.push_devices`, which no browser can read. Messages are encrypted for that one browser, so Google, Apple and Mozilla carry them without being able to read them.

**Setting it up, once**

1. Supabase > SQL Editor: paste all of `supabase/migrations/20261224_notifications.sql` and press Run. Six lines should say true.
2. Supabase > Edge Functions > Deploy a new function > Via Editor. Name it `push`, replace the example with all of `supabase/functions/push/index.ts`, and deploy. Leave "Verify JWT" on. There are no secrets to add: the function makes its own sending key and keeps it in the database.
3. SQL Editor: `select private.sender_code('Your name');`. On the site, open Menu > News > I run this site, and type the code. It works once, for 30 minutes. That browser can now send to everyone.

**Who can send** is decided by `private.news_senders` and checked by the database each time, whatever the page shows. See them with `select * from private.news_senders;` and remove one with `delete from private.news_senders where name = 'Name';`. Clearing a browser's data also ends its access, and a new code brings it back. The limits are one message a minute and eight a day. A message can only open a page of this site.

**Friend alerts** go only to accepted friends who asked for them, at most once in three hours for each friend. "Let my friends know when I arrive" turns them off for the person arriving.

## Riding together

Anyone can get into a vehicle someone is driving, by walking up to it or from their card. Nothing is stored about it. A passenger's own browser says whose vehicle they are in, in the same signed messages as movement, and every browser works out the seats from them in the same way (`multiplayer/riding.ts`). The driver has the last word: *Ask to get out* on a passenger's card, blocking someone, or *Let other people ride with you* in the menu. A passenger can always get out.

## Fights and crashes

People can punch each other and crash into each other's vehicles. No browser can do anything to another player: it only says "I hit you, like this", and the other browser decides (`multiplayer/clash.ts`). It checks that the attacker is close enough, on foot or in a moving vehicle that is really there, and has not just jumped across the map. It limits how hard and how often a blow can land. Players are safe for a few seconds after arriving and after getting up. Anyone can switch it off in the menu with *Fights and crashes with other players*, and then others also pass through them instead of blocking the way. Blocking someone does the same for that person.

## Settings to keep in Supabase

- Realtime, Settings: "Allow public access" off, so only the checked rooms exist.
- Authentication, Sign In / Providers: anonymous sign-ins on, email and everything else off.
- Authentication, Rate Limits: anonymous sign-ins are counted per internet address, and a whole campus can share one. The default of 30 an hour is too low for a launch on campus Wi-Fi.

## Capacity

A room of n people moving at once costs about n x n messages for every update. `network.ts` slows updates down as a room fills so that one room stays near 80 messages a second, and opens another room at 12 people. Supabase's free plan allows 200 connections and 100 messages a second for the whole project. On a paid plan, set `VITE_REALTIME_BUDGET` in Vercel to 300 or more.

## After editing the opening script

The page policy names the inline script in `index.html` by its fingerprint. `npm test` fails with the new value if the script changes; copy it into `vercel.json`.

## What the campus model leaves out

This repository and the site are public. Do not add: walls, fences, gates or entry checks of the hostels; the treatment works, electric yards, generators or power plant; the college's filed papers, which hold names, phone numbers and signatures; or the name of any private person. `tests/integration/left-out.test.mjs` guards this.
