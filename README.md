# Kässeli

A calm little economy game set on a Swiss alp near Lenzerheide.

Each morning your cows give milk. Sell it raw at the honesty hut, turn it into Mutschli, or press wheels of Alpkäse and let them age in the cellar. Read the chalk board: every sale crosses off a price, and the next one sells for less. Fill orders from the village, and spend the box on a bigger kettle, a deeper cellar, more meadow and new cows, which arrive by helicopter.

One Alpsommer is 24 days. Try to beat Ätti's mark.

## Play
Open `index.html` in a browser. No build step and no dependencies. It runs from GitHub Pages as is.

## Code
- `econ.js`: the rules. Pure and deterministic from a seed.
- `js/`: the client, split into modules. Canvas drawing, input, animation.
- `assets.js`: sprites drawn in code. Each one can be swapped for a PNG.
- `audio.js`: procedural WebAudio music and sound effects.
- `profile.js`: best score and settings, kept in localStorage.

Tests: `node test/econ.test.js`.
