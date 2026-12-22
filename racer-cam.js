/**
 * Winduro Racer Cam: Kerbal Space Program-inspired cockpit portrait dock with
 * cozy, gender-neutral, Animal-Crossing-esque Pacific Northwest (PNW) critters
 * riding frontal oncoming views of their exact Winduro craft.
 *
 * Features:
 * - 8 PNW critter species with distinct head silhouettes, ears, cheek shapes, and markings.
 * - Authentic frontal "coming toward the camera" craft depictions for all 5 Winduro
 *   disciplines (Windsurf, Windfoil, Wingfoil, Parawing, Formula), including foil lift.
 * - Phase-safe smooth animations (fixed CSS keyframe periods + playbackRate scaling,
 *   seamless 40 px wave loop, decoupled reaction motion layers).
 * - Real-time (wall-clock) rate-limited card position shifting with smooth FLIP glide.
 * - Rate-limited rank-change reactions: cheer (+N / finish) and passed (frustrated / sad).
 */
(function initWinduroRacerCam(globalScope) {
  "use strict";

  const METERS_PER_SECOND_TO_KNOTS = 1.9438444924406048;

  const SPEED_THRESHOLDS = Object.freeze({
    foil: Object.freeze({ frustratedMax: 2.0, annoyedMax: 5.5, happyMax: 11.5, foilLiftMin: 5.5 }),
    board: Object.freeze({ frustratedMax: 1.5, annoyedMax: 4.0, happyMax: 8.0, foilLiftMin: Infinity }),
  });

  const REACTION_CONFIG = Object.freeze({
    durationMs: 2600,
    perRacerCooldownMs: 7000,
    globalCooldownMs: 2200,
    relativeStartGraceSeconds: 15,
    frustratedVsSadSpeedKt: 4.5,
  });

  const SLOT_SHIFT_CONFIG = Object.freeze({
    shiftCooldownMs: 3000,
  });

  const SPECIES_LIST = Object.freeze([
    {
      id: "otter",
      label: "River Otter",
      furLight: "#ae7956",
      furMid: "#89593b",
      furDark: "#5a3722",
      muzzle: "#f6e6cd",
      innerEar: "#d9ab8b",
      nose: "#2a1b14",
      cheek: "#f28b82",
      isBird: false,
      // Plump wide horizontal oval with chubby lower cheeks
      headPath: "M 33 57 C 32 39 43 32 60 32 C 77 32 88 39 87 57 C 87 72 76 80 60 80 C 44 80 33 72 33 57 Z",
      eyeRx: 4.2,
      eyeRy: 4.7,
      eyeSpread: 11.5,
      cheekX: 17.5,
      cheekY: 62.5,
    },
    {
      id: "fox",
      label: "Red Fox",
      furLight: "#ee8f45",
      furMid: "#d46a27",
      furDark: "#974010",
      muzzle: "#fdf3e3",
      innerEar: "#fce5c4",
      nose: "#241916",
      cheek: "#ff8c7a",
      isBird: false,
      // Sculpted diamond silhouette with fluffy pointed cheek ruffs tapering to a nimble chin
      headPath: "M 39 46 C 41 34 50 30 60 30 C 70 30 79 34 81 46 L 88 57 Q 85 65 78 68 Q 70 79 60 81 Q 50 79 42 68 Q 35 65 32 57 Z",
      eyeRx: 4.4,
      eyeRy: 4.6,
      eyeSpread: 11.2,
      cheekX: 16.2,
      cheekY: 62,
    },
    {
      id: "seal",
      label: "Harbor Seal",
      furLight: "#aec0cc",
      furMid: "#849aa8",
      furDark: "#546977",
      muzzle: "#f0f6f9",
      innerEar: "#cbd8e0",
      nose: "#202c34",
      cheek: "#f2969c",
      isBird: false,
      // Smooth streamlined egg/teardrop aquatic dome
      headPath: "M 37 58 C 37 38 46 28 60 28 C 74 28 83 38 83 58 C 83 73 74 81 60 81 C 46 81 37 73 37 58 Z",
      eyeRx: 5.0,
      eyeRy: 5.4,
      eyeSpread: 11.0,
      cheekX: 15.8,
      cheekY: 63,
    },
    {
      id: "bear",
      label: "Bear Cub",
      furLight: "#8a6650",
      furMid: "#694a38",
      furDark: "#432d21",
      muzzle: "#e9caa6",
      innerEar: "#d4ab82",
      nose: "#261a14",
      cheek: "#ee8880",
      isBird: false,
      // Broad cozy squircle head with sturdy wide jaw
      headPath: "M 35 55 C 35 37 42 30 60 30 C 78 30 85 37 85 55 C 86 72 79 80 60 80 C 41 80 34 72 35 55 Z",
      eyeRx: 4.1,
      eyeRy: 4.6,
      eyeSpread: 11.8,
      cheekX: 17.5,
      cheekY: 62.5,
    },
    {
      id: "raccoon",
      label: "Tanuki",
      furLight: "#b0ada3",
      furMid: "#89867d",
      furDark: "#43403b",
      muzzle: "#f6f2e9",
      innerEar: "#d7d1c4",
      nose: "#24221f",
      cheek: "#f09088",
      isBird: false,
      // Wide rounded silhouette with soft outward cheek-fur tufts
      headPath: "M 37 49 C 38 35 47 30 60 30 C 73 30 82 35 83 49 Q 88 57 84 65 Q 78 79 60 80 Q 42 79 36 65 Q 32 57 37 49 Z",
      eyeRx: 4.4,
      eyeRy: 4.9,
      eyeSpread: 11.5,
      cheekX: 17.0,
      cheekY: 62.5,
    },
    {
      id: "shiba",
      label: "Golden Shiba",
      furLight: "#eab75f",
      furMid: "#d4973d",
      furDark: "#9a641b",
      muzzle: "#fdf7eb",
      innerEar: "#f3c79b",
      nose: "#291e17",
      cheek: "#f58e82",
      isBird: false,
      // Iconic plush hexagonal "shiba cheek floof" tapering cleanly at crown and chin
      headPath: "M 39 46 C 41 34 49 30 60 30 C 71 30 79 34 81 46 C 87 54 88 64 81 71 C 75 78 68 80 60 80 C 52 80 45 78 39 71 C 32 64 33 54 39 46 Z",
      eyeRx: 4.1,
      eyeRy: 4.5,
      eyeSpread: 11.4,
      cheekX: 17.5,
      cheekY: 63,
    },
    {
      id: "bunny",
      label: "Snowshoe Hare",
      furLight: "#f3e8d9",
      furMid: "#decab4",
      furDark: "#ab937a",
      muzzle: "#fdf9f3",
      innerEar: "#f1b6ad",
      nose: "#c97a72",
      cheek: "#f49797",
      isBird: false,
      // Delicate tall pear/oval with narrower crown and cozy rounded lower cheeks
      headPath: "M 40 50 C 41 35 48 30 60 30 C 72 30 79 35 80 50 C 83 64 76 80 60 80 C 44 80 37 64 40 50 Z",
      eyeRx: 4.2,
      eyeRy: 5.0,
      eyeSpread: 10.6,
      cheekX: 15.6,
      cheekY: 62.5,
    },
    {
      id: "owl",
      label: "Coastal Owl",
      furLight: "#90a4b4",
      furMid: "#6a7f90",
      furDark: "#455665",
      muzzle: "#f7f1e5",
      innerEar: "#d6dde3",
      nose: "#e8aa3a",
      cheek: "#f29489",
      isBird: true,
      // Wide heart/apple-shaped feathered head with subtle crown dip and soft scalloped cheeks
      headPath: "M 35 54 C 35 37 45 30 55 32 Q 60 34 65 32 C 75 30 85 37 85 54 C 85 70 74 79 60 80 C 46 79 35 70 35 54 Z",
      eyeRx: 5.2,
      eyeRy: 5.4,
      eyeSpread: 11.4,
      cheekX: 17.0,
      cheekY: 62,
    },
  ]);

  function hashString(value) {
    const text = String(value || "");
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash >>> 0;
  }

  function getSpeciesForRacer(racerKey) {
    const idx = hashString(String(racerKey || "").trim().toLowerCase()) % SPECIES_LIST.length;
    return SPECIES_LIST[idx];
  }

  function isFoilDiscipline(discipline) {
    return discipline === "Windfoil" || discipline === "Wingfoil" || discipline === "Parawing";
  }

  function isFastClassDiscipline(discipline) {
    return isFoilDiscipline(discipline) || discipline === "Formula";
  }

  /**
   * Compute smoothed speed in knots at `index` over a small window (~6-10 s) in O(1) steps.
   */
  function computeTrackSpeedKnots(track, index, distanceFn) {
    if (!track || !track.timingReady || track.pointCount < 2 || !Number.isFinite(index)) return 0;
    const count = track.pointCount;
    const clamped = Math.max(0, Math.min(count - 1, index));
    const elapsed = track.elapsed;
    if (!elapsed) return 0;

    const targetTime = elapsed[clamped];
    let back = clamped;
    while (back > 0 && targetTime - elapsed[back] < 4 && clamped - back < 12) {
      back -= 1;
    }
    let fwd = clamped;
    while (fwd < count - 1 && elapsed[fwd] - targetTime < 4 && fwd - clamped < 12) {
      fwd += 1;
    }
    const dt = elapsed[fwd] - elapsed[back];
    if (!Number.isFinite(dt) || dt <= 0.25) return 0;

    const meters = distanceFn(track.lat[back], track.lon[back], track.lat[fwd], track.lon[fwd]);
    const mps = meters / dt;
    if (!Number.isFinite(mps) || mps < 0) return 0;
    return Math.min(35, mps * METERS_PER_SECOND_TO_KNOTS);
  }

  /**
   * Pure telemetry -> base mood, foiling state, and phase-safe playbackRate mapper.
   */
  function computeBaseCamState({
    speedKt = 0,
    discipline = "Windsurf",
    started = false,
    finished = false,
    didNotFinish = false,
    reaction = null,
  } = {}) {
    const safeSpeed = Number.isFinite(speedKt) && speedKt > 0 ? speedKt : 0;
    const thresholds = isFastClassDiscipline(discipline) ? SPEED_THRESHOLDS.foil : SPEED_THRESHOLDS.board;

    let mood = "chill";
    let statusLabel = "Ready";
    if (didNotFinish) {
      mood = "sad";
      statusLabel = "DNF";
    } else if (finished) {
      mood = "finished";
      statusLabel = "Finish";
    } else if (started) {
      if (safeSpeed >= thresholds.happyMax) {
        mood = "stoked";
        statusLabel = "Ripping!";
      } else if (safeSpeed >= thresholds.annoyedMax) {
        mood = "happy";
        statusLabel = "Cruising";
      } else if (safeSpeed >= thresholds.frustratedMax) {
        mood = "annoyed";
        statusLabel = "Light air";
      } else {
        mood = "frustrated";
        statusLabel = "Lull";
      }
    }

    let displayMood = mood;
    if (reaction && reaction.type === "cheer") {
      displayMood = "cheer";
    } else if (reaction && reaction.type === "passed") {
      displayMood = reaction.variant === "sad" ? "sad" : "frustrated";
    }

    const activeOnWater = started && !finished && !didNotFinish;
    const speedNorm = activeOnWater ? Math.max(0, Math.min(1, safeSpeed / (thresholds.happyMax * 1.25))) : 0;
    const isFoiling = isFoilDiscipline(discipline) && activeOnWater && safeSpeed >= SPEED_THRESHOLDS.foil.foilLiftMin;

    // Playback rate scales Web Animations smoothly without resetting CSS keyframe phase.
    const motionRate = Number((0.72 + speedNorm * 1.1).toFixed(2));
    const sprayOpacity = activeOnWater
      ? Number(
          Math.max(
            0,
            Math.min(1, (safeSpeed - thresholds.annoyedMax) / (thresholds.happyMax - thresholds.annoyedMax + 1.5)),
          ).toFixed(2),
        )
      : 0;

    return {
      mood,
      displayMood,
      statusLabel,
      speedKt: safeSpeed,
      isFoiling,
      motionRate,
      sprayOpacity,
    };
  }

  /**
   * Real-time (wall-clock `nowMs`) rate limiter for card position shifts in the dock.
   * Keeps card slots steady between cooldown windows while preserving immediate updates
   * on user interactions (load, pin/unpin, scrub, reset, visibility toggle, resize).
   */
  function createDockOrderController(customConfig = {}) {
    const cfg = { ...SLOT_SHIFT_CONFIG, ...customConfig };
    let displayedNames = [];
    let lastShiftMs = -Infinity;

    function reset() {
      displayedNames = [];
      lastShiftMs = -Infinity;
    }

    function resolve({
      desiredEntries = [],
      allEntriesByName = new Map(),
      nowMs = 0,
      forceImmediate = false,
    } = {}) {
      const desiredNames = desiredEntries.map((e) => e.name);
      if (desiredNames.length === 0) {
        displayedNames = [];
        return { entries: [], shifted: false, rateLimited: false };
      }

      const initialMount = displayedNames.length === 0;
      const membershipInvalid =
        displayedNames.length !== desiredNames.length ||
        displayedNames.some((name) => !allEntriesByName.has(name));

      if (initialMount || forceImmediate || membershipInvalid) {
        const orderChanged =
          !initialMount &&
          (displayedNames.length !== desiredNames.length ||
            desiredNames.some((name, i) => displayedNames[i] !== name));
        displayedNames = desiredNames;
        if (forceImmediate && orderChanged) {
          lastShiftMs = nowMs;
        }
        return { entries: desiredEntries, shifted: orderChanged, rateLimited: false };
      }

      const orderChanged = desiredNames.some((name, i) => displayedNames[i] !== name);
      if (!orderChanged) {
        const entries = displayedNames.map((name) => allEntriesByName.get(name));
        return { entries, shifted: false, rateLimited: false };
      }

      // Enforce real-time cooldown between visual card-position shifts during playback.
      if (nowMs - lastShiftMs < cfg.shiftCooldownMs) {
        const heldEntries = displayedNames.map((name) => allEntriesByName.get(name));
        return { entries: heldEntries, shifted: false, rateLimited: true };
      }

      displayedNames = desiredNames;
      lastShiftMs = nowMs;
      return { entries: desiredEntries, shifted: true, rateLimited: false };
    }

    return { reset, resolve };
  }

  /**
   * Tracks live rank transitions and emits rate-limited cheer / passed reactions.
   * Pure clock injection (`nowMs`) makes it deterministic and unit-testable.
   */
  function createRankReactionTracker(customConfig = {}) {
    const cfg = { ...REACTION_CONFIG, ...customConfig };
    let prevRanks = new Map();
    let prevFinished = new Map();
    let prevParticipantKey = "";
    let activeReactions = new Map();
    let lastRacerTriggerMs = new Map();
    let lastGlobalTriggerMs = -Infinity;

    function reset(entries = []) {
      prevRanks = new Map();
      prevFinished = new Map();
      activeReactions = new Map();
      prevParticipantKey = entries.map((e) => e.name).sort().join("|");
      for (const entry of entries) {
        prevRanks.set(entry.name, entry.rank);
        prevFinished.set(entry.name, Boolean(entry.finished));
      }
    }

    function syncBaseline(entries = []) {
      prevRanks = new Map();
      prevFinished = new Map();
      prevParticipantKey = entries.map((e) => e.name).sort().join("|");
      for (const entry of entries) {
        prevRanks.set(entry.name, entry.rank);
        prevFinished.set(entry.name, Boolean(entry.finished));
      }
    }

    function pruneExpired(nowMs) {
      for (const [name, rx] of activeReactions.entries()) {
        if (nowMs >= rx.expiresAtMs) activeReactions.delete(name);
      }
    }

    function update({
      entries = [],
      visibleNames = null,
      playing = false,
      mode = "relative",
      currentTime = 0,
      nowMs = 0,
    } = {}) {
      pruneExpired(nowMs);

      const participantKey = entries.map((e) => e.name).sort().join("|");
      const canTrigger =
        playing &&
        mode === "relative" &&
        currentTime >= cfg.relativeStartGraceSeconds &&
        prevRanks.size > 0 &&
        participantKey === prevParticipantKey;

      if (!canTrigger) {
        syncBaseline(entries);
        return activeReactions;
      }

      const candidates = [];
      for (const entry of entries) {
        if (visibleNames && !visibleNames.has(entry.name)) continue;
        const prevRank = prevRanks.get(entry.name);
        const wasFinished = prevFinished.get(entry.name) === true;
        if (prevRank === undefined) continue;

        const lastForRacer = lastRacerTriggerMs.get(entry.name) ?? -Infinity;
        const racerReady = nowMs - lastForRacer >= cfg.perRacerCooldownMs;

        if (!wasFinished && entry.finished && racerReady) {
          candidates.push({
            name: entry.name,
            type: "cheer",
            variant: "finish",
            delta: Math.max(0, prevRank - entry.rank),
            label: `★ #${entry.rank}`,
            priority: 300 - entry.rank,
          });
          continue;
        }

        if (entry.finished || entry.didNotFinish || !racerReady) continue;

        const delta = prevRank - entry.rank;
        if (delta > 0) {
          candidates.push({
            name: entry.name,
            type: "cheer",
            variant: "overtake",
            delta,
            label: `▲ +${delta}`,
            priority: 200 + delta * 10 - entry.rank,
          });
        } else if (delta < 0) {
          const isLightAir = !Number.isFinite(entry.speedKt) || entry.speedKt < cfg.frustratedVsSadSpeedKt;
          candidates.push({
            name: entry.name,
            type: "passed",
            variant: isLightAir ? "sad" : "frustrated",
            delta,
            label: `▼ ${delta}`,
            priority: 150 + Math.abs(delta) * 10 - entry.rank,
          });
        }
      }

      if (candidates.length > 0 && nowMs - lastGlobalTriggerMs >= cfg.globalCooldownMs) {
        const cheers = candidates.filter((c) => c.type === "cheer").sort((a, b) => b.priority - a.priority);
        const passes = candidates.filter((c) => c.type === "passed").sort((a, b) => b.priority - a.priority);
        const chosen = [];
        if (cheers.length > 0) chosen.push(cheers[0]);
        if (passes.length > 0) chosen.push(passes[0]);

        for (const item of chosen) {
          activeReactions.set(item.name, {
            type: item.type,
            variant: item.variant,
            delta: item.delta,
            label: item.label,
            expiresAtMs: nowMs + cfg.durationMs,
          });
          lastRacerTriggerMs.set(item.name, nowMs);
        }
        if (chosen.length > 0) {
          lastGlobalTriggerMs = nowMs;
        }
      }

      syncBaseline(entries);
      return activeReactions;
    }

    function getReaction(name, nowMs) {
      pruneExpired(nowMs);
      return activeReactions.get(name) ?? null;
    }

    return {
      reset,
      syncBaseline,
      update,
      getReaction,
    };
  }

  function buildEarsSvg(species) {
    const { id, furLight, furMid, furDark, innerEar } = species;
    const wrap = (leftSvg, rightSvg) => `
      <g class="rc-ears">
        <g class="rc-ear-pose rc-ear-pose-left"><g class="rc-ear-sway rc-ear-sway-left">${leftSvg}</g></g>
        <g class="rc-ear-pose rc-ear-pose-right"><g class="rc-ear-sway rc-ear-sway-right">${rightSvg}</g></g>
      </g>
    `;
    if (id === "otter") {
      return wrap(
        `<circle cx="36" cy="39" r="6.8" fill="${furMid}" stroke="${furDark}" stroke-width="1.25"/><circle cx="36.5" cy="39.4" r="3.5" fill="${innerEar}"/>`,
        `<circle cx="84" cy="39" r="6.8" fill="${furMid}" stroke="${furDark}" stroke-width="1.25"/><circle cx="83.5" cy="39.4" r="3.5" fill="${innerEar}"/>`,
      );
    }
    if (id === "fox") {
      return wrap(
        `<path d="M 38 45 L 29 15 Q 44 20 52 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.25" stroke-linejoin="round"/><path d="M 31 20 L 29 15 Q 35 17 39 20 Z" fill="${furDark}"/><path d="M 39 41 L 34 23 Q 43 26 48 35 Z" fill="${innerEar}"/>`,
        `<path d="M 82 45 L 91 15 Q 76 20 68 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.25" stroke-linejoin="round"/><path d="M 89 20 L 91 15 Q 85 17 81 20 Z" fill="${furDark}"/><path d="M 81 41 L 86 23 Q 77 26 72 35 Z" fill="${innerEar}"/>`,
      );
    }
    if (id === "seal") {
      return `
        <g class="rc-ears">
          <path d="M 36.5 55 Q 34 57.5 36.5 60" fill="none" stroke="${furDark}" stroke-width="1.4" stroke-linecap="round"/>
          <path d="M 83.5 55 Q 86 57.5 83.5 60" fill="none" stroke="${furDark}" stroke-width="1.4" stroke-linecap="round"/>
        </g>
      `;
    }
    if (id === "bear") {
      return wrap(
        `<circle cx="38" cy="34" r="9" fill="${furMid}" stroke="${furDark}" stroke-width="1.3"/><circle cx="38.4" cy="34.4" r="4.8" fill="${innerEar}"/>`,
        `<circle cx="82" cy="34" r="9" fill="${furMid}" stroke="${furDark}" stroke-width="1.3"/><circle cx="81.6" cy="34.4" r="4.8" fill="${innerEar}"/>`,
      );
    }
    if (id === "raccoon") {
      return wrap(
        `<path d="M 36 45 Q 30 23 45 24 Q 52 29 51 38 Z" fill="${furDark}" stroke="${furDark}" stroke-width="1.2" stroke-linejoin="round"/><path d="M 38 41 Q 35 28 44 28 Q 48 32 48 37 Z" fill="${innerEar}"/>`,
        `<path d="M 84 45 Q 90 23 75 24 Q 68 29 69 38 Z" fill="${furDark}" stroke="${furDark}" stroke-width="1.2" stroke-linejoin="round"/><path d="M 82 41 Q 85 28 76 28 Q 72 32 72 37 Z" fill="${innerEar}"/>`,
      );
    }
    if (id === "shiba") {
      return wrap(
        `<path d="M 38 44 L 33 19 Q 46 22 52 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.25" stroke-linejoin="round"/><path d="M 39 40 L 37 25 Q 45 27 48 35 Z" fill="${innerEar}"/>`,
        `<path d="M 82 44 L 87 19 Q 74 22 68 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.25" stroke-linejoin="round"/><path d="M 81 40 L 83 25 Q 75 27 72 35 Z" fill="${innerEar}"/>`,
      );
    }
    if (id === "bunny") {
      return wrap(
        `<path d="M 45 38 C 39 24 38 11 45 10 C 51 9 54 22 53 35 Z" fill="${furLight}" stroke="${furDark}" stroke-width="1.25"/><path d="M 46 35 C 42 24 42 15 46 14 C 49 14 50 23 50 34 Z" fill="${innerEar}"/>`,
        `<path d="M 75 38 C 81 24 83 12 76 11 C 70 10 66 22 67 35 Z" fill="${furLight}" stroke="${furDark}" stroke-width="1.25"/><path d="M 74 35 C 78 24 78 16 75 15 C 71 15 70 23 70 34 Z" fill="${innerEar}"/>`,
      );
    }
    // Coastal Owl feathered ear tufts
    return wrap(
      `<path d="M 36 42 L 30 22 Q 43 26 50 35 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.2" stroke-linejoin="round"/><path d="M 38 38 L 35 27 Q 43 29 47 35 Z" fill="${furLight}"/>`,
      `<path d="M 84 42 L 90 22 Q 77 26 70 35 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.2" stroke-linejoin="round"/><path d="M 82 38 L 85 27 Q 77 29 73 35 Z" fill="${furLight}"/>`,
    );
  }

  function buildFaceMarkingsSvg(species) {
    const { id, muzzle, furDark, furLight, nose } = species;
    if (id === "otter") {
      return `
        <ellipse cx="60" cy="66.5" rx="18.5" ry="12" fill="${muzzle}"/>
        <ellipse cx="60" cy="59.5" rx="4.5" ry="3.1" fill="${nose}"/>
        <circle cx="58.7" cy="58.6" r="0.95" fill="#ffffff" opacity="0.65"/>
        <path d="M 36 62.5 L 45 64 M 35 67.5 L 45 67.5 M 84 62.5 L 75 64 M 85 67.5 L 75 67.5" stroke="${furDark}" stroke-width="1" stroke-linecap="round" opacity="0.62"/>
      `;
    }
    if (id === "fox") {
      return `
        <path d="M 34 57 Q 45 55 54 63 Q 60 67 66 63 Q 75 55 86 57 Q 82 76 60 80 Q 38 76 34 57 Z" fill="${muzzle}"/>
        <path d="M 55.6 60 Q 60 57.8 64.4 60 Q 62.3 64 60 64.5 Q 57.7 64 55.6 60 Z" fill="${nose}"/>
        <circle cx="58.8" cy="59.9" r="0.9" fill="#ffffff" opacity="0.6"/>
      `;
    }
    if (id === "seal") {
      return `
        <ellipse cx="54.2" cy="65.5" rx="8.6" ry="6.2" fill="${muzzle}"/>
        <ellipse cx="65.8" cy="65.5" rx="8.6" ry="6.2" fill="${muzzle}"/>
        <ellipse cx="60" cy="60.5" rx="4.2" ry="3" fill="${nose}"/>
        <circle cx="58.7" cy="59.7" r="0.9" fill="#ffffff" opacity="0.72"/>
        <circle cx="50.8" cy="65.2" r="0.85" fill="${furDark}" opacity="0.55"/>
        <circle cx="53.8" cy="67.2" r="0.85" fill="${furDark}" opacity="0.55"/>
        <circle cx="69.2" cy="65.2" r="0.85" fill="${furDark}" opacity="0.55"/>
        <circle cx="66.2" cy="67.2" r="0.85" fill="${furDark}" opacity="0.55"/>
        <path d="M 38 63.5 L 46.5 65 M 37 68.5 L 46.5 68 M 82 63.5 L 73.5 65 M 83 68.5 L 73.5 68" stroke="${furDark}" stroke-width="0.95" stroke-linecap="round" opacity="0.55"/>
      `;
    }
    if (id === "bear") {
      return `
        <ellipse cx="60" cy="66" rx="14.8" ry="11" fill="${muzzle}"/>
        <ellipse cx="60" cy="59.6" rx="4.8" ry="3.3" fill="${nose}"/>
        <circle cx="58.5" cy="58.8" r="1" fill="#ffffff" opacity="0.6"/>
      `;
    }
    if (id === "raccoon") {
      return `
        <path d="M 38 54 Q 44 46 56 50 Q 58 58 49 60 Q 40 60 38 54 Z" fill="${furDark}" opacity="0.84"/>
        <path d="M 82 54 Q 76 46 64 50 Q 62 58 71 60 Q 80 60 82 54 Z" fill="${furDark}" opacity="0.84"/>
        <path d="M 41 64 Q 60 55 79 64 Q 77 78 60 79.5 Q 43 78 41 64 Z" fill="${muzzle}"/>
        <ellipse cx="60" cy="60.5" rx="4.3" ry="3" fill="${nose}"/>
        <circle cx="58.7" cy="59.6" r="0.9" fill="#ffffff" opacity="0.65"/>
      `;
    }
    if (id === "shiba") {
      return `
        <path d="M 36 58 Q 48 56 60 61.5 Q 72 56 84 58 Q 82 77 60 79.5 Q 38 77 36 58 Z" fill="${muzzle}"/>
        <ellipse cx="49" cy="45" rx="3.4" ry="2.1" fill="${muzzle}" opacity="0.92"/>
        <ellipse cx="71" cy="45" rx="3.4" ry="2.1" fill="${muzzle}" opacity="0.92"/>
        <path d="M 55.8 60 Q 60 57.9 64.2 60 Q 62.2 63.7 60 64.2 Q 57.8 63.7 55.8 60 Z" fill="${nose}"/>
        <circle cx="58.8" cy="59.8" r="0.85" fill="#ffffff" opacity="0.65"/>
      `;
    }
    if (id === "bunny") {
      return `
        <ellipse cx="60" cy="66.8" rx="14.2" ry="10.2" fill="${muzzle}"/>
        <path d="M 56.6 60 Q 60 58.5 63.4 60 Q 61.7 63.4 60 63.8 Q 58.3 63.4 56.6 60 Z" fill="${nose}"/>
        <path d="M 41 64.5 L 47.5 65.5 M 40 68.5 L 47.5 68.5 M 79 64.5 L 72.5 65.5 M 80 68.5 L 72.5 68.5" stroke="${furDark}" stroke-width="0.9" stroke-linecap="round" opacity="0.5"/>
      `;
    }
    // Coastal Owl heart facial disc + crown feathers
    return `
      <path d="M 40 53 C 40 42 52 40 60 47 C 68 40 80 42 80 53 C 80 69 71 77 60 78.5 C 49 77 40 69 40 53 Z" fill="${muzzle}"/>
      <path d="M 55 34 Q 60 29 65 34 Q 60 36 55 34 Z" fill="${furLight}"/>
    `;
  }

  function buildMouthsSvg(species) {
    if (species.isBird) {
      return `
        <g class="rc-mouth rc-mouth-cheer rc-mouth-stoked">
          <path d="M 54.5 60 L 60 56 L 65.5 60 L 60 62.6 Z" fill="#f0b643" stroke="#7d5314" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 55.5 61.5 L 64.5 61.5 L 60 69.8 Z" fill="#c9464d" stroke="#7d5314" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 57.2 64.8 Q 60 67.2 62.8 64.8 L 60 68.6 Z" fill="#f0787f"/>
        </g>
        <g class="rc-mouth rc-mouth-happy rc-mouth-finished rc-mouth-chill">
          <path d="M 55 60 L 60 56.5 L 65 60 L 60 65.8 Z" fill="#f0b643" stroke="#7d5314" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 56.2 60.8 Q 60 63 63.8 60.8" fill="none" stroke="#7d5314" stroke-width="0.9" stroke-linecap="round"/>
        </g>
        <g class="rc-mouth rc-mouth-annoyed rc-mouth-frustrated">
          <path d="M 55 61 L 60 57.8 L 65 61 L 60 65.5 Z" fill="#e09f34" stroke="#66400e" stroke-width="1.1" stroke-linejoin="round"/>
          <line x1="55.8" y1="61.7" x2="64.2" y2="61.7" stroke="#5c380a" stroke-width="1.1" stroke-linecap="round"/>
        </g>
        <g class="rc-mouth rc-mouth-sad">
          <path d="M 55.5 61.5 L 60 59 L 64.5 61.5 L 60 66.8 Z" fill="#dca142" stroke="#6d4714" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 56.8 63.8 Q 60 61.7 63.2 63.8" fill="none" stroke="#5c380a" stroke-width="0.95" stroke-linecap="round"/>
        </g>
      `;
    }

    return `
      <g class="rc-mouth rc-mouth-cheer rc-mouth-stoked">
        <path d="M 51.5 66.5 Q 60 68.5 68.5 66.5 Q 68 76.5 60 77 Q 52 76.5 51.5 66.5 Z" fill="#8b2935" stroke="#3c1b1d" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M 54.8 73.2 Q 60 71 65.2 73.2 Q 63 76.2 60 76.4 Q 57 76.2 54.8 73.2 Z" fill="#ef7582"/>
      </g>
      <g class="rc-mouth rc-mouth-happy rc-mouth-finished">
        <path d="M 60 63.8 L 60 67.5" stroke="#3d241c" stroke-width="1.35" stroke-linecap="round"/>
        <path d="M 52 67.4 Q 56 72 60 67.6 Q 64 72 68 67.4" fill="none" stroke="#3d241c" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="rc-mouth rc-mouth-chill">
        <path d="M 60 63.8 L 60 67.3" stroke="#3d241c" stroke-width="1.3" stroke-linecap="round"/>
        <path d="M 53.8 68 Q 56.9 70.4 60 67.5 Q 63.1 70.4 66.2 68" fill="none" stroke="#3d241c" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="rc-mouth rc-mouth-annoyed">
        <path d="M 53.8 70.4 Q 60 67.8 66.2 70.6" fill="none" stroke="#3d241c" stroke-width="1.85" stroke-linecap="round"/>
      </g>
      <g class="rc-mouth rc-mouth-frustrated">
        <path d="M 52 71.2 Q 54.8 67.8 57.6 71.2 Q 60 73.8 62.4 71.2 Q 65.2 67.8 68 71.2" fill="none" stroke="#3d241c" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="rc-mouth rc-mouth-sad">
        <path d="M 53.4 72.6 Q 60 67 66.6 72.6" fill="none" stroke="#3d241c" stroke-width="1.9" stroke-linecap="round"/>
      </g>
    `;
  }

  /**
   * Back-layer frontal craft gear (sail / inflatable wing / parafoil canopy + bridle lines)
   * positioned cleanly around the critter portrait as they charge toward the camera.
   */
  function buildCraftBackSvg(discipline, accent, secondary) {
    const trim = secondary || "#ffffff";
    if (discipline === "Wingfoil") {
      // Frontal inflatable handheld wing arched overhead: thick curved leading-edge tube,
      // paneled ripstop canopy, translucent window, and central strut aiming down to hands.
      return `
        <g class="rc-craft-back rc-craft-wing">
          <path d="M 6 33 Q 60 2 114 33 L 106 43 Q 60 20 14 43 Z" fill="${accent}" fill-opacity="0.88" stroke="#10202b" stroke-width="1.2" stroke-linejoin="round"/>
          <path d="M 33 24 Q 60 13 87 24 L 82 32 Q 60 23 38 32 Z" fill="#d8f2ff" fill-opacity="0.34" stroke="rgba(255,255,255,0.45)" stroke-width="0.9"/>
          <path d="M 8 33 Q 60 3 112 33" fill="none" stroke="#18242e" stroke-width="5.2" stroke-linecap="round"/>
          <path d="M 9 32.5 Q 60 3.2 111 32.5" fill="none" stroke="${trim}" stroke-opacity="0.58" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M 60 16 L 60 31" stroke="#1a2732" stroke-width="4.2" stroke-linecap="round"/>
        </g>
      `;
    }
    if (discipline === "Parawing") {
      // Frontal soft-fabric multi-cell parawing canopy arched high overhead with cell ribs
      // and taut symmetrical bridle lines fanning around the head down to the control bar.
      return `
        <g class="rc-craft-back rc-craft-parawing">
          <path d="M 10 27 Q 60 1 110 27 Q 103 34 94 33 Q 60 17 26 33 Q 17 34 10 27 Z" fill="${accent}" fill-opacity="0.9" stroke="#14222c" stroke-width="1.15" stroke-linejoin="round"/>
          <path d="M 24 21 Q 60 9 96 21" fill="none" stroke="${trim}" stroke-opacity="0.55" stroke-width="1.3"/>
          <path d="M 26 23 L 28 31 M 38 17 L 39 27 M 50 13 L 50.5 23 M 60 12 L 60 22 M 70 13 L 69.5 23 M 82 17 L 81 27 M 94 23 L 92 31" stroke="#14222c" stroke-opacity="0.55" stroke-width="0.95" stroke-linecap="round"/>
          <!-- Symmetrical bridle line web angling cleanly outside the critter's head to the bar -->
          <g stroke="rgba(235,248,255,0.72)" stroke-width="0.85" fill="none">
            <path d="M 18 30 L 38 89 M 30 28 L 43 89 M 42 25 L 48 89"/>
            <path d="M 102 30 L 82 89 M 90 28 L 77 89 M 78 25 L 72 89"/>
          </g>
        </g>
      `;
    }
    if (discipline === "Formula") {
      // Massive deep-cambered Formula race sail: wide pro mast sleeve, bold color panels,
      // racing stripe, and 5 tight horizontal carbon racing battens charging forward.
      return `
        <g class="rc-craft-back rc-craft-sail">
          <path d="M -4 -2 L 42 -2 Q 32 48 25 110 L -4 110 Z" fill="${accent}" fill-opacity="0.82"/>
          <path d="M -4 36 L 34 28 L 31 58 L -4 62 Z" fill="${trim}" fill-opacity="0.28"/>
          <path d="M 39 -2 Q 30 48 24 110" fill="none" stroke="#141e27" stroke-width="5.6" stroke-linecap="round"/>
          <path d="M 38.5 -2 Q 29.5 48 23.5 110" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="1.4"/>
          <g stroke="#182530" stroke-width="1.35" stroke-opacity="0.72">
            <line x1="-2" y1="14" x2="36" y2="10"/>
            <line x1="-2" y1="32" x2="34" y2="27"/>
            <line x1="-2" y1="50" x2="31" y2="45"/>
            <line x1="-2" y1="68" x2="29" y2="63"/>
            <line x1="-2" y1="86" x2="27" y2="82"/>
          </g>
        </g>
      `;
    }
    if (discipline === "Windfoil") {
      // High-aspect Windfoil race sail (iQFoil style): sleek dark mast sleeve, deep foot,
      // crisp monofilm window, and diagonal foil racing battens.
      return `
        <g class="rc-craft-back rc-craft-sail">
          <path d="M -4 -2 L 35 -2 Q 28 46 23 106 L -4 106 Z" fill="${accent}" fill-opacity="0.76"/>
          <path d="M -2 34 L 29 29 L 26 60 L -2 63 Z" fill="#e6f7ff" fill-opacity="0.26"/>
          <path d="M 33 -2 Q 26 46 21 106" fill="none" stroke="#15202a" stroke-width="4.4" stroke-linecap="round"/>
          <g stroke="#1b2a36" stroke-width="1.2" stroke-opacity="0.65">
            <line x1="-2" y1="18" x2="30" y2="14"/>
            <line x1="-2" y1="40" x2="28" y2="35"/>
            <line x1="-2" y1="62" x2="25" y2="57"/>
            <line x1="-2" y1="84" x2="23" y2="80"/>
          </g>
        </g>
      `;
    }
    // Classic fin Windsurf freeride/slalom sail: clean curved mast, vibrant panel + clear window
    return `
      <g class="rc-craft-back rc-craft-sail">
        <path d="M -4 -2 L 31 -2 Q 24 48 19 108 L -4 108 Z" fill="${accent}" fill-opacity="0.7"/>
        <path d="M -2 38 L 24 34 L 21 66 L -2 68 Z" fill="#e8f8ff" fill-opacity="0.28"/>
        <path d="M 29 -2 Q 22 48 18 108" fill="none" stroke="#1b2833" stroke-width="3.6" stroke-linecap="round"/>
        <g stroke="#203240" stroke-width="1.15" stroke-opacity="0.6">
          <line x1="-2" y1="22" x2="25" y2="18"/>
          <line x1="-2" y1="48" x2="22" y2="45"/>
          <line x1="-2" y1="74" x2="20" y2="71"/>
        </g>
      </g>
    `;
  }

  /**
   * Frontal oncoming board & hydrofoil (bottom of frame) + hands/paws gripping the
   * discipline's boom, wing handles, or parawing control bar.
   */
  function buildCraftFrontSvg(discipline, accent, secondary, species) {
    const deckStripe = secondary || accent;
    const isFoil = isFoilDiscipline(discipline);

    // 1. Oncoming board nose (and hydrofoil mast for foil crafts)
    let boardSvg = "";
    if (isFoil) {
      // Compact rounded foil-board nose riding elevated above the water on a carbon hydrofoil mast
      boardSvg = `
        <g class="rc-foil-assembly">
          <!-- Shadow on lake surface below flying foil board -->
          <ellipse class="rc-foil-shadow" cx="60" cy="126" rx="28" ry="4" fill="#061924" opacity="0.46"/>
          <!-- Vertical carbon hydrofoil mast slicing into water + rooster-tail wake -->
          <path d="M 57.8 112 L 62.2 112 L 61.5 133 L 58.5 133 Z" fill="#18242e" stroke="#0b1319" stroke-width="0.9"/>
          <path d="M 59.8 113 L 60.4 132" stroke="rgba(255,255,255,0.28)" stroke-width="0.7"/>
          <path d="M 48 127 Q 56 123 60 125 Q 64 123 72 127" fill="none" stroke="rgba(225,248,255,0.78)" stroke-width="1.6" stroke-linecap="round"/>
          <!-- Compact rounded foil board bow hovering above water -->
          <path d="M 28 110 Q 60 100 92 110 Q 94 115 88 117 Q 60 113 32 117 Q 26 115 28 110 Z" fill="#f1f6f9" stroke="#182834" stroke-width="1.25"/>
          <path d="M 38 111 Q 60 105 82 111" fill="none" stroke="${deckStripe}" stroke-width="2.2" stroke-linecap="round"/>
        </g>
      `;
    } else if (discipline === "Formula") {
      // Extra-wide flat high-volume Formula board nose planing hard on water with wide bow spray
      boardSvg = `
        <g class="rc-board-hull">
          <path d="M 10 118 Q 60 105 110 118 L 112 126 Q 60 120 8 126 Z" fill="#f4f8fa" stroke="#162530" stroke-width="1.3"/>
          <path d="M 20 118 Q 60 110 100 118" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linecap="round"/>
          ${secondary ? `<path d="M 34 119 Q 60 114 86 119" fill="none" stroke="${secondary}" stroke-width="1.8" stroke-linecap="round"/>` : ""}
          <!-- Wide twin bow-spray plumes -->
          <path d="M 6 123 Q 16 118 25 123 M 95 123 Q 104 118 114 123" fill="none" stroke="rgba(232,250,255,0.85)" stroke-width="1.8" stroke-linecap="round"/>
          <path d="M 24 126 Q 60 122 96 126" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.4" stroke-linecap="round"/>
        </g>
      `;
    } else {
      // Classic pointed Windsurf board nose slicing through water with twin V-wake foam
      boardSvg = `
        <g class="rc-board-hull">
          <path d="M 24 119 Q 60 103 96 119 Q 95 125 89 126 Q 60 119 31 126 Q 25 125 24 119 Z" fill="#eef4f7" stroke="#162632" stroke-width="1.3"/>
          <path d="M 38 117 Q 60 109 82 117" fill="none" stroke="${deckStripe}" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M 16 124 Q 26 118 35 124 M 85 124 Q 94 118 104 124" fill="none" stroke="rgba(230,249,255,0.82)" stroke-width="1.7" stroke-linecap="round"/>
        </g>
      `;
    }

    // 2. Controls & paws (boom, wing handles, or parawing bar)
    let gripSvg = "";
    if (discipline === "Wingfoil") {
      // Raised arms gripping a sleek wing boom/strut handle bar in front of shoulders
      gripSvg = `
        <g class="rc-craft-grip">
          <path d="M 35 94 Q 30 84 37 78" fill="none" stroke="#1b2630" stroke-width="5.8" stroke-linecap="round"/>
          <path class="rc-right-grip-arm" d="M 85 94 Q 90 84 83 78" fill="none" stroke="#1b2630" stroke-width="5.8" stroke-linecap="round"/>
          <path d="M 35 78 Q 60 74 85 78" fill="none" stroke="#0f1820" stroke-width="2.6" stroke-linecap="round"/>
          <circle cx="37" cy="78" r="4.6" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.1"/>
          <circle class="rc-right-grip-paw" cx="83" cy="78" r="4.6" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.1"/>
        </g>
      `;
    } else if (discipline === "Parawing") {
      // Short compact horizontal parawing control bar held cleanly in front of chest
      gripSvg = `
        <g class="rc-craft-grip">
          <path d="M 34 96 Q 38 91 44 89" fill="none" stroke="#1b2630" stroke-width="5.6" stroke-linecap="round"/>
          <path class="rc-right-grip-arm" d="M 86 96 Q 82 91 76 89" fill="none" stroke="#1b2630" stroke-width="5.6" stroke-linecap="round"/>
          <line x1="37" y1="89" x2="83" y2="89" stroke="#101a22" stroke-width="3.4" stroke-linecap="round"/>
          <line x1="41" y1="89" x2="79" y2="89" stroke="${accent}" stroke-width="1.3" stroke-linecap="round" opacity="0.85"/>
          <circle cx="44" cy="89" r="4.5" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.1"/>
          <circle class="rc-right-grip-paw" cx="76" cy="89" r="4.5" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.1"/>
        </g>
      `;
    } else {
      // Windsurf / Windfoil / Formula curved wishbone boom extending from the mast across chest
      const mastX = discipline === "Formula" ? 26 : discipline === "Windfoil" ? 23 : 20;
      gripSvg = `
        <g class="rc-craft-grip">
          <path d="M ${mastX} 86 Q 56 82 86 89" fill="none" stroke="#0d161d" stroke-width="3.8" stroke-linecap="round"/>
          <path d="M ${mastX + 2} 85.4 Q 56 81.8 84 88.2" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="0.9" stroke-linecap="round"/>
          <circle cx="${mastX}" cy="86" r="3" fill="#2c3e4c" stroke="#0c141b" stroke-width="1"/>
          <circle cx="45" cy="85.2" r="4.6" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.1"/>
          <circle class="rc-right-grip-paw" cx="74" cy="87.2" r="4.6" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.1"/>
        </g>
      `;
    }

    return `${boardSvg}${gripSvg}`;
  }

  function buildCritterPortraitSvg(track, species) {
    const safeKey = String(track.name || "racer").replace(/[^a-zA-Z0-9_-]/g, "_") + "_" + track.order;
    const ids = {
      clip: `rc-clip-${safeKey}`,
      sky: `rc-sky-${safeKey}`,
      water: `rc-water-${safeKey}`,
      fur: `rc-fur-${safeKey}`,
    };
    const accent = track.color || "#68d0aa";
    const secondary = track.secondaryColor || null;
    const vestTrim = secondary || "#12212a";
    const eyelidFill = species.id === "raccoon" ? species.furDark : species.isBird ? species.muzzle : species.furMid;

    const leftEyeX = 60 - species.eyeSpread;
    const rightEyeX = 60 + species.eyeSpread;
    const leftCheekX = 60 - species.cheekX;
    const rightCheekX = 60 + species.cheekX;

    return `
      <svg class="rc-svg" viewBox="0 0 120 132" role="img" aria-hidden="true">
        <defs>
          <clipPath id="${ids.clip}">
            <rect x="0" y="0" width="120" height="132" rx="7"/>
          </clipPath>
          <linearGradient id="${ids.sky}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#195282"/>
            <stop offset="66%" stop-color="#458cc0"/>
            <stop offset="100%" stop-color="#a7d7ec"/>
          </linearGradient>
          <linearGradient id="${ids.water}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1c617f"/>
            <stop offset="100%" stop-color="#0b2b3d"/>
          </linearGradient>
          <radialGradient id="${ids.fur}" cx="46%" cy="34%" r="60%">
            <stop offset="0%" stop-color="${species.furLight}"/>
            <stop offset="68%" stop-color="${species.furMid}"/>
            <stop offset="100%" stop-color="${species.furDark}"/>
          </radialGradient>
        </defs>

        <g clip-path="url(#${ids.clip})">
          <!-- Lake Washington sky, Mercer Island hills, and seamlessly looping water waves (exact 40 px period) -->
          <rect x="0" y="0" width="120" height="132" fill="url(#${ids.sky})"/>
          <g class="rc-horizon">
            <path d="M -10 82 Q 20 70 46 77 Q 74 65 100 75 Q 114 71 130 79 L 130 90 L -10 90 Z" fill="#274c43" opacity="0.72"/>
            <rect x="-10" y="82" width="140" height="58" fill="url(#${ids.water})"/>
            <g class="rc-waves">
              <path d="M -40 90 Q -30 87 -20 90 T 0 90 T 20 90 T 40 90 T 60 90 T 80 90 T 100 90 T 120 90 T 140 90 T 160 90" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.35"/>
              <path d="M -30 102 Q -20 99 -10 102 T 10 102 T 30 102 T 50 102 T 70 102 T 90 102 T 110 102 T 130 102 T 150 102 T 170 102" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
              <path d="M -40 116 Q -30 113 -20 116 T 0 116 T 20 116 T 40 116 T 60 116 T 80 116 T 100 116 T 120 116 T 140 116 T 160 116" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.1"/>
            </g>
          </g>

          <!-- Animated oncoming craft + critter rig (continuous water glide on .rc-rig; foil lift + reactions decoupled inside) -->
          <g class="rc-rig">
            <g class="rc-foil-lift">
              <!-- Back craft layer: discipline-specific sail, inflatable wing, or parawing canopy + bridles -->
              ${buildCraftBackSvg(track.discipline, accent, secondary)}

              <g class="rc-react-motion">
                <!-- Wetsuit torso + track-colored PFD vest -->
                <path d="M 27 115 Q 31 87 48 82 L 72 82 Q 89 87 93 115 Z" fill="#1b2630" stroke="#0c141b" stroke-width="1.4"/>
                <path d="M 38 114 L 42 84 L 53 83 L 54 114 Z" fill="${accent}" opacity="0.95" stroke="#0c141b" stroke-width="1.1"/>
                <path d="M 82 114 L 78 84 L 67 83 L 66 114 Z" fill="${accent}" opacity="0.95" stroke="#0c141b" stroke-width="1.1"/>
                ${secondary ? `<path d="M 42 84 L 53 83 L 53.5 89.5 L 41.3 90.8 Z M 78 84 L 67 83 L 66.5 89.5 L 78.7 90.8 Z" fill="${secondary}" opacity="0.92"/>` : ""}
                <rect x="50" y="95" width="20" height="4.5" rx="1.8" fill="#0f1820" stroke="${vestTrim}" stroke-width="0.9"/>
                <rect x="57" y="94.2" width="6" height="6" rx="1.1" fill="#3a4f60"/>

                <!-- Celebratory raised paw/wing (smoothly fades & waves during cheer) -->
                <g class="rc-cheer-paw">
                  <path d="M 86 96 Q 100 84 99 68" fill="none" stroke="#1b2630" stroke-width="6.4" stroke-linecap="round"/>
                  <circle cx="99" cy="66" r="5.6" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.15"/>
                  <circle cx="98.6" cy="66.5" r="2.4" fill="${species.innerEar}" opacity="0.78"/>
                </g>

                <!-- Varied Animal-Crossing critter head -->
                <g class="rc-head">
                  ${buildEarsSvg(species)}
                  <path d="${species.headPath}" fill="url(#${ids.fur})" stroke="${species.furDark}" stroke-width="1.3" stroke-linejoin="round"/>
                  <ellipse cx="56" cy="36.5" rx="10" ry="3.5" fill="#ffffff" opacity="0.14"/>

                  ${buildFaceMarkingsSvg(species)}

                  <!-- Rosy cheeks -->
                  <g class="rc-cheeks">
                    <ellipse cx="${leftCheekX}" cy="${species.cheekY}" rx="5.2" ry="3.1" fill="${species.cheek}"/>
                    <ellipse cx="${rightCheekX}" cy="${species.cheekY}" rx="5.2" ry="3.1" fill="${species.cheek}"/>
                  </g>

                  <!-- Expressive species-proportioned eyes + joyful arcs + watery sad rim + blinking lids -->
                  <g class="rc-eyes">
                    <g class="rc-eye rc-eye-left">
                      <ellipse class="rc-eye-ball" cx="${leftEyeX}" cy="53" rx="${species.eyeRx}" ry="${species.eyeRy}" fill="#182028"/>
                      <circle class="rc-eye-glint" cx="${leftEyeX + 1.4}" cy="51.2" r="1.5" fill="#ffffff"/>
                      <circle class="rc-eye-glint" cx="${leftEyeX - 1.1}" cy="54.7" r="0.72" fill="#ffffff" opacity="0.7"/>
                      <path class="rc-eye-sad-shine" d="M ${leftEyeX - 2.8} 56 Q ${leftEyeX} 58 ${leftEyeX + 2.8} 56" fill="none" stroke="#9be5ff" stroke-width="1.45" stroke-linecap="round"/>
                      <path class="rc-eye-arc" d="M ${leftEyeX - 4.8} 54.4 Q ${leftEyeX} 48.4 ${leftEyeX + 4.8} 54.4" fill="none" stroke="#1e1714" stroke-width="2.3" stroke-linecap="round"/>
                      <rect class="rc-eyelid" x="${leftEyeX - species.eyeRx - 0.8}" y="${53 - species.eyeRy - 0.8}" width="${species.eyeRx * 2 + 1.6}" height="${species.eyeRy * 2 + 1.6}" rx="4.5" fill="${eyelidFill}"/>
                    </g>
                    <g class="rc-eye rc-eye-right">
                      <ellipse class="rc-eye-ball" cx="${rightEyeX}" cy="53" rx="${species.eyeRx}" ry="${species.eyeRy}" fill="#182028"/>
                      <circle class="rc-eye-glint" cx="${rightEyeX + 1.4}" cy="51.2" r="1.5" fill="#ffffff"/>
                      <circle class="rc-eye-glint" cx="${rightEyeX - 1.1}" cy="54.7" r="0.72" fill="#ffffff" opacity="0.7"/>
                      <path class="rc-eye-sad-shine" d="M ${rightEyeX - 2.8} 56 Q ${rightEyeX} 58 ${rightEyeX + 2.8} 56" fill="none" stroke="#9be5ff" stroke-width="1.45" stroke-linecap="round"/>
                      <path class="rc-eye-arc" d="M ${rightEyeX - 4.8} 54.4 Q ${rightEyeX} 48.4 ${rightEyeX + 4.8} 54.4" fill="none" stroke="#1e1714" stroke-width="2.3" stroke-linecap="round"/>
                      <rect class="rc-eyelid" x="${rightEyeX - species.eyeRx - 0.8}" y="${53 - species.eyeRy - 0.8}" width="${species.eyeRx * 2 + 1.6}" height="${species.eyeRy * 2 + 1.6}" rx="4.5" fill="${eyelidFill}"/>
                    </g>
                  </g>

                  <!-- Expressive eyebrows -->
                  <path class="rc-brow rc-brow-left" d="M ${leftEyeX - 5.2} 45.2 Q ${leftEyeX} 43.3 ${leftEyeX + 5} 44.9" fill="none" stroke="${species.furDark}" stroke-width="2.1" stroke-linecap="round"/>
                  <path class="rc-brow rc-brow-right" d="M ${rightEyeX - 5} 44.9 Q ${rightEyeX} 43.3 ${rightEyeX + 5.2} 45.2" fill="none" stroke="${species.furDark}" stroke-width="2.1" stroke-linecap="round"/>

                  ${buildMouthsSvg(species)}

                  <!-- Animated teardrop on sad reaction -->
                  <g class="rc-tear">
                    <path d="M ${leftEyeX - 5} 57 Q ${leftEyeX - 2.6} 61 ${leftEyeX - 5} 63 Q ${leftEyeX - 7.4} 61 ${leftEyeX - 5} 57 Z" fill="#8ee6ff" stroke="#1b6787" stroke-width="0.7"/>
                  </g>
                </g>

                <!-- Front craft layer: oncoming board/hydrofoil + paws gripping boom/bar/handles -->
                ${buildCraftFrontSvg(track.discipline, accent, secondary, species)}
              </g>
            </g>
          </g>

          <!-- Smoothly faded Animal-Crossing emote overlays -->
          <g class="rc-fx rc-fx-cheer">
            <path class="rc-sparkle rc-sparkle-1" d="M 20 26 L 22 20 L 24 26 L 30 28 L 24 30 L 22 36 L 20 30 L 14 28 Z" fill="#ffe169" stroke="#9c6b00" stroke-width="0.6"/>
            <path class="rc-sparkle rc-sparkle-2" d="M 98 22 L 99.6 17 L 101.2 22 L 106 23.6 L 101.2 25.2 L 99.6 30 L 98 25.2 L 93 23.6 Z" fill="#7cf2c2" stroke="#156b4d" stroke-width="0.6"/>
            <circle class="rc-sparkle rc-sparkle-3" cx="25" cy="46" r="2.4" fill="#ff94b8"/>
            <circle class="rc-sparkle rc-sparkle-2" cx="95" cy="44" r="2.2" fill="#ffe169"/>
            <path class="rc-sparkle rc-sparkle-1" d="M 60 12 L 61.3 8 L 62.6 12 L 66.5 13.3 L 62.6 14.6 L 61.3 18.5 L 60 14.6 L 56 13.3 Z" fill="#ffffff"/>
          </g>

          <g class="rc-fx rc-fx-frustrated">
            <g class="rc-puff-mark">
              <path d="M 94 21 Q 98 23 96 27 M 103 20 Q 100 23 102 27 M 94 30 Q 98 28 101 31" fill="none" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
            </g>
            <g class="rc-steam-puff">
              <circle cx="19" cy="40" r="4.1" fill="rgba(255,255,255,0.84)"/>
              <circle cx="24" cy="36.5" r="3.1" fill="rgba(255,255,255,0.74)"/>
              <circle cx="15" cy="36" r="2.6" fill="rgba(255,255,255,0.68)"/>
            </g>
          </g>

          <g class="rc-fx rc-fx-sad">
            <g class="rc-gloom-cloud">
              <path d="M 43 22 Q 43 16 49 16 Q 52 10 60 11 Q 67 10 70 16 Q 76 16 76 22 Q 76 26 71 26 L 48 26 Q 43 26 43 22 Z" fill="#6b8096" stroke="#2c3d4f" stroke-width="1"/>
              <path class="rc-raindrop" d="M 52 29 L 50.5 34 M 60 28 L 58.5 33 M 68 29 L 66.5 34" stroke="#8fd8ff" stroke-width="1.5" stroke-linecap="round"/>
            </g>
          </g>

          <!-- High-speed sea spray & wind streaks -->
          <g class="rc-spray" style="opacity:0">
            <line x1="10" y1="22" x2="32" y2="17" stroke="rgba(255,255,255,0.62)" stroke-width="1.25" stroke-linecap="round"/>
            <line x1="88" y1="30" x2="112" y2="24" stroke="rgba(255,255,255,0.5)" stroke-width="1.1" stroke-linecap="round"/>
            <circle cx="20" cy="96" r="1.7" fill="rgba(210,246,255,0.84)"/>
            <circle cx="100" cy="92" r="1.5" fill="rgba(255,255,255,0.78)"/>
            <circle cx="105" cy="112" r="2" fill="rgba(210,246,255,0.76)"/>
          </g>

          <!-- KSP-style cockpit cam vignette & corner reticle ticks -->
          <rect x="0" y="0" width="120" height="132" rx="7" fill="none" stroke="rgba(0,0,0,0.42)" stroke-width="6"/>
          <path d="M 6 14 L 6 6 L 14 6 M 106 6 L 114 6 L 114 14" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.1"/>
        </g>
      </svg>
    `;
  }

  /**
   * Select up to `maxCards` visible racers for the dock: user-pinned racers first,
   * then filled by current ranking order so lead battles and overtakes stay in view.
   */
  function selectDockEntries(rankedEntries, pinnedNames, maxCards) {
    if (!rankedEntries || rankedEntries.length === 0 || maxCards <= 0) return [];
    const selected = [];
    const seen = new Set();
    if (pinnedNames && pinnedNames.size > 0) {
      for (const entry of rankedEntries) {
        if (selected.length >= maxCards) break;
        if (pinnedNames.has(entry.name)) {
          selected.push(entry);
          seen.add(entry.name);
        }
      }
    }
    for (const entry of rankedEntries) {
      if (selected.length >= maxCards) break;
      if (!seen.has(entry.name)) {
        selected.push(entry);
        seen.add(entry.name);
      }
    }
    return selected;
  }

  function applyPhaseSafePlaybackRate(el, rate) {
    if (!el || typeof el.getAnimations !== "function") return;
    const anims = el.getAnimations();
    for (let i = 0; i < anims.length; i += 1) {
      if (Math.abs(anims[i].playbackRate - rate) >= 0.08) {
        anims[i].playbackRate = rate;
      }
    }
  }

  function prefersReducedMotion() {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  }

  /**
   * Zero-churn DOM renderer for the KSP-style Winduro Racer Cam dock with smooth FLIP card shifting.
   */
  function createRacerCamDock(containerEl) {
    const cardsByKey = new Map();
    let lastTelemetryBucket = -1;

    function clear() {
      if (!containerEl) return;
      containerEl.hidden = true;
      if (containerEl.childElementCount > 0) {
        containerEl.replaceChildren();
        cardsByKey.clear();
      }
    }

    function render(
      entries,
      {
        enabled = false,
        nowMs = 0,
        forceTelemetry = false,
        animateShift = true,
        dotBackgroundFn,
        dotBorderFn,
        onTogglePin,
      } = {},
    ) {
      if (!containerEl) return;
      if (!enabled || !entries || entries.length === 0) {
        clear();
        return;
      }

      const wasPopulated = !containerEl.hidden && containerEl.childElementCount > 0;
      containerEl.hidden = false;

      // Capture existing card screen X positions BEFORE any DOM mutations for smooth FLIP glide.
      const shouldAnimateFlip = animateShift && wasPopulated && !prefersReducedMotion();
      const prevLeftByCard = new Map();
      if (shouldAnimateFlip) {
        for (const child of containerEl.children) {
          if (typeof child.getBoundingClientRect === "function") {
            prevLeftByCard.set(child, child.getBoundingClientRect().left);
          }
        }
      }

      const desiredKeys = new Set(entries.map((e) => e.key));
      for (const [key, card] of cardsByKey.entries()) {
        if (!desiredKeys.has(key)) {
          card._shiftAnim?.cancel();
          card.remove();
          cardsByKey.delete(key);
        }
      }

      const telemetryBucket = Math.floor(nowMs / 250);
      const refreshTelemetry = telemetryBucket !== lastTelemetryBucket;
      if (refreshTelemetry) lastTelemetryBucket = telemetryBucket;

      const orderedNodes = [];
      for (const item of entries) {
        let card = cardsByKey.get(item.key);
        if (!card) {
          const species = getSpeciesForRacer(item.speciesKey || item.name);
          card = document.createElement("div");
          card.className = "racer-cam-card";
          card.dataset.racerKey = item.key;
          card.dataset.racerName = item.name;
          card.dataset.species = species.id;
          card.dataset.discipline = item.track.discipline;
          card.setAttribute("role", "button");
          card.tabIndex = 0;
          card.innerHTML = `
            <div class="racer-cam-frame">
              ${buildCritterPortraitSvg(item.track, species)}
              <span class="rc-reaction-pill" hidden></span>
              <span class="rc-telemetry"></span>
            </div>
            <div class="racer-cam-nameplate">
              <span class="participant-color-dot racer-cam-dot"></span>
              <span class="racer-cam-name"></span>
            </div>
          `;
          const dot = card.querySelector(".racer-cam-dot");
          dot.style.background = dotBackgroundFn ? dotBackgroundFn(item.track) : item.track.color;
          dot.style.borderColor = dotBorderFn ? dotBorderFn(item.track) : "#ffffff";
          card.querySelector(".racer-cam-name").textContent = item.name;
          card._speciesLabel = species.label;
          card._discipline = item.track.discipline;
          card._reactionPill = card.querySelector(".rc-reaction-pill");
          card._telemetry = card.querySelector(".rc-telemetry");
          card._spray = card.querySelector(".rc-spray");
          card._waves = card.querySelector(".rc-waves");
          card._rig = card.querySelector(".rc-rig");
          card._shiftAnim = null;
          card._lastMood = "";
          card._lastFoiling = "";
          card._lastReaction = "";
          card._lastReactionVariant = "";
          card._lastReactionLabel = "";
          card._lastTelemetry = "";
          card._lastStatusSig = "";
          card._lastRate = 1;
          card._lastSpray = "";
          card._lastPinned = null;
          if (typeof onTogglePin === "function") {
            card.addEventListener("click", () => onTogglePin(card.dataset.racerName));
            card.addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onTogglePin(card.dataset.racerName);
              }
            });
          }
          cardsByKey.set(item.key, card);
        }

        const isPinned = Boolean(item.pinned);
        if (card._lastPinned !== isPinned) {
          card._lastPinned = isPinned;
          card.dataset.pinned = isPinned ? "true" : "false";
          card.setAttribute("aria-pressed", String(isPinned));
          card.title = `${item.name} (${card._speciesLabel} · ${card._discipline}) — ${isPinned ? "Pinned to Racer Cam (click to unpin)" : "Click to pin to Racer Cam"}`;
        }

        const camState = computeBaseCamState({
          speedKt: item.speedKt,
          discipline: item.track.discipline,
          started: item.started,
          finished: item.finished,
          didNotFinish: item.didNotFinish,
          reaction: item.reaction,
        });

        if (card._lastMood !== camState.displayMood) {
          card._lastMood = camState.displayMood;
          card.dataset.mood = camState.displayMood;
        }

        const foilingVal = camState.isFoiling ? "true" : "false";
        if (card._lastFoiling !== foilingVal) {
          card._lastFoiling = foilingVal;
          card.dataset.foiling = foilingVal;
        }

        const rxType = item.reaction ? item.reaction.type : "";
        const rxVariant = item.reaction ? item.reaction.variant : "";
        const rxLabel = item.reaction ? item.reaction.label : "";
        if (card._lastReaction !== rxType || card._lastReactionVariant !== rxVariant) {
          card._lastReaction = rxType;
          card._lastReactionVariant = rxVariant;
          if (rxType) {
            card.dataset.reaction = rxType;
            card.dataset.reactionVariant = rxVariant;
          } else {
            delete card.dataset.reaction;
            delete card.dataset.reactionVariant;
          }
        }
        if (card._lastReactionLabel !== rxLabel) {
          card._lastReactionLabel = rxLabel;
          card._reactionPill.hidden = !rxLabel;
          card._reactionPill.textContent = rxLabel;
        }

        // Adjust continuous water & bobbing speed via playbackRate (zero phase jumps!).
        if (Math.abs(card._lastRate - camState.motionRate) >= 0.12) {
          card._lastRate = camState.motionRate;
          applyPhaseSafePlaybackRate(card._waves, camState.motionRate);
          applyPhaseSafePlaybackRate(card._rig, 0.78 + (camState.motionRate - 0.72) * 0.45);
        }

        const sprayVal = String(camState.sprayOpacity);
        if (card._lastSpray !== sprayVal) {
          card._lastSpray = sprayVal;
          card._spray.style.opacity = sprayVal;
          card.dataset.spraying = camState.sprayOpacity > 0 ? "true" : "false";
        }

        const statusSig = `${item.rank ?? ""}|${item.started ? 1 : 0}|${item.finished ? 1 : 0}|${item.didNotFinish ? 1 : 0}`;
        const statusChanged = card._lastStatusSig !== statusSig;
        if (statusChanged) card._lastStatusSig = statusSig;

        if (forceTelemetry || refreshTelemetry || statusChanged || !card._lastTelemetry) {
          const rankPart = Number.isFinite(item.rank) ? `#${item.rank}` : "";
          let telText = "";
          if (item.didNotFinish) {
            telText = rankPart ? `${rankPart} · DNF` : "DNF";
          } else if (item.finished) {
            telText = rankPart ? `${rankPart} · Fin` : "Finish";
          } else if (item.started) {
            const ktText = `${Math.round(camState.speedKt)}kt`;
            telText = rankPart ? `${rankPart} · ${ktText}` : ktText;
          } else {
            telText = rankPart ? `${rankPart} · Ready` : "Ready";
          }
          if (card._lastTelemetry !== telText) {
            card._lastTelemetry = telText;
            card._telemetry.textContent = telText;
          }
        }

        orderedNodes.push(card);
      }

      let orderChanged = containerEl.childElementCount !== orderedNodes.length;
      if (!orderChanged) {
        for (let i = 0; i < orderedNodes.length; i += 1) {
          if (containerEl.children[i] !== orderedNodes[i]) {
            orderChanged = true;
            break;
          }
        }
      }

      if (orderChanged) {
        containerEl.replaceChildren(...orderedNodes);
        if (shouldAnimateFlip) {
          for (const card of orderedNodes) {
            if (typeof card.animate !== "function" || typeof card.getBoundingClientRect !== "function") continue;
            card._shiftAnim?.cancel();
            const prevLeft = prevLeftByCard.get(card);
            if (prevLeft !== undefined) {
              const nextLeft = card.getBoundingClientRect().left;
              const dx = prevLeft - nextLeft;
              if (Math.abs(dx) >= 1) {
                const movingUp = dx > 0;
                card.style.zIndex = movingUp ? "2" : "1";
                const anim = card.animate(
                  movingUp
                    ? [
                        { transform: `translate3d(${dx}px, 0px, 0) scale(1)` },
                        { transform: `translate3d(${(dx * 0.45).toFixed(1)}px, -7px, 0) scale(1.035)`, offset: 0.48 },
                        { transform: "translate3d(0px, 0px, 0) scale(1)" },
                      ]
                    : [
                        { transform: `translate3d(${dx}px, 0px, 0) scale(1)` },
                        { transform: `translate3d(${(dx * 0.45).toFixed(1)}px, 2px, 0) scale(0.98)`, offset: 0.48 },
                        { transform: "translate3d(0px, 0px, 0) scale(1)" },
                      ],
                  { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
                );
                card._shiftAnim = anim;
                anim.onfinish = () => {
                  card.style.zIndex = "";
                  if (card._shiftAnim === anim) card._shiftAnim = null;
                };
                anim.oncancel = () => {
                  card.style.zIndex = "";
                  if (card._shiftAnim === anim) card._shiftAnim = null;
                };
              }
            } else {
              // Newly entering card slides & fades smoothly into place in front of retreating cards.
              card.style.zIndex = "2";
              const anim = card.animate(
                [
                  { opacity: 0.35, transform: "translate3d(16px, 5px, 0) scale(0.95)" },
                  { opacity: 1, transform: "translate3d(0px, 0px, 0) scale(1)" },
                ],
                { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
              );
              card._shiftAnim = anim;
              anim.onfinish = () => {
                card.style.zIndex = "";
                if (card._shiftAnim === anim) card._shiftAnim = null;
              };
              anim.oncancel = () => {
                card.style.zIndex = "";
                if (card._shiftAnim === anim) card._shiftAnim = null;
              };
            }
          }
        }
      }
    }

    return { render, clear };
  }

  const api = {
    SPECIES_LIST,
    SPEED_THRESHOLDS,
    REACTION_CONFIG,
    SLOT_SHIFT_CONFIG,
    getSpeciesForRacer,
    computeTrackSpeedKnots,
    computeBaseCamState,
    createDockOrderController,
    createRankReactionTracker,
    selectDockEntries,
    createRacerCamDock,
    buildCritterPortraitSvg,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (globalScope) {
    globalScope.WinduroRacerCam = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
