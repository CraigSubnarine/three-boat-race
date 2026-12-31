# The Grate Race: plan and design calls

The feeling: **sensation**. Speed, spray and big air, with a clock to beat. Craig can change any of these after playing.

| Call | Version 1 |
|---|---|
| Name | The Grate Race; the course is Cutlass Cay |
| Race | 2 laps, about 0:50 to 1:10, against the clock and your own ghost |
| Gas | Always on. You steer, boost and brake |
| Steering | Slide a thumb anywhere (default) or tilt; arrow keys on a computer. Three feels: gentle, normal, quick |
| Speed | Cruising 216 (Hummingbird), 223 (Iron Grouper), 238 (Lucky Seven), 266 km/h (Black Marlin); boosting 295 to 350 (raised again 2026-12-31: Craig wanted cruising to feel like the old boost, and the boats further apart) |
| Boost | Hold to burn fuel from cans. Small blue = a quarter tank, big red = 60%. A full tank lasts 2.5 to 4.3 s by boat. Jumps slowly refill it while you are airborne and not boosting (Craig, 2026-12-31). Cans return each lap |
| Jumps | 3 ramps on the loop, each with a red can in the air behind it, and 1 on a shortcut |
| Shortcut 1 | Waterfall Cave: drive through the falls after the first ramp. Saves about 4 s a lap |
| Shortcut 2 | Smuggler's Bar: a ramp over a sand bar. Saves about 4 s a lap, but without boost you run aground |
| Hints | None on screen. A gap in the buoys gives each one away, and the menu counts shortcuts found |
| Hitting the shore | You slide along it and lose speed. No damage, no crashes. Stuck for 2.5 s puts you back on course |
| Medals | Gold 0:54, Silver 1:01, Bronze 1:10. The test bot does about 1:00 without shortcuts and 0:51 with both |
| Boats | Four, all fully enclosed, each with its own outline and stats (Craig, 2026-12-31, inspired by Hydro Thunder; names and designs are our own). Pick one after Play; "Race again" keeps it |
| Lucky Seven | Red offshore racer. The all-rounder |
| Hummingbird | Yellow hydroplane. Best pick-up and turning, biggest jumps, lowest top speed, hurt most by the shore |
| Black Marlin | Blue dragster with a spear nose. Fastest by far, slow to pick up, loses speed in hard turns, burns boost quickest |
| Iron Grouper | Green bomber-boat with a shark grin. Boost lasts longest, barely slowed by the shore, slow to pick up |
| Balance | The test bot finishes within 4 s in all four, so they share one leaderboard. The ghost shows the boat it was set in |
| Boosters | Two jets swing up out of the deck while you boost |
| Look | PlayStation 2 (Craig, 2026-12-31): painted textures, reflections, haze, sun glare, a soft 480-line picture. Gritty (Craig, 2026-12-31): heavy late-afternoon sky, dark sea, worn paint, rust, film grain. Settings > Picture has a Sharp option |
| Menus and icons | Match the boats (Craig, 2026-12-31): gunmetal panels with cut corners, race red with an amber stripe, worn paint, slanted racing lettering, solid slanted icons. `icon.svg` is the game's badge; `icon-180.png` is rendered from it |
| Boost feel | Blur only while boosting. The edges of the picture streak, the view widens, the boat pulls away from the camera, plus a shake, a thump and a buzz |
| Sound | Engine, spray, chimes and a short steel-pan tune, all made in code |

## Later (not started)

- Online racing (rooms from `arcade.js` games), which the brief puts after v1.
- More courses, a daily challenge, boats to unlock.
