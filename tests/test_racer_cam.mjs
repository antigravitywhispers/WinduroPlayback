import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const racerCam = require("../racer-cam.js");

const {
  SPECIES_LIST,
  REACTION_CONFIG,
  getSpeciesForRacer,
  computeTrackSpeedKnots,
  computeBaseCamState,
  createRankReactionTracker,
  selectDockEntries,
  createRacerCamDock,
  buildCritterPortraitSvg,
} = racerCam;

function simpleDistanceMeters(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * 111_132;
  const dLon = (lon2 - lon1) * 111_320 * Math.cos(((lat1 + lat2) / 2) * rad);
  return Math.hypot(dLat, dLon);
}

// Verify species catalog integrity and deterministic, case/whitespace-invariant assignment.
test("species catalog invariants and deterministic assignment", () => {
  assert.equal(SPECIES_LIST.length, 8);
  const ids = new Set(SPECIES_LIST.map((s) => s.id));
  assert.equal(ids.size, SPECIES_LIST.length);

  for (const species of SPECIES_LIST) {
    assert.match(species.furLight, /^#[0-9a-f]{6}$/i);
    assert.match(species.furMid, /^#[0-9a-f]{6}$/i);
    assert.match(species.furDark, /^#[0-9a-f]{6}$/i);
    assert.ok(species.label.length > 0);
  }

  // Case and whitespace normalization produce identical critter species.
  assert.deepEqual(getSpeciesForRacer("Thomas M"), getSpeciesForRacer("  thomas m  "));
  assert.deepEqual(getSpeciesForRacer("JP"), getSpeciesForRacer("jp"));

  // A sample of distinct racer names exercises all 8 species.
  const seen = new Set();
  for (let i = 0; i < 80; i += 1) {
    seen.add(getSpeciesForRacer(`Racer_${i}`));
  }
  assert.equal(seen.size, SPECIES_LIST.length);
});

// Verify SVG portrait generation for every species and discipline contains all mood and reaction layers.
test("buildCritterPortraitSvg renders required layers across all species and disciplines", () => {
  const disciplines = ["Windsurf", "Windfoil", "Wingfoil", "Parawing", "Formula"];
  const requiredClasses = [
    "rc-rig",
    "rc-head",
    "rc-ears",
    "rc-eyes",
    "rc-eye-arc",
    "rc-eye-sad-shine",
    "rc-eyelid",
    "rc-brow-left",
    "rc-brow-right",
    "rc-mouth-cheer",
    "rc-mouth-stoked",
    "rc-mouth-happy",
    "rc-mouth-finished",
    "rc-mouth-chill",
    "rc-mouth-annoyed",
    "rc-mouth-frustrated",
    "rc-mouth-sad",
    "rc-tear",
    "rc-cheer-paw",
    "rc-fx-cheer",
    "rc-fx-frustrated",
    "rc-fx-sad",
    "rc-spray",
  ];

  for (let i = 0; i < SPECIES_LIST.length; i += 1) {
    const species = SPECIES_LIST[i];
    const discipline = disciplines[i % disciplines.length];
    const track = {
      name: `Rider ${i}`,
      order: i,
      discipline,
      color: "#59d5ff",
      secondaryColor: i % 2 === 0 ? "#ffcb5b" : null,
    };
    const svg = buildCritterPortraitSvg(track, species);
    assert.match(svg, /<svg class="rc-svg" viewBox="0 0 120 124"/);
    assert.ok(svg.includes(`id="rc-clip-Rider_${i}_${i}"`));
    for (const cls of requiredClasses) {
      assert.ok(svg.includes(cls), `Missing ${cls} for species ${species.id}`);
    }
    if (track.secondaryColor) {
      assert.ok(svg.includes(track.secondaryColor), "Secondary PFD trim color missing");
    }
  }
});

// Verify smoothed GPS speed computation across steady motion, stationary holds, spikes, and edge indices.
test("computeTrackSpeedKnots handles steady, stationary, spike-capped, and invalid inputs", () => {
  const metersPerDegLat = 111_132;
  const makeStraightTrack = (mps, count = 20) => {
    const lat = new Float64Array(count);
    const lon = new Float64Array(count);
    const elapsed = new Float64Array(count);
    for (let i = 0; i < count; i += 1) {
      lat[i] = 47.57 + (mps * i) / metersPerDegLat;
      lon[i] = -122.2;
      elapsed[i] = i;
    }
    return { timingReady: true, pointCount: count, lat, lon, elapsed };
  };

  const cases = [
    { name: "steady ~10 kt", track: makeStraightTrack(5.144444), index: 10, min: 9.7, max: 10.3 },
    { name: "start edge index 0", track: makeStraightTrack(5.144444), index: 0, min: 9.7, max: 10.3 },
    { name: "end edge index 19", track: makeStraightTrack(5.144444), index: 19, min: 9.7, max: 10.3 },
    { name: "stationary / GPS hold", track: makeStraightTrack(0), index: 5, min: 0, max: 0 },
    { name: "extreme spike capped at 35 kt", track: makeStraightTrack(50), index: 10, min: 35, max: 35 },
    { name: "untimed track returns 0", track: { timingReady: false, pointCount: 5 }, index: 2, min: 0, max: 0 },
  ];

  for (const tc of cases) {
    const kt = computeTrackSpeedKnots(tc.track, tc.index, simpleDistanceMeters);
    assert.ok(
      kt >= tc.min && kt <= tc.max,
      `${tc.name}: expected ${kt} within [${tc.min}, ${tc.max}]`,
    );
  }
});

// Verify discipline-aware speed moods, reaction overrides, and monotonic animation timing invariants.
test("computeBaseCamState maps discipline speeds and reaction overrides accurately", () => {
  const cases = [
    { input: { speedKt: 0, discipline: "Windfoil", started: false }, mood: "chill", displayMood: "chill" },
    { input: { speedKt: 1.0, discipline: "Windfoil", started: true }, mood: "frustrated", displayMood: "frustrated" },
    { input: { speedKt: 4.5, discipline: "Windfoil", started: true }, mood: "annoyed", displayMood: "annoyed" },
    { input: { speedKt: 4.5, discipline: "Windsurf", started: true }, mood: "happy", displayMood: "happy" },
    { input: { speedKt: 9.0, discipline: "Windsurf", started: true }, mood: "stoked", displayMood: "stoked" },
    { input: { speedKt: 9.0, discipline: "Windfoil", started: true }, mood: "happy", displayMood: "happy" },
    { input: { speedKt: 14.0, discipline: "Windfoil", started: true }, mood: "stoked", displayMood: "stoked" },
    { input: { speedKt: 8.0, discipline: "Wingfoil", started: true, finished: true }, mood: "finished", displayMood: "finished" },
    { input: { speedKt: 0.0, discipline: "Windsurf", started: true, didNotFinish: true }, mood: "sad", displayMood: "sad" },
    {
      input: { speedKt: 3.0, discipline: "Windfoil", started: true, reaction: { type: "cheer", variant: "overtake" } },
      mood: "annoyed",
      displayMood: "cheer",
    },
    {
      input: { speedKt: 12.0, discipline: "Windfoil", started: true, reaction: { type: "passed", variant: "frustrated" } },
      mood: "stoked",
      displayMood: "frustrated",
    },
    {
      input: { speedKt: 2.0, discipline: "Windfoil", started: true, reaction: { type: "passed", variant: "sad" } },
      mood: "annoyed",
      displayMood: "sad",
    },
  ];

  for (const tc of cases) {
    const state = computeBaseCamState(tc.input);
    assert.equal(state.mood, tc.mood);
    assert.equal(state.displayMood, tc.displayMood);
    assert.ok(state.bobSec > 0 && state.earSec > 0 && state.waveSec > 0);
    assert.ok(state.sprayOpacity >= 0 && state.sprayOpacity <= 1);
  }

  // Faster active sailing produces quicker bobbing/waves and higher spray than slow sailing.
  const slow = computeBaseCamState({ speedKt: 2, discipline: "Windfoil", started: true });
  const fast = computeBaseCamState({ speedKt: 16, discipline: "Windfoil", started: true });
  assert.ok(fast.bobSec < slow.bobSec);
  assert.ok(fast.earSec < slow.earSec);
  assert.ok(fast.waveSec < slow.waveSec);
  assert.ok(fast.sprayOpacity > slow.sprayOpacity);
});

// Verify dock entry selection prioritizes pinned racers without duplicates and respects card cap.
test("selectDockEntries prioritizes pinned racers and fills remaining slots by rank", () => {
  const ranked = ["Alice", "Bob", "Cara", "Dan", "Eve", "Finn"].map((name, i) => ({ name, rank: i + 1 }));

  const noPins = selectDockEntries(ranked, new Set(), 4);
  assert.deepEqual(noPins.map((e) => e.name), ["Alice", "Bob", "Cara", "Dan"]);

  const withPins = selectDockEntries(ranked, new Set(["Eve", "Bob"]), 4);
  assert.deepEqual(withPins.map((e) => e.name), ["Bob", "Eve", "Alice", "Cara"]);

  const capped = selectDockEntries(ranked, new Set(["Eve", "Finn", "Dan", "Cara"]), 3);
  assert.deepEqual(capped.map((e) => e.name), ["Cara", "Dan", "Eve"]);

  assert.deepEqual(selectDockEntries([], new Set(["Alice"]), 4), []);
  assert.deepEqual(selectDockEntries(ranked, new Set(["Alice"]), 0), []);
});

// Verify overtakes pair cheer (+N) with speed-sensitive sad/frustrated passed (-N) and finish cheers.
test("createRankReactionTracker emits cheer, frustrated passed, sad passed, and finish reactions", () => {
  const tracker = createRankReactionTracker({
    durationMs: 2000,
    perRacerCooldownMs: 5000,
    globalCooldownMs: 1000,
    relativeStartGraceSeconds: 15,
    frustratedVsSadSpeedKt: 4.5,
  });

  const visible = new Set(["Alice", "Bob", "Cara", "Dan"]);
  const baseline = [
    { name: "Alice", rank: 1, finished: false, didNotFinish: false, speedKt: 10 },
    { name: "Bob", rank: 2, finished: false, didNotFinish: false, speedKt: 11 },
    { name: "Cara", rank: 3, finished: false, didNotFinish: false, speedKt: 3 },
    { name: "Dan", rank: 4, finished: false, didNotFinish: false, speedKt: 8 },
  ];

  // Initial baseline sync produces no reactions.
  tracker.update({ entries: baseline, visibleNames: visible, playing: true, mode: "relative", currentTime: 20, nowMs: 1000 });
  assert.equal(tracker.getReaction("Alice", 1000), null);
  assert.equal(tracker.getReaction("Bob", 1000), null);

  // Bob passes Alice at high speed -> Bob cheers (+1), Alice is frustrated (-1).
  const swapFast = [
    { name: "Bob", rank: 1, finished: false, didNotFinish: false, speedKt: 12 },
    { name: "Alice", rank: 2, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Cara", rank: 3, finished: false, didNotFinish: false, speedKt: 3 },
    { name: "Dan", rank: 4, finished: false, didNotFinish: false, speedKt: 8 },
  ];
  tracker.update({ entries: swapFast, visibleNames: visible, playing: true, mode: "relative", currentTime: 25, nowMs: 2500 });
  const bobRx = tracker.getReaction("Bob", 2500);
  const aliceRx = tracker.getReaction("Alice", 2500);
  assert.equal(bobRx?.type, "cheer");
  assert.equal(bobRx?.label, "▲ +1");
  assert.equal(aliceRx?.type, "passed");
  assert.equal(aliceRx?.variant, "frustrated");
  assert.equal(aliceRx?.label, "▼ -1");

  // After global cooldown, Dan passes Cara while Cara is stuck in light air (< 4.5 kt) -> Cara is sad!
  const swapSlow = [
    { name: "Bob", rank: 1, finished: false, didNotFinish: false, speedKt: 12 },
    { name: "Alice", rank: 2, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Dan", rank: 3, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Cara", rank: 4, finished: false, didNotFinish: false, speedKt: 2.1 },
  ];
  tracker.update({ entries: swapSlow, visibleNames: visible, playing: true, mode: "relative", currentTime: 35, nowMs: 4000 });
  const danRx = tracker.getReaction("Dan", 4000);
  const caraRx = tracker.getReaction("Cara", 4000);
  assert.equal(danRx?.type, "cheer");
  assert.equal(caraRx?.type, "passed");
  assert.equal(caraRx?.variant, "sad");

  // Reactions expire cleanly at expiresAtMs.
  assert.equal(tracker.getReaction("Bob", 4500), null);
  assert.equal(tracker.getReaction("Cara", 6000), null);

  // Crossing the finish line emits a finish cheer even when rank does not change.
  const bobFinishes = [
    { name: "Bob", rank: 1, finished: true, didNotFinish: false, speedKt: 11 },
    { name: "Alice", rank: 2, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Dan", rank: 3, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Cara", rank: 4, finished: false, didNotFinish: false, speedKt: 5 },
  ];
  tracker.update({ entries: bobFinishes, visibleNames: visible, playing: true, mode: "relative", currentTime: 90, nowMs: 9000 });
  const finishRx = tracker.getReaction("Bob", 9000);
  assert.equal(finishRx?.type, "cheer");
  assert.equal(finishRx?.variant, "finish");
  assert.equal(finishRx?.label, "★ #1");
});

// Verify global cooldown, per-racer cooldown, and off-screen filtering prevent reaction spam.
test("createRankReactionTracker enforces rate limits and ignores off-screen swaps", () => {
  const tracker = createRankReactionTracker({
    durationMs: 2000,
    perRacerCooldownMs: 7000,
    globalCooldownMs: 2200,
    relativeStartGraceSeconds: 15,
  });

  const visible = new Set(["R1", "R2", "R3", "R4"]);
  const mk = (order) =>
    order.map((name, i) => ({ name, rank: i + 1, finished: false, didNotFinish: false, speedKt: 10 }));

  tracker.update({ entries: mk(["R1", "R2", "R3", "R4", "R5", "R6"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 20, nowMs: 1000 });

  // Off-screen R5/R6 swap must neither emit reactions nor consume global cooldown.
  tracker.update({ entries: mk(["R1", "R2", "R3", "R4", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 22, nowMs: 1200 });
  assert.equal(tracker.getReaction("R6", 1200), null);
  assert.equal(tracker.getReaction("R5", 1200), null);

  // Immediately after off-screen swap, on-screen R2 passing R1 MUST still fire cleanly.
  tracker.update({ entries: mk(["R2", "R1", "R3", "R4", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 24, nowMs: 1300 });
  assert.equal(tracker.getReaction("R2", 1300)?.type, "cheer");
  assert.equal(tracker.getReaction("R1", 1300)?.type, "passed");

  // Global cooldown blocks R4 passing R3 500 ms later.
  tracker.update({ entries: mk(["R2", "R1", "R4", "R3", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 26, nowMs: 1800 });
  assert.equal(tracker.getReaction("R4", 1800), null);
  assert.equal(tracker.getReaction("R3", 1800), null);

  // After global cooldown (3600 ms > 1300 + 2200) but within per-racer cooldown (7000 ms),
  // R1 re-passing R2 is still suppressed for R1 & R2.
  tracker.update({ entries: mk(["R1", "R2", "R4", "R3", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 35, nowMs: 3600 });
  assert.equal(tracker.getReaction("R1", 3600), null);
  assert.equal(tracker.getReaction("R2", 3600), null);

  // Once per-racer cooldown elapses (8500 ms > 1300 + 7000), R2 passing R1 can trigger again.
  tracker.update({ entries: mk(["R2", "R1", "R4", "R3", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 60, nowMs: 8500 });
  assert.equal(tracker.getReaction("R2", 8500)?.type, "cheer");
  assert.equal(tracker.getReaction("R1", 8500)?.type, "passed");
});

// Verify paused playback, Absolute mode, start grace window, and visibility changes never emit reactions.
test("createRankReactionTracker silently resyncs when guard conditions fail", () => {
  const guardCases = [
    { name: "paused playback", playing: false, mode: "relative", currentTime: 40, sameSet: true },
    { name: "absolute mode", playing: true, mode: "absolute", currentTime: 40, sameSet: true },
    {
      name: "start-line grace window",
      playing: true,
      mode: "relative",
      currentTime: REACTION_CONFIG.relativeStartGraceSeconds - 1,
      sameSet: true,
    },
    { name: "participant set changed", playing: true, mode: "relative", currentTime: 40, sameSet: false },
  ];

  for (const gc of guardCases) {
    const tracker = createRankReactionTracker();
    const initial = [
      { name: "A", rank: 1, finished: false, didNotFinish: false, speedKt: 10 },
      { name: "B", rank: 2, finished: false, didNotFinish: false, speedKt: 10 },
    ];
    tracker.update({ entries: initial, playing: true, mode: "relative", currentTime: 30, nowMs: 1000 });

    const next = gc.sameSet
      ? [
          { name: "B", rank: 1, finished: false, didNotFinish: false, speedKt: 10 },
          { name: "A", rank: 2, finished: false, didNotFinish: false, speedKt: 10 },
        ]
      : [
          { name: "B", rank: 1, finished: false, didNotFinish: false, speedKt: 10 },
          { name: "A", rank: 2, finished: false, didNotFinish: false, speedKt: 10 },
          { name: "C", rank: 3, finished: false, didNotFinish: false, speedKt: 10 },
        ];
    tracker.update({
      entries: next,
      playing: gc.playing,
      mode: gc.mode,
      currentTime: gc.currentTime,
      nowMs: 5000,
    });
    assert.equal(tracker.getReaction("B", 5000), null, `${gc.name} should not fire cheer`);
    assert.equal(tracker.getReaction("A", 5000), null, `${gc.name} should not fire passed`);
  }
});

// Verify dock telemetry updates immediately on rank/finish transitions or paused scrubs within one throttle bucket.
test("createRacerCamDock refreshes telemetry immediately on status/rank changes or forceTelemetry", () => {
  const makeStubEl = () => {
    const attrs = {};
    const styleProps = {};
    return {
      dataset: {},
      className: "",
      hidden: false,
      title: "",
      textContent: "",
      children: [],
      get childElementCount() {
        return this.children.length;
      },
      style: {
        setProperty(k, v) {
          styleProps[k] = v;
        },
      },
      setAttribute(k, v) {
        attrs[k] = v;
      },
      addEventListener() {},
      remove() {},
      replaceChildren(...nodes) {
        this.children = nodes;
      },
      querySelector(sel) {
        this._q ??= {};
        if (!this._q[sel]) this._q[sel] = makeStubEl();
        return this._q[sel];
      },
    };
  };

  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => makeStubEl() };
  try {
    const container = makeStubEl();
    const dock = createRacerCamDock(container);
    const track = { name: "Stasi B", order: 0, discipline: "Wingfoil", color: "#ff7297" };

    // Initial render at t=1000ms establishes the 250ms throttle bucket.
    dock.render(
      [{ key: "0:Stasi B", name: "Stasi B", track, rank: 2, speedKt: 11, started: true, finished: false, didNotFinish: false }],
      { enabled: true, nowMs: 1000, forceTelemetry: false },
    );
    const card = container.children[0];
    assert.equal(card._telemetry.textContent, "#2 · 11kt");

    // Within the same 250ms bucket (t=1050ms), speed-only jitter stays throttled during continuous playback.
    dock.render(
      [{ key: "0:Stasi B", name: "Stasi B", track, rank: 2, speedKt: 13, started: true, finished: false, didNotFinish: false }],
      { enabled: true, nowMs: 1050, forceTelemetry: false },
    );
    assert.equal(card._telemetry.textContent, "#2 · 11kt");

    // Within the same bucket (t=1060ms), rank or finish state change MUST update immediately.
    dock.render(
      [{ key: "0:Stasi B", name: "Stasi B", track, rank: 1, speedKt: 13, started: true, finished: true, didNotFinish: false }],
      { enabled: true, nowMs: 1060, forceTelemetry: false },
    );
    assert.equal(card._telemetry.textContent, "#1 · Fin");

    // Within the same bucket (t=1070ms), forceTelemetry (paused scrub) updates numeric speed immediately.
    dock.render(
      [{ key: "0:Stasi B", name: "Stasi B", track, rank: 1, speedKt: 7, started: true, finished: false, didNotFinish: false }],
      { enabled: true, nowMs: 1070, forceTelemetry: true },
    );
    assert.equal(card._telemetry.textContent, "#1 · 7kt");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
