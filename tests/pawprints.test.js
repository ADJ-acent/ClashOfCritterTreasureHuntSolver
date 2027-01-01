// Operation Pawprints: the default event. Board shape, Detector marks, the notice, and
// keeping the two events' boards apart. Treasure Hunt is covered by app.test.js.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
  .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => "<script>" + fs.readFileSync(path.join(ROOT, src), "utf8") + "</script>")
  .replace(/<link rel="stylesheet"[^>]*>/g, "");

function boot(storage) {
  const errors = [];
  const { window } = new JSDOM(HTML, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    beforeParse(win) {
      if (storage) Object.defineProperty(win, "localStorage", { value: storage, configurable: true });
      win.addEventListener("error", e => errors.push(e.error ? e.error.stack : e.message));
    },
  });
  return { window, doc: window.document, errors };
}
function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}
const cells = doc => [...doc.querySelector("#grid").children];
const click = (win, el, opts = {}) =>
  el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true, clientX: 50, clientY: 50, ...opts }));
const menu = (win, doc, label) => click(win, [...doc.querySelectorAll("#pop button")].find(b => label.test(b.textContent)));
const pct = el => parseFloat(el.textContent);
const setMode = (win, doc, m) => {
  const sel = doc.querySelector("#modeSelect");
  sel.value = m;
  sel.dispatchEvent(new win.Event("change", { bubbles: true }));
};
// A full 7x7 with no treasures, for tests that build their own board.
const bootBlank = storage => { const b = boot(storage); b.window.loadStageCustom({ grid: 7, pick: 15, mask: "#".repeat(49) }); return b; };
// Cut the board down to the given tiles through the editor.
function shape(win, doc, keep) {
  click(win, doc.querySelector("#editShape"));
  cells(doc).forEach((_, i) => { if (!keep.includes(i)) click(win, cells(doc)[i]); });
  click(win, doc.querySelector("#editShape"));
}
const add = (win, doc, label) => click(win, [...doc.querySelectorAll("#quickAdd button")].find(b => b.textContent === label));
const mark = (win, doc, i) => { click(win, cells(doc)[i]); menu(win, doc, /Marked by the Detector/); };
const estimate = async (win, doc) => {
  click(win, doc.querySelector("#estimate"));
  for (let k = 0; k < 100; k++) {
    await new Promise(r => setTimeout(r, 25));
    if (!/Simulating/.test(doc.querySelector("#estimateOut").textContent)) break;
  }
  return doc.querySelector("#estimateOut").textContent;
};

test("the page opens in Operation Pawprints on its own Stage 1", () => {
  const { doc, errors } = boot();
  assert.deepStrictEqual(errors, []);
  assert.strictEqual(doc.querySelector("#modeSelect").value, "paw");
  assert.strictEqual(cells(doc).length, 49);
  assert.strictEqual(doc.querySelector("#stageSelect").value, "1");
  assert.strictEqual(doc.querySelector("#stageSelect").options.length, 18, "custom + 17 stages");
  assert.ok(doc.querySelector("#presetsLink").hidden);
  assert.ok(!doc.querySelector("#pawShareLink").hidden);
  assert.strictEqual(doc.querySelectorAll("#grid .blocked").length, 36);
  assert.match(doc.querySelector("#status").textContent, /Remaining to find: 1×2 \(3 left\)/);
  assert.ok(!/<b>/.test(doc.body.textContent.replace(/"use strict"[\s\S]*/, "")), "markup shown as text");
});

test("blocked tiles are left out of the solution and can't be dug", () => {
  const { window, doc, errors } = bootBlank();
  shape(window, doc, [0, 1, 2, 7]);               // a row of three plus one below the corner
  add(window, doc, "1×2");
  // 1x2 fits at 0-1, 1-2 and 0-7.
  assert.deepStrictEqual([0, 1, 2, 7].map(i => pct(cells(doc)[i])), [67, 67, 33, 33]);
  const off = cells(doc)[10];
  assert.ok(off.classList.contains("blocked"));
  assert.strictEqual(off.textContent, "");
  click(window, off);
  assert.notStrictEqual(doc.querySelector("#pop").style.display, "block");
  click(window, off, { shiftKey: true });
  assert.ok(cells(doc)[10].classList.contains("blocked"));
  assert.deepStrictEqual(errors, []);
});

