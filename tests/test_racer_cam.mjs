import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const racerCam = require("../racer-cam.js");

const {
  SPECIES_LIST,
  REACTION_CONFIG,
  SLOT_SHIFT_CONFIG,
  RACER_CAM_COUNT_LIMITS,
  clampRacerCamCount,
  getSpeciesForRacer,
  computeTrackSpeedKnots,
  computeBaseCamState,
  createDockOrderController,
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

// Verify species catalog integrity, distinct facial silhouettes, and deterministic assignment.
test("species catalog invariants, unique head shapes, and deterministic assignment", () => {
  assert.equal(SPECIES_LIST.length, 8);
  const ids = new Set(SPECIES_LIST.map((s) => s.id));
  const headPaths = new Set(SPECIES_LIST.map((s) => s.headPath));
  assert.equal(ids.size, SPECIES_LIST.length);
  assert.equal(headPaths.size, SPECIES_LIST.length, "Each critter species must have a distinct head silhouette");

  for (const species of SPECIES_LIST) {
    assert.match(species.furLight, /^#[0-9a-f]{6}$/i);
    assert.match(species.furMid, /^#[0-9a-f]{6}$/i);
    assert.match(species.furDark, /^#[0-9a-f]{6}$/i);
    assert.ok(species.label.length > 0);
    assert.ok(species.eyeRx > 0 && species.eyeRy > 0);
  }

  assert.deepEqual(getSpeciesForRacer("Thomas M"), getSpeciesForRacer("  thomas m  "));
  assert.deepEqual(getSpeciesForRacer("JP"), getSpeciesForRacer("jp"));

  const seen = new Set();
  for (let i = 0; i < 80; i += 1) {
    seen.add(getSpeciesForRacer(`Racer_${i}`));
  }
  assert.equal(seen.size, SPECIES_LIST.length);
});

// Verify SVG portraits include discipline-specific frontal crafts and all required expression/animation layers.
test("buildCritterPortraitSvg renders authentic frontal crafts and mood layers for all species and disciplines", () => {
  const disciplineChecks = [
    { discipline: "Windsurf", backClass: "rc-craft-sail", frontClass: "rc-board-hull" },
    { discipline: "Windfoil", backClass: "rc-craft-sail", frontClass: "rc-foil-assembly" },
    { discipline: "Wingfoil", backClass: "rc-craft-wing", frontClass: "rc-foil-assembly" },
    { discipline: "Parawing", backClass: "rc-craft-parawing", frontClass: "rc-foil-assembly" },
    { discipline: "Formula", backClass: "rc-craft-sail", frontClass: "rc-board-hull" },
  ];
  const requiredClasses = [
    "rc-rig",
    "rc-foil-lift",
    "rc-react-motion",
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
    "rc-body-side",
    "rc-craft-grip",
    "rc-fx-cheer",
    "rc-fx-frustrated",
    "rc-fx-sad",
    "rc-spray",
  ];

  for (let i = 0; i < SPECIES_LIST.length; i += 1) {
    const species = SPECIES_LIST[i];
    const dc = disciplineChecks[i % disciplineChecks.length];
    const track = {
      name: `Rider ${i}`,
      order: i,
      discipline: dc.discipline,
      color: "#59d5ff",
      secondaryColor: i % 2 === 0 ? "#ffcb5b" : null,
    };
    const svg = buildCritterPortraitSvg(track, species);
    assert.match(svg, /<svg class="rc-svg" viewBox="0 0 132 120"/);
    assert.ok(svg.includes(`id="rc-clip-Rider_${i}_${i}"`));
    assert.ok(svg.includes(dc.backClass), `Missing ${dc.backClass} for ${dc.discipline}`);
    assert.ok(svg.includes(dc.frontClass), `Missing ${dc.frontClass} for ${dc.discipline}`);
    for (const cls of requiredClasses) {
      assert.ok(svg.includes(cls), `Missing ${cls} for species ${species.id}`);
    }
    if (track.secondaryColor) {
      assert.ok(svg.includes(track.secondaryColor), "Secondary trim color missing");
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
    assert.ok(kt >= tc.min && kt <= tc.max, `${tc.name}: expected ${kt} within [${tc.min}, ${tc.max}]`);
  }
});

// Verify discipline-aware speed moods, foil lift, reaction overrides, and smooth motionRate scaling.
test("computeBaseCamState maps discipline speeds, foil lift, and reaction overrides accurately", () => {
  const cases = [
    { input: { speedKt: 0, discipline: "Windfoil", started: false }, mood: "chill", displayMood: "chill", foiling: false },
    { input: { speedKt: 1.0, discipline: "Windfoil", started: true }, mood: "frustrated", displayMood: "frustrated", foiling: false },
    { input: { speedKt: 4.5, discipline: "Windfoil", started: true }, mood: "annoyed", displayMood: "annoyed", foiling: false },
    { input: { speedKt: 4.5, discipline: "Windsurf", started: true }, mood: "happy", displayMood: "happy", foiling: false },
    { input: { speedKt: 9.0, discipline: "Windsurf", started: true }, mood: "stoked", displayMood: "stoked", foiling: false },
    { input: { speedKt: 9.0, discipline: "Windfoil", started: true }, mood: "happy", displayMood: "happy", foiling: true },
    { input: { speedKt: 10.0, discipline: "Parawing", started: true }, mood: "happy", displayMood: "happy", foiling: true },
    { input: { speedKt: 14.0, discipline: "Formula", started: true }, mood: "stoked", displayMood: "stoked", foiling: false },
    { input: { speedKt: 8.0, discipline: "Wingfoil", started: true, finished: true }, mood: "finished", displayMood: "finished", foiling: false },
    { input: { speedKt: 0.0, discipline: "Windsurf", started: true, didNotFinish: true }, mood: "sad", displayMood: "sad", foiling: false },
    {
      input: { speedKt: 3.0, discipline: "Windfoil", started: true, reaction: { type: "cheer", variant: "overtake" } },
      mood: "annoyed",
      displayMood: "cheer",
      foiling: false,
    },
    {
      input: { speedKt: 12.0, discipline: "Windfoil", started: true, reaction: { type: "passed", variant: "frustrated" } },
      mood: "stoked",
      displayMood: "frustrated",
      foiling: true,
    },
    {
      input: { speedKt: 2.0, discipline: "Windfoil", started: true, reaction: { type: "passed", variant: "sad" } },
      mood: "annoyed",
      displayMood: "sad",
      foiling: false,
    },
  ];

  for (const tc of cases) {
    const state = computeBaseCamState(tc.input);
    assert.equal(state.mood, tc.mood);
    assert.equal(state.displayMood, tc.displayMood);
    assert.equal(state.isFoiling, tc.foiling);
    assert.ok(state.motionRate >= 0.7 && state.motionRate <= 2.0);
    assert.ok(state.sprayOpacity >= 0 && state.sprayOpacity <= 1);
  }

  const slow = computeBaseCamState({ speedKt: 2, discipline: "Windfoil", started: true });
  const fast = computeBaseCamState({ speedKt: 16, discipline: "Windfoil", started: true });
  assert.ok(fast.motionRate > slow.motionRate);
  assert.ok(fast.sprayOpacity > slow.sprayOpacity);
});

// Verify real-time (wall-clock) card-shift rate limiting holds card slots steady between cooldowns.
test("createDockOrderController rate-limits card shifts in real time and preserves immediate interactive overrides", () => {
  const ctrl = createDockOrderController({ shiftCooldownMs: 3000 });
  const mk = (names, speeds = {}) => {
    const list = names.map((name, i) => ({ name, rank: i + 1, speedKt: speeds[name] ?? 10 }));
    return { desiredEntries: list.slice(0, 4), allEntriesByName: new Map(list.map((e) => [e.name, e])) };
  };

  // Initial mount populates immediately without reporting a mid-race shift.
  const r0 = ctrl.resolve({ ...mk(["A", "B", "C", "D", "E"]), nowMs: 1000 });
  assert.deepEqual(r0.entries.map((e) => e.name), ["A", "B", "C", "D"]);
  assert.equal(r0.shifted, false);

  // First real overtake commits immediately and opens the 3000 ms real-time cooldown window.
  const r1 = ctrl.resolve({ ...mk(["B", "A", "C", "D", "E"]), nowMs: 1500 });
  assert.deepEqual(r1.entries.map((e) => e.name), ["B", "A", "C", "D"]);
  assert.equal(r1.shifted, true);
  assert.equal(r1.rateLimited, false);

  // Rapid subsequent swaps within 3000 ms real time MUST hold card order steady while updating entry telemetry!
  const r2 = ctrl.resolve({ ...mk(["C", "B", "E", "A", "D"], { A: 6, C: 15 }), nowMs: 2800 });
  assert.deepEqual(r2.entries.map((e) => e.name), ["B", "A", "C", "D"]);
  assert.equal(r2.shifted, false);
  assert.equal(r2.rateLimited, true);
  assert.equal(r2.entries.find((e) => e.name === "C").rank, 1);
  assert.equal(r2.entries.find((e) => e.name === "C").speedKt, 15);

  // Still held at 4499 ms (2999 ms elapsed since last shift at 1500 ms).
  const r3 = ctrl.resolve({ ...mk(["C", "B", "E", "A", "D"]), nowMs: 4499 });
  assert.deepEqual(r3.entries.map((e) => e.name), ["B", "A", "C", "D"]);
  assert.equal(r3.rateLimited, true);

  // Once 3000 ms real wall-clock time elapses (4500 ms), shift commits cleanly!
  const r4 = ctrl.resolve({ ...mk(["C", "B", "E", "A", "D"]), nowMs: 4500 });
  assert.deepEqual(r4.entries.map((e) => e.name), ["C", "B", "E", "A"]);
  assert.equal(r4.shifted, true);
  assert.equal(r4.rateLimited, false);

  // Interactive forceImmediate (e.g., user pin/unpin or scrub) bypasses cooldown immediately.
  const r5 = ctrl.resolve({ ...mk(["D", "C", "B", "E", "A"]), nowMs: 4700, forceImmediate: true });
  assert.deepEqual(r5.entries.map((e) => e.name), ["D", "C", "B", "E"]);
  assert.equal(r5.shifted, true);
  assert.equal(r5.rateLimited, false);

  // Default cooldown constant is in real-time milliseconds (multi-second cadence).
  assert.ok(SLOT_SHIFT_CONFIG.shiftCooldownMs >= 2000);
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

// Verify camera-count clamping enforces valid [min, max] bounds and falls back cleanly on invalid input.
test("clampRacerCamCount clamps out-of-range values and handles invalid strings safely", () => {
  const cases = [
    { input: 1, fallback: 4, expected: 1 },
    { input: "6", fallback: 4, expected: 6 },
    { input: 0, fallback: 4, expected: RACER_CAM_COUNT_LIMITS.min },
    { input: -3, fallback: 4, expected: RACER_CAM_COUNT_LIMITS.min },
    { input: 99, fallback: 4, expected: RACER_CAM_COUNT_LIMITS.max },
    { input: "abc", fallback: 3, expected: 3 },
    { input: null, fallback: 4, expected: 4 },
  ];
  for (const tc of cases) {
    assert.equal(clampRacerCamCount(tc.input, tc.fallback), tc.expected);
  }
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

  tracker.update({ entries: baseline, visibleNames: visible, playing: true, mode: "relative", currentTime: 20, nowMs: 1000 });
  assert.equal(tracker.getReaction("Alice", 1000), null);
  assert.equal(tracker.getReaction("Bob", 1000), null);

  const swapFast = [
    { name: "Bob", rank: 1, finished: false, didNotFinish: false, speedKt: 12 },
    { name: "Alice", rank: 2, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Cara", rank: 3, finished: false, didNotFinish: false, speedKt: 3 },
    { name: "Dan", rank: 4, finished: false, didNotFinish: false, speedKt: 8 },
  ];
  tracker.update({ entries: swapFast, visibleNames: visible, playing: true, mode: "relative", currentTime: 25, nowMs: 2500 });
  assert.equal(tracker.getReaction("Bob", 2500)?.type, "cheer");
  assert.equal(tracker.getReaction("Bob", 2500)?.label, "▲ +1");
  assert.equal(tracker.getReaction("Alice", 2500)?.type, "passed");
  assert.equal(tracker.getReaction("Alice", 2500)?.variant, "frustrated");

  const swapSlow = [
    { name: "Bob", rank: 1, finished: false, didNotFinish: false, speedKt: 12 },
    { name: "Alice", rank: 2, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Dan", rank: 3, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Cara", rank: 4, finished: false, didNotFinish: false, speedKt: 2.1 },
  ];
  tracker.update({ entries: swapSlow, visibleNames: visible, playing: true, mode: "relative", currentTime: 35, nowMs: 4000 });
  assert.equal(tracker.getReaction("Dan", 4000)?.type, "cheer");
  assert.equal(tracker.getReaction("Cara", 4000)?.type, "passed");
  assert.equal(tracker.getReaction("Cara", 4000)?.variant, "sad");

  assert.equal(tracker.getReaction("Bob", 4500), null);
  assert.equal(tracker.getReaction("Cara", 6000), null);

  const bobFinishes = [
    { name: "Bob", rank: 1, finished: true, didNotFinish: false, speedKt: 11 },
    { name: "Alice", rank: 2, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Dan", rank: 3, finished: false, didNotFinish: false, speedKt: 9 },
    { name: "Cara", rank: 4, finished: false, didNotFinish: false, speedKt: 5 },
  ];
  tracker.update({ entries: bobFinishes, visibleNames: visible, playing: true, mode: "relative", currentTime: 90, nowMs: 9000 });
  assert.equal(tracker.getReaction("Bob", 9000)?.variant, "finish");
  assert.equal(tracker.getReaction("Bob", 9000)?.label, "★ #1");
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

  tracker.update({ entries: mk(["R1", "R2", "R3", "R4", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 22, nowMs: 1200 });
  assert.equal(tracker.getReaction("R6", 1200), null);

  tracker.update({ entries: mk(["R2", "R1", "R3", "R4", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 24, nowMs: 1300 });
  assert.equal(tracker.getReaction("R2", 1300)?.type, "cheer");
  assert.equal(tracker.getReaction("R1", 1300)?.type, "passed");

  tracker.update({ entries: mk(["R2", "R1", "R4", "R3", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 26, nowMs: 1800 });
  assert.equal(tracker.getReaction("R4", 1800), null);

  tracker.update({ entries: mk(["R1", "R2", "R4", "R3", "R6", "R5"]), visibleNames: visible, playing: true, mode: "relative", currentTime: 35, nowMs: 3600 });
  assert.equal(tracker.getReaction("R1", 3600), null);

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

// Verify dock telemetry refreshes immediately on rank/finish/scrub changes and triggers FLIP shift animations.
test("createRacerCamDock refreshes telemetry on status changes and runs FLIP glide animations on reorder", () => {
  const makeStubEl = () => {
    const attrs = {};
    const styleProps = {};
    const animations = [];
    const el = {
      dataset: {},
      className: "",
      hidden: false,
      title: "",
      textContent: "",
      children: [],
      _parent: null,
      _animations: animations,
      get childElementCount() {
        return this.children.length;
      },
      style: {
        zIndex: "",
        setProperty(k, v) {
          styleProps[k] = v;
        },
      },
      setAttribute(k, v) {
        attrs[k] = v;
      },
      addEventListener() {},
      remove() {},
      getBoundingClientRect() {
        const idx = this._parent ? this._parent.children.indexOf(this) : 0;
        return { left: Math.max(0, idx) * 115 };
      },
      animate(keyframes, opts) {
        const anim = { keyframes, opts, cancel() {}, onfinish: null, oncancel: null };
        animations.push(anim);
        return anim;
      },
      replaceChildren(...nodes) {
        this.children = nodes;
        for (const n of nodes) n._parent = this;
      },
      querySelector(sel) {
        this._q ??= {};
        if (!this._q[sel]) this._q[sel] = makeStubEl();
        return this._q[sel];
      },
    };
    return el;
  };

  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => makeStubEl() };
  try {
    const container = makeStubEl();
    const dock = createRacerCamDock(container);
    const tA = { name: "Stasi B", order: 0, discipline: "Wingfoil", color: "#ff7297" };
    const tB = { name: "Dalton B", order: 1, discipline: "Windfoil", color: "#59d5ff" };

    // Initial mount does not fire FLIP shift animation.
    dock.render(
      [
        { key: "0:Stasi B", name: "Stasi B", track: tA, rank: 1, speedKt: 11, started: true, finished: false, didNotFinish: false },
        { key: "1:Dalton B", name: "Dalton B", track: tB, rank: 2, speedKt: 10, started: true, finished: false, didNotFinish: false },
      ],
      { enabled: true, nowMs: 1000, forceTelemetry: false, animateShift: true },
    );
    const cardA = container.children[0];
    const cardB = container.children[1];
    assert.equal(cardA._telemetry.textContent, "#1 · 11kt");
    assert.equal(cardA._animations.length, 0);
    assert.equal(cardB._animations.length, 0);

    // Within same 250 ms bucket, speed-only jitter stays throttled.
    dock.render(
      [
        { key: "0:Stasi B", name: "Stasi B", track: tA, rank: 1, speedKt: 13, started: true, finished: false, didNotFinish: false },
        { key: "1:Dalton B", name: "Dalton B", track: tB, rank: 2, speedKt: 10, started: true, finished: false, didNotFinish: false },
      ],
      { enabled: true, nowMs: 1050, forceTelemetry: false, animateShift: true },
    );
    assert.equal(cardA._telemetry.textContent, "#1 · 11kt");

    // Reordering Dalton B ahead of Stasi B updates telemetry immediately AND runs FLIP glide animations on both cards.
    dock.render(
      [
        { key: "1:Dalton B", name: "Dalton B", track: tB, rank: 1, speedKt: 14, started: true, finished: false, didNotFinish: false },
        { key: "0:Stasi B", name: "Stasi B", track: tA, rank: 2, speedKt: 9, started: true, finished: true, didNotFinish: false },
      ],
      { enabled: true, nowMs: 1080, forceTelemetry: false, animateShift: true },
    );
    assert.equal(cardB._telemetry.textContent, "#1 · 14kt");
    assert.equal(cardA._telemetry.textContent, "#2 · Finish");
    assert.doesNotMatch(cardA._telemetry.textContent, /\bFin\b/, "Finished telemetry must not use ambiguous 'Fin'");
    assert.equal(cardB._animations.length, 1);
    assert.equal(cardA._animations.length, 1);
    assert.match(cardB._animations[0].keyframes[0].transform, /translate3d\(115px/);
    assert.match(cardA._animations[0].keyframes[0].transform, /translate3d\(-115px/);

    // forceTelemetry (paused scrub) refreshes speed immediately even without status/rank change.
    dock.render(
      [
        { key: "1:Dalton B", name: "Dalton B", track: tB, rank: 1, speedKt: 7, started: true, finished: false, didNotFinish: false },
        { key: "0:Stasi B", name: "Stasi B", track: tA, rank: 2, speedKt: 9, started: true, finished: true, didNotFinish: false },
      ],
      { enabled: true, nowMs: 1090, forceTelemetry: true, animateShift: false },
    );
    assert.equal(cardB._telemetry.textContent, "#1 · 7kt");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
