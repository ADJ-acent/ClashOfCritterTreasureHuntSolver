# Clash of Critter — Treasure Hunt Solver

A single-page web app that helps you play the **Treasure Hunt** event efficiently. It treats each stage like a Battleship board: you know exactly which rectangular treasures are buried, and the app shows the **probability that each still-hidden tile covers a treasure** so you can dig the best tiles first.

It covers two events, chosen with the **Event** dropdown:

- **Operation Pawprints** (the default): boards with an irregular shape, plus the Detector. Stages 1 to 17 have presets, most of them checked against the live game by the project they come from (1 and 5 are from test server videos): compare each one with the game, and report mistakes on Discord. Stages 18 to 24 have to be entered by hand.
- **Treasure Hunt**: square boards, with presets for all 24 stages.

**▶ Live app:** https://adj-acent.github.io/ClashOfCritterTreasureHuntSolver/

## What it does

- **Probability heatmap** — every hidden tile is colored blue→red by how likely it is to contain part of a treasure, given everything you've dug so far.
- **Stage presets** — pick any of the 24 stages to auto-fill the grid size, the pickaxes-per-tile, and the treasures. The game picks each stage's treasures at random from several sets of similar difficulty, so a preset is a *list* of sets: 15 stages have only one and just load it, and the other 9 offer a picker so you can choose the set the game dealt you (they are listed by dimension, e.g. `1×2 (×2), 2×2 (×2), 2×4`).
- **Pick-cost estimator** — estimates the average number of tiles (and pickaxes) needed to finish the stage from the current board, with a typical range.
- **Manual setup** — set any grid size and add treasures by dimension for custom boards.
- **Your board is remembered.** Refresh the page or come back later and the board is exactly as you left it: the stage, every dig, and every located treasure. It is saved in your own browser and never uploaded. Press **New game** to start over.
- **Exact probabilities (DP) toggle** — on by default, computes exact heatmaps for every stage with a dynamic-programming solver (usually as fast as or faster than the sampler); turn it off on low-end devices to use the time-capped Monte-Carlo sampler, which has a more predictable worst case on the densest boards.
- **16 languages, one URL each.** The whole UI is localized (English, 简体中文, 繁體中文, Español, Português, Français, Deutsch, Русский, 日本語, 한국어, ไทย, Bahasa Indonesia, Italiano, Tiếng Việt, Polski, Nederlands). Each language has its own address (`/th/`, `/de/`, …) that opens straight in that language. The root address auto-detects your browser language, and the header picker switches between them. Treasures are shown by dimension only (`1×3`), so nothing depends on item names.

## How to use it

1. Pick a stage from the **Preset** dropdown (or set the grid size yourself). If the stage offers a **Treasure set** picker, choose the one matching what the game shows; on a custom board, add the treasures by dimension yourself.
2. Click a hidden tile and tell the app what you found:
   - **Empty**: marks the tile as dug-and-empty. Shortcut: **Shift-click** the tile on desktop, or **press and hold** it on a touchscreen, to skip the menu.
   - **A treasure**: choose its size, then pick the placement that matches the direction it ran. Each option shows a little diagram of where the treasure sits on the board. On desktop, hover to preview and click to place; on touch, tap to preview then tap **Place it**. The clicked tile is marked **dug** (✓) and the rest of the footprint is shown **located but buried** (⛏, hatched). You still have to dig those out to collect it.
3. The heatmap recalculates after every dig. The **★** marks the best unknown tile(s) to dig next. Dig unknown tiles to locate treasures (and trigger bombs); dig out the located treasures last. Click a buried tile to mark it ✓ dug as you uncover it.
4. Click **Estimate picks to finish** any time to see the expected remaining cost.

### Operation Pawprints

1. Pick your stage and compare it with the game.
2. If the board is wrong or the stage has no preset, click **Edit board shape**, click tiles to add or remove them, then click **Done**. Correct the treasures and the pickaxes per tile in the setup panel.
3. Dig as above. When the Detector marks tiles in the game, click each one and choose **Marked by the Detector**. Those tiles become certain, and every other probability updates to match.

Above the board, a coloured box says whether to use the Detector now (green), wait until you find more treasures (amber), or keep the charge for another stage (red), and how much it should save. The pick-cost estimate does not assume any future uses.

## How the math works

- **Probabilities:** the app considers every way the remaining treasures can be placed in the hidden tiles without overlapping (rotations allowed, touching allowed) and consistent with what you've dug. Each tile's probability is the fraction of those layouts that cover it. With **Exact probabilities (DP)** on (the default), a dynamic-programming solver computes these *exactly* for every real stage — even the dense ones with hundreds of millions of layouts — in well under a second. Turn the toggle off (or on very large custom boards) and it falls back to **Monte-Carlo sampling** — approximate (and slightly biased toward over-stating the top tile), but hard-capped at a fixed time budget, so it has a lower, more predictable worst case on the very densest boards. The status line tells you which engine ran.
- **Pick-cost estimate:** finding a treasure isn't collecting it — every treasure tile has to be dug out. So picks-to-finish = the empty tiles you waste while hunting for unlocated treasures (estimated by sampling many real layouts and simulating greedy play) **plus** every treasure tile still to dig (unlocated treasure areas + buried tiles of located ones). By default it ignores bombs, which only make the real cost lower. Turn on **Account for bombs** to simulate them instead: a dig on an empty tile can set off a bomb that opens extra tiles (and collects treasure) for free, which lowers the estimate by roughly 10 to 15%. It's off by default because it rests on a couple of in-game assumptions that aren't fully pinned down yet.

## Development

**No build step to run it: open [`index.html`](index.html) in a browser (double-clicking works) and it runs.** It is a static page plus three siblings it loads directly, with no server and no toolchain: [`app.js`](app.js) (the whole app), [`i18n.js`](i18n.js) (every string, all 16 locales), and [`styles.css`](styles.css). They are plain `<script src>`/`<link>` tags, deliberately not ES modules, which is what keeps `file://` working.

The one generated thing is the **per-locale pages**. `/th/index.html`, `/de/index.html` and the other 13 are prerendered from `index.html` and `i18n.js` so that each language is real, indexable HTML at its own URL rather than a runtime behaviour of the English page. They are committed, so nothing needs building to run or deploy. If you touch any UI copy or the page chrome, regenerate them:

```bash
npm run build:locales   # rewrites the 15 locale pages + sitemap.xml
```

CI re-runs the generator and fails if the committed output moved, so a stale locale page cannot merge. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for how the solver, estimator, rendering, and the per-locale pages are put together.

### Tests

The test suite loads `index.html` in [jsdom](https://github.com/jsdom/jsdom) and drives the real DOM:

```bash
npm install
npm test
```

### Contributing

`main` is protected — changes go through pull requests and CI must pass:

```bash
git checkout -b my-change
# edit, commit
git push -u origin my-change
gh pr create --base main --fill
# merge once the CI "test" check is green
gh pr merge --squash --delete-branch
```

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs `npm test` on every PR and on pushes to `main`.

## Credits

The Operation Pawprints stage data comes from [easterngd/pawprints-solver](https://github.com/easterngd/pawprints-solver), a fork of this project under the same license.

## License

© 2026 Andy Jiang. Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE) — non-commercial use, modification, and sharing are permitted (keep the copyright/`Required Notice`); **commercial use is not.**

This is a fan-made tool, not affiliated with or endorsed by the game it references or its publisher; game names and trademarks belong to their respective owners.
