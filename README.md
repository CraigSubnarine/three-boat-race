# The Grate Race

An arcade speedboat racer in three.js: nine courses, eight boats, stage hazards, computer racers and online rooms for up to 6. Design calls are in `PLAN.md`.

**Status (2027-01-01):** live at https://craigsubnarine.github.io/three-boat-race/ and on the Arcade. Passes its headless tests, and two browsers raced over the real network, directly and through the relay. Not yet tested on a real phone by Claude.

**Next step:** Craig races all nine maps, against the computer and with a friend. Then tune rivals, medals and maps.

## Run it

- Computer: `python tools/serve.py`, then http://localhost:8791/
- Phone on the same Wi-Fi: `python tools/serve.py --phone`, then open the address it prints. The phone warns about the certificate once (it's a throwaway one; tilt only works on https pages). Windows may ask to let Python through the firewall: allow private networks.

Google sign-in can't return to these addresses (they aren't on the Supabase redirect list): test it on the live page.

## Replay hooks

Nine maps, eight boats with different stats, computer racers (easy, normal, hard), online rooms, and per map: best time, medals, a ghost of your best run (when racing alone), hidden shortcuts and a leaderboard (`three-boat-race`; modes are `<map>-2`, the 2 because the maps were made longer on 2027-01-01; times are stored as 600,000 minus milliseconds, because the boards keep the highest score).

## Files

- `js/course.js` the maps as data, `js/sim.js` boat rules, `js/bot.js` the computer driver
- `js/view.js` boats, spray and camera, `js/world.js` each map's scenery, `js/textures.js` every texture (painted in code), `js/picture.js` the PS2 picture, `js/audio.js` sound, `js/game.js` menus, controls, rivals, online races and the race loop, `js/net.js` rooms (WebRTC with the host as hub, Supabase to find each other, relay fallback)
- `maps/` a picture of each map for the map screen: rerun `node tools/stills.js` after changing how a map looks
- `js/arcade.js` shared by every game: don't edit it here

## Tests

- `node tools/check.js`: rules in Node, a few seconds
- `node tools/playtest.js` (with `tools/serve.py` running, `NODE_PATH` pointing at a folder with `playwright-core`): real page at phone, sideways and desktop size, plus three tabs racing in one room, about 30 s. `?net=local` keeps rooms inside one browser; `?relay=1` forces the relay

## Lessons for the shared playbook

- Hazards that run on the race clock need no network messages, and can be tested in Node.
- Warnings painted flat on the water can't be seen from a boat's height: stand them up as a ring of light.
- A first-person camera bolted to the boat snaps your head on every landing. Take about half the pitch and ease it in: same feel, a seventh of the jerk.
- A PS2 look comes from the picture as much as the models: draw at 480 lines and let the browser stretch it, add bloom and haze, use small painted textures, reflect the sky in anything shiny, and put soft blob shadows under things. The low resolution also pays for the effects on phones.
- Speed blur that streaks out from the centre keeps the player and the way ahead sharp. Blending in old frames alone makes ghosts.
- After raising a speed, rerun the bot: jumps get longer, and one flew straight past a shortcut's entrance.
- Define a course as corridors (a centre line with widths). Collision, terrain height, water depth and shoreline foam all come from one "distance to shore" function, so the scenery always matches where the boat can go.
- Map a shortcut's progress onto the stretch of loop it skips, and laps, splits and wrong-way checks need no special cases.
- Tilt steering: work out gravity's sideways pull from beta and gamma and correct for screen rotation. Raw gamma breaks when the phone is upright or sideways.
