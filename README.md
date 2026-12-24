# Number Factory

A touch-first incremental game about numbers, for kids who love maths. Put pieces together, send numbers to the star, and work up from 1 to a googolplex.

- `npm install`, then `npm run dev` to play it locally
- `npm test` runs the tests, including simulated games that check the pacing
- `npm run build` makes the finished game in `dist`

Every push to `main` is tested and published to GitHub Pages. The game has no server: progress is saved only in the player's own browser.

## Playtesting

The game keeps a log of how long things took, on the device. **Menu → Send playtest log** opens an email with it filled in. It never holds the factory's name or anything typed, and nothing is sent unless someone presses send. Paste the emails into a text file and run `npm run logs -- emails.txt` to compare them.
