/* Works out the Detector savings for an untouched preset board that has too many layouts to do
   in the page, for DET_OPENINGS in app.js. Prints one line of that table.

     node scripts/detector-openings.js <stage> <set index> [games]

   Same rules as detectorSim() in app.js, but it solves the board again after every dig instead
   of listing all its layouts, so it copes with any number of them. It is slow: run the stages
   at the same time, in separate terminals. Run it again if a preset in PAW_STAGES changes. */
const fs = require("node:fs"), path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
  .replace(/<script src="([^"]+)"><\/script>/g, (_, s) => "<script>" + fs.readFileSync(path.join(ROOT, s), "utf8") + "</script>")
  .replace(/<link rel="stylesheet"[^>]*>/g, "");
const { window } = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true });
const [stage, set, games = 600] = process.argv.slice(2).map(Number);

const run = window.eval(`(function (stage, set, games) {
  loadStage(stage, set);
  clearTimeout(detTimer);
  const N = state.N, M = N * N;
  const types0 = state.pieces.map(p => ({ w: p.w, h: p.h, rem: p.count }));
  const K = types0.reduce((a, t) => a + t.rem, 0);
  const blocked0 = Uint8Array.from(state.cells, c => (c.status === "blocked" ? 1 : 0));
  const rank = Float64Array.from({ length: M }, () => Math.random() * 1e-6);

  // A random layout: drop every treasure anywhere, and start over if two overlap.
  const spots = types0.map(t => {
    const out = [];
    for (const [w, h] of t.w === t.h ? [[t.w, t.h]] : [[t.w, t.h], [t.h, t.w]])
      for (let r = 0; r + h <= N; r++) for (let c = 0; c + w <= N; c++) {
        const cs = [...tilesOf([[r * N + c, w, h]], N)];
        if (cs.every(x => !blocked0[x])) out.push(cs);
      }
    return out;
  });
  function deal() {
    for (;;) {
      const own = new Int8Array(M).fill(-1), list = [];
      let ok = true;
      types0.forEach((t, ti) => { for (let k = 0; k < t.rem && ok; k++) {
        const cs = spots[ti][(Math.random() * spots[ti].length) | 0];
        if (cs.some(x => own[x] >= 0)) { ok = false; break; }
        for (const x of cs) own[x] = list.length;
        list.push({ ti, cs });
      } });
      if (ok) return { own, list };
    }
  }

  // The tile to dig. Marked tiles go first; once they are all dug, they say nothing more.
  const best = s => {
    let b = -1, bv = -1;
    const marked = s.marks.filter(x => !s.blocked[x]);
    if (marked.length) { for (const x of marked) if (rank[x] > bv) { bv = rank[x]; b = x; } return b; }
    const live = s.types.filter(t => t.rem);
    const dp = dpSolve(N, s.blocked, live);
    for (let x = 0; x < M; x++) if (!s.blocked[x]) { const v = dp.cover[x] / dp.total + rank[x]; if (v > bv) { bv = v; b = x; } }
    return b;
  };
  const dig = (s, x, hit) => {
    const blocked = s.blocked.slice(), types = s.types.map(t => ({ ...t }));
    if (hit) { for (const y of hit.cs) blocked[y] = 1; types[hit.ti].rem--; } else blocked[x] = 1;
    return { blocked, types, marks: s.marks };
  };
  const root = { s: { blocked: blocked0, types: types0, marks: [] }, best: -1, kids: new Map() };

  function play({ own, list }, useAt) {
    let node = root, s = root.s, found = 0, wasted = 0, used = false;
    while (found < K) {
      if (!used && found >= useAt) {
        used = true;
        const bag = [], marks = [];
        for (let x = 0; x < M; x++) if (own[x] >= 0 && !s.blocked[x]) bag.push(x);
        while (marks.length < 3 && bag.length) marks.push(bag.splice((Math.random() * bag.length) | 0, 1)[0]);
        s = { ...s, marks };
      }
      const x = used ? best(s) : node.best < 0 ? (node.best = best(s)) : node.best;
      const hit = own[x] >= 0 ? list[own[x]] : null;
      if (hit) found++; else wasted++;
      if (found === K) break;
      if (used) { s = dig(s, x, hit); continue; }
      const key = hit ? hit.cs.join() : "";
      let kid = node.kids.get(key);
      if (!kid) node.kids.set(key, kid = { s: dig(s, x, hit), best: -1, kids: new Map() });
      node = kid; s = kid.s;
    }
    return wasted;
  }

  const sum = new Float64Array(K), sq = new Float64Array(K);
  for (let g = 0; g < games; g++) {
    const truth = deal(), never = play(truth, Infinity);
    for (let k = 0; k < K; k++) { const d = never - play(truth, k); sum[k] += d; sq[k] += d * d; }
  }
  return { save: Array.from(sum, v => +(v / games).toFixed(2)),
    err: Array.from(sum, (v, k) => +(2 * Math.sqrt((sq[k] / games - (v / games) ** 2) / games)).toFixed(2)) };
})`);
const t0 = Date.now(), r = run(stage, set, games);
console.log(`  "${stage}/${set}": [${r.save.join(", ")}],`);
console.error(`stage ${stage} set ${set}: ${games} games in ${Math.round((Date.now() - t0) / 1000)} s, each figure within about ${Math.max(...r.err)}`);
process.exit();