test("resetting the digs keeps the board's shape, and one button opens every tile", () => {
  const { window, doc } = bootBlank();
  shape(window, doc, [0, 1, 2, 7]);
  add(window, doc, "1×2");
  click(window, cells(doc)[2], { shiftKey: true });
  for (const id of ["#clearDigs", "#newGame"]) {
    click(window, doc.querySelector(id));
    assert.strictEqual(doc.querySelectorAll("#grid .blocked").length, 45, id);
    assert.strictEqual(doc.querySelectorAll("#grid .empty").length, 0, id);
  }
  click(window, doc.querySelector("#editShape"));
  click(window, doc.querySelector("#openAll"));
  assert.strictEqual(doc.querySelectorAll("#grid .blocked").length, 0);
});

test("a Detector mark makes its tile certain and updates the rest", () => {
  const { window, doc } = bootBlank();
  shape(window, doc, [0, 1, 2, 7]);
  add(window, doc, "1×2");
  mark(window, doc, 7);                           // only 0-7 covers it
  assert.deepStrictEqual([0, 1, 2, 7].map(i => pct(cells(doc)[i])), [100, 0, 0, 100]);
  assert.match(cells(doc)[7].textContent, /◎/);
  // Certain treasure, so it can't be marked empty by either route.
  click(window, cells(doc)[7], { shiftKey: true });
  assert.ok(!cells(doc)[7].classList.contains("empty"));
  assert.ok(![...doc.querySelectorAll("#pop button")].some(b => /Empty/.test(b.textContent)));
  menu(window, doc, /Remove the Detector mark/);
  assert.strictEqual(pct(cells(doc)[7]), 33);
});

test("marks no layout can cover are reported, not solved around", () => {
  const { window, doc } = bootBlank();
  shape(window, doc, [0, 1, 2, 7]);
  add(window, doc, "1×2");
  mark(window, doc, 7);
  mark(window, doc, 2);
  assert.match(doc.querySelector("#status").textContent, /No valid layout/);
});

test("clearing a misplaced treasure brings the Detector mark back", () => {
  const { window, doc } = bootBlank();
  add(window, doc, "1×2");
  mark(window, doc, 0);
  click(window, cells(doc)[0]);
  menu(window, doc, /1×2/);
  menu(window, doc, /r1c1/);
  assert.ok(cells(doc)[0].classList.contains("item"));
  click(window, cells(doc)[0]);
  menu(window, doc, /Clear this treasure/);
  assert.match(cells(doc)[0].textContent, /◎/);
});

// The DP and the plain enumeration share no code, so each checks the other.
test("the DP agrees with brute-force enumeration on random shapes and marks", () => {
  const { window } = boot();
  const out = window.eval(`(() => {
    let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    let checked = 0, worst = 0, totals = true;
    for (let k = 0; k < 60; k++) {
      const N = 5, M = 25, blocked = Uint8Array.from({ length: M }, () => (rnd(5) === 0 ? 1 : 0));
      const groups = [{ w: 1, h: 2, rem: 2 }, { w: 1, h: 3, rem: 1 }, { w: 2, h: 2, rem: 1 }];
      const marks = []; while (marks.length < 1 + k % 3) { const m = rnd(M); if (!blocked[m] && !marks.includes(m)) marks.push(m); }
      const placements = groups.map(g => buildPlacements(N, blocked, g.w, g.h));
      if (placements.some(p => !p.length)) continue;
      const expanded = groups.flatMap((g, gi) => Array.from({ length: g.rem }, () => ({ gi })));
      const cover = new Float64Array(M), a = tryExact(expanded, placements, M, cover, marks), b = dpSolve(N, blocked, groups, marks);
      if (!a.ok) continue;
      if (a.total !== b.total) totals = false;
      if (a.total) checked++;
      for (let i = 0; i < M; i++) worst = Math.max(worst, Math.abs(cover[i] - b.cover[i]));
    }
    return { checked, worst, totals };
  })()`);
  assert.ok(out.checked > 30, "only " + out.checked + " solvable boards");
  assert.ok(out.totals);
  assert.ok(out.worst < 1e-6, "off by " + out.worst);
});

