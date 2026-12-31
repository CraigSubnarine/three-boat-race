# The Grate Race

An arcade speedboat time trial in three.js: two laps of a Caribbean cay with boost cans, big jumps and two hidden shortcuts. Design calls are in `PLAN.md`.

**Status (2026-12-31):** live, with four boats to pick from, at https://craigsubnarine.github.io/three-boat-race/ and on the Arcade. Passes its headless tests; the feel hasn't been checked by hand or on a real phone yet.

**Next step:** Craig tries all four boats and says how the handling, the speed and the tilt feel. Then tune.

## Run it

- Computer: `python tools/serve.py`, then http://localhost:8791/
- Phone on the same Wi-Fi: `python tools/serve.py --phone`, then open the address it prints. The phone warns about the certificate once (it's a throwaway one; tilt only works on https pages). Windows may ask to let Python through the firewall: allow private networks.

Google sign-in can't return to these addresses (they aren't on the Supabase redirect list): test it on the live page.

## Replay hooks

Four boats with different stats, best time, medals, a ghost of your best run, split times against it, shortcuts to find, and a leaderboard (`three-boat-race`; times are stored as 600,000 minus milliseconds, because the boards keep the highest score).

## Files

- `js/course.js` the course as data, `js/sim.js` boat rules, `js/bot.js` the test driver (also races behind the menu)
- `js/view.js` three.js drawing, `js/textures.js` every texture (painted in code), `js/picture.js` the PS2 picture (480 lines, bloom, glare, speed blur), `js/audio.js` sound, `js/game.js` menus, controls and the race loop
- `js/arcade.js` shared by every game: don't edit it here

## Tests

- `node tools/check.js`: rules in Node, a few seconds
- `node tools/playtest.js` (with `tools/serve.py` running, `NODE_PATH` pointing at a folder with `playwright-core`): real page at phone, sideways and desktop size, about 30 s

## Lessons for the shared playbook

- A PS2 look comes from the picture as much as the models: draw at 480 lines and let the browser stretch it, add bloom and haze, use small painted textures, reflect the sky in anything shiny, and put soft blob shadows under things. The low resolution also pays for the effects on phones.
- Speed blur that streaks out from the centre keeps the player and the way ahead sharp. Blending in old frames alone makes ghosts.
- After raising a speed, rerun the bot: jumps get longer, and one flew straight past a shortcut's entrance.
- Define a course as corridors (a centre line with widths). Collision, terrain height, water depth and shoreline foam all come from one "distance to shore" function, so the scenery always matches where the boat can go.
- Map a shortcut's progress onto the stretch of loop it skips, and laps, splits and wrong-way checks need no special cases.
- Tilt steering: work out gravity's sideways pull from beta and gamma and correct for screen rotation. Raw gamma breaks when the phone is upright or sideways.