test("the estimate respects the shape and the marks", async () => {
  const { window, doc } = bootBlank();
  shape(window, doc, [0, 1, 2, 7]);
  add(window, doc, "1×2");
  mark(window, doc, 7);
  // Dig the marked tile, then its partner: 2 digs at 15, never a wasted one.
  assert.match(await estimate(window, doc), /≈ 30 pickaxes/);
  mark(window, doc, 2);
  assert.match(await estimate(window, doc), /Can't place/);
});

test("the shape, the marks and the mode survive a refresh, and each event keeps its own board", () => {
  const storage = makeStorage();
  const a = bootBlank(storage);
  shape(a.window, a.doc, [0, 1, 2, 7]);
  add(a.window, a.doc, "1×2");
  mark(a.window, a.doc, 7);
  setMode(a.window, a.doc, "hunt");
  assert.strictEqual(cells(a.doc).length, 25);
  click(a.window, cells(a.doc)[3], { shiftKey: true });

  const b = boot(storage);
  assert.strictEqual(b.doc.querySelector("#modeSelect").value, "hunt", "the chosen event is remembered");
  assert.ok(cells(b.doc)[3].classList.contains("empty"));
  assert.strictEqual(b.doc.querySelector("#stageSelect").options.length, 25, "custom + 24 stages");
  setMode(b.window, b.doc, "paw");
  assert.strictEqual(b.doc.querySelectorAll("#grid .blocked").length, 45);
  assert.deepStrictEqual([0, 1, 2, 7].map(i => pct(cells(b.doc)[i])), [100, 0, 0, 100]);
  assert.deepStrictEqual([...a.errors, ...b.errors], []);
});

test("a returning player's Treasure Hunt board is still there under the event menu", () => {
  const storage = makeStorage();
  const a = boot(storage);
  setMode(a.window, a.doc, "hunt");
  click(a.window, cells(a.doc)[3], { shiftKey: true });
  const old = makeStorage({ "th.board": storage.getItem("th.board") });   // what an old visitor has
  const b = boot(old);
  assert.strictEqual(b.doc.querySelector("#modeSelect").value, "paw");
  setMode(b.window, b.doc, "hunt");
  assert.ok(cells(b.doc)[3].classList.contains("empty"));
});

test("the notice asks for stages once per browser, and the link reopens it", () => {
  const storage = makeStorage();
  const open = doc => doc.querySelector("#pawDialog").hasAttribute("open");
  const a = boot(storage);
  assert.ok(open(a.doc));
  assert.match(a.doc.querySelector("#pawDialog").textContent, /Stages 1 and 5 come from test server videos[\s\S]*Post a screenshot on Discord/);
  assert.match(a.doc.querySelector("#pawDialog a").href, /^https:\/\/discord\.com\//);
  click(a.window, a.doc.querySelector("#pawClose"));
  assert.ok(!open(a.doc));
  const b = boot(storage);
  assert.ok(!open(b.doc));
  click(b.window, b.doc.querySelector("#pawShareLink"));
  assert.ok(open(b.doc));
  assert.ok(!open(boot().doc), "no storage to remember it, so it stays shut");
});

test("instructions name the buttons by their real labels, in every locale", () => {
  const { window } = boot();
  const I18N = window.eval("I18N");
  for (const [code, s] of Object.entries(I18N)) {
    for (const [key, label] of [["paw.start", "paw.editShape"], ["paw.setup", "paw.editShape"],
      ["paw.editStatus", "paw.doneShape"], ["paw.intro", "event.label"], ["paw.intro", "notice.patchHeading"]])
      assert.ok(s[key].toLowerCase().includes(s[label].toLowerCase()), `${code} ${key} should name "${s[label]}"`);
    assert.ok(s["paw.hint"].includes("<b>" + s["paw.mark"].replace("◎ ", "") + "</b>"), `${code} paw.hint`);
  }
});

test("every preset fits its board, and every set solves", () => {
  const { window, doc } = boot();
  const stages = window.eval("PAW_STAGES");
  assert.deepStrictEqual([...stages].map(s => s.n), Array.from({ length: 17 }, (_, i) => i + 1));
  for (const s of stages) {
    assert.match(s.mask, /^[#.]{49}$/, "stage " + s.n);
    s.sets.forEach((_, i) => {
      window.loadStage(s.n, i);
      assert.match(doc.querySelector("#status").textContent, /Exact over/, `stage ${s.n} set ${i}`);
      assert.strictEqual(doc.querySelectorAll("#grid .blocked").length, s.mask.split(".").length - 1);
    });
  }
});

test("a stage with several sets asks, and 'none of these' keeps its board", () => {
  const { window, doc } = boot();
  const sel = doc.querySelector("#stageSelect");
  sel.value = "4";
  sel.dispatchEvent(new window.Event("change", { bubbles: true }));
  const opts = [...doc.querySelectorAll("#setOptions .set-opt")];
  assert.strictEqual(opts.length, 4);
  click(window, opts[3]);
  assert.strictEqual(cells(doc).map(c => (c.classList.contains("blocked") ? "." : "#")).join(""), window.eval("PAW_STAGES")[3].mask);
  assert.match(doc.querySelector("#status").textContent, /Edit board shape/);
});

test("a preset survives a refresh, and correcting its board makes it custom", () => {
  const storage = makeStorage();
  boot(storage).window.loadStage(6, 1);
  const b = boot(storage);
  assert.strictEqual(b.doc.querySelector("#stageSelect").value, "6");
  assert.strictEqual(b.doc.querySelector("#setSelect").value, "1");
  click(b.window, b.doc.querySelector("#editShape"));
  click(b.window, cells(b.doc)[0]);
  click(b.window, b.doc.querySelector("#editShape"));
  assert.strictEqual(b.doc.querySelector("#stageSelect").value, "");
  const c = boot(storage);
  assert.strictEqual(c.doc.querySelector("#stageSelect").value, "");
  assert.ok(!cells(c.doc)[0].classList.contains("blocked"));
});

test("Treasure Hunt's bomb exceptions don't leak into stages with the same number", () => {
  const { window } = boot();
  window.loadStage(6, 1);
  window.useBombTable();
  assert.strictEqual(window.eval("bombTotal"), 10000);
});

test("bombs are Treasure Hunt only: hidden and ignored here, and the choice is kept", async () => {
  const { window, doc } = boot(makeStorage({ "th.bomb": "1", "th.pawNotice": "1" }));
  const row = doc.querySelector("#bombToggle").closest("[data-mode]");
  assert.ok(row.hidden);
  assert.match(await estimate(window, doc), /excludes bombs/);
  setMode(window, doc, "hunt");
  assert.ok(!row.hidden);
  assert.ok(doc.querySelector("#bombToggle").checked);
  assert.match(await estimate(window, doc), /includes bombs/);
});

const advice = async doc => {
  for (let k = 0; k < 200; k++) {
    await new Promise(r => setTimeout(r, 25));
    const s = doc.querySelector("#detectorOut").textContent;
    if (s && !/Checking/.test(s)) return s;
  }
  return doc.querySelector("#detectorOut").textContent;
};

test("the DP lists every layout exactly once, matching its own counts", () => {
  const { window } = boot();
  const out = window.eval(`(() => {
    loadStage(3, 0); setMark(23); const dp = lastResult, cover = new Float64Array(49), seen = new Set();
    for (const lay of dp.layouts()) {
      seen.add(lay.map(String).sort().join("|"));
      for (const [at, w, h] of lay) for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) cover[at + r * 7 + c]++;
    }
    return { total: dp.total, seen: seen.size, same: cover.every((v, i) => v === dp.cover[i]) };
    function setMark(i) { state.cells[i].mark = true; recompute(); }
  })()`);
  assert.ok(out.total > 100);
  assert.strictEqual(out.seen, out.total);
  assert.ok(out.same);
});

test("Detector advice matches an independent simulation of stage 4", () => {
  // Saved digs by treasures found first, from a separate exact-enumeration run: 1.12 1.65 2.31 1.71
  const { window } = boot();
  const r = window.eval(`(() => { loadStage(4, 0); const s = detectorSim(7, lastResult.layouts(), []); while (!s.step(1000)); return s.result(); })()`);
  assert.strictEqual(r.kind, "wait");
  assert.strictEqual(r.k, 2);
  [1.12, 1.65, 2.31, 1.71].forEach((v, k) => assert.ok(Math.abs(r.save[k] - v) < 0.4, `k=${k}: ${r.save[k]} vs ${v}`));
});

test("the board says whether the Detector is worth using", async () => {
  const { window, doc } = bootBlank();
  shape(window, doc, [0, 1, 2, 7]);
  add(window, doc, "1×2");                         // a third of a dig at stake, give or take simulation noise
  assert.match(await advice(doc), /Don't use the Detector here.*0\.[34] digs \([4-6] pickaxes\)/);
  const kind = () => doc.querySelector("#detectorOut").dataset.kind;      // drives the colour
  assert.strictEqual(kind(), "keep");
  click(window, doc.querySelector("#editShape"));
  assert.strictEqual(doc.querySelector("#detectorOut").textContent, "", "no advice while the shape is edited");
  click(window, doc.querySelector("#openAll"));
  click(window, doc.querySelector("#editShape"));
  assert.match(await advice(doc), /Use the Detector now/, "one 1×2 somewhere in 49 tiles");
  assert.strictEqual(kind(), "now");
  window.loadStage(12);
  window.eval("markCustom()");                     // too big, and no longer a known preset
  window.recompute();
  assert.match(await advice(doc), /Don't use the Detector yet/);
  assert.strictEqual(kind(), "wait");
  window.loadStage(2);
  assert.match(await advice(doc), /Find 1 more before you use the Detector\. .*\(\d+ pickaxes\)\. Using it now would save about 1\.\d \(\d+ pickaxes\)/);
  setMode(window, doc, "hunt");
  assert.ok(doc.querySelector("#detectorOut").hidden);
  assert.strictEqual(doc.querySelector("#detectorOut").textContent, "");
});

test("picking custom clears the board and treasures and points at the shape editor", () => {
  const { window, doc } = boot(makeStorage({ "th.pawNotice": "1" }));
  const pick = () => { const s = doc.querySelector("#stageSelect"); s.value = ""; s.dispatchEvent(new window.Event("change", { bubbles: true })); };
  const edit = doc.querySelector("#editShape");
  window.loadStage(4, 0);
  click(window, cells(doc)[10], { shiftKey: true });
  assert.strictEqual(window.eval("state.cells[10].status"), "empty");
  pick();
  assert.strictEqual(window.eval("state.pieces.length"), 0);
  assert.ok(window.eval('state.cells.length === 49 && state.cells.every(c => c.status === "hidden")'));
  assert.ok(edit.classList.contains("nudge"));
  click(window, edit);
  assert.ok(!edit.classList.contains("nudge"), "highlight goes once it is used");
  click(window, edit);
  pick();
  window.loadStage(4, 0);
  assert.ok(!edit.classList.contains("nudge"), "a preset has its shape already");
  add(window, doc, "1×2");                         // correcting a preset keeps the board
  assert.strictEqual(doc.querySelector("#stageSelect").value, "");
  assert.ok(window.eval('state.cells.some(c => c.status === "blocked")'));
});

test("every preset too big for the page has opening Detector figures, and they carry on after a dig", async () => {
  const { window, doc } = bootBlank();
  const bad = window.eval(`PAW_STAGES.flatMap(s => s.sets.map((set, i) => {
    loadStage(s.n, i);
    const row = DET_OPENINGS[s.n + "/" + i], big = lastResult.total > DET_MAX_LAYOUTS;
    return big === !!row && (!row || row.length === set.reduce((a, [, n]) => a + n, 0)) ? "" : s.n + "/" + i;
  })).filter(Boolean).join()`);
  assert.strictEqual(bad, "");
  window.loadStage(12, 0);
  const first = await advice(doc), n = +first.match(/Find (\d) more/)[1];
  assert.match(first, /Using it now would save/);
  window.eval("commitItem(state.pieces.find(p => p.w * p.h === 2), [0, 1], 0)");
  const then = await advice(doc);
  assert.match(then, new RegExp("Find " + (n - 1) + " more"));
  assert.doesNotMatch(then, /Using it now/, "the opening figure for a use now is out of date");
});

test("the star skips a treasure whose spot is already certain, until nothing else is left", async () => {
  const { window, doc } = bootBlank();
  shape(window, doc, [0, 1, 14, 15, 16, 17, 18]);          // a pair of tiles and a strip of five
  add(window, doc, "1×4");
  add(window, doc, "1×2");                                  // 1×4 must be in the strip of five, so 1×2 is at 0-1
  const stars = () => cells(doc).flatMap((c, i) => (c.classList.contains("best") ? [i] : []));
  assert.strictEqual(pct(cells(doc)[0]), 100);
  assert.ok(stars().length && stars().every(i => i >= 14), "stars: " + stars());
  click(window, cells(doc)[14], { shiftKey: true });        // now both are certain
  assert.ok(stars().includes(0) && stars().includes(15));
  await new Promise(r => setTimeout(r, 300));
  assert.strictEqual(doc.querySelector("#detectorOut").textContent, "", "nothing left to look for");
});
