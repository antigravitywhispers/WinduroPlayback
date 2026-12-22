/**
 * Winduro Racer Cam: Kerbal Space Program-inspired cockpit portrait dock with
 * cozy, gender-neutral, Animal-Crossing-esque Pacific Northwest (PNW) critters
 * in dynamic side-on sailing views of their exact Winduro craft.
 *
 * Features:
 * - 8 PNW critter species with distinct head silhouettes, ears, cheek shapes, and markings.
 * - Authentic side-on sailing views for all 5 Winduro disciplines (Windsurf, Windfoil,
 *   Wingfoil, Parawing, Formula), including dynamic hydrofoil lift above the water.
 * - Phase-safe smooth animations (fixed CSS keyframe periods + playbackRate scaling,
 *   seamless 40 px wave loop rushing past the craft, decoupled reaction motion layers).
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

  const RACER_CAM_COUNT_LIMITS = Object.freeze({
    min: 1,
    max: 8,
    defaultDesktop: 4,
    defaultMobile: 3,
  });

  function clampRacerCamCount(value, fallback = RACER_CAM_COUNT_LIMITS.defaultDesktop) {
    const parsed = Number.parseInt(String(value ?? ""), 10);
    if (!Number.isFinite(parsed)) {
      return Math.max(RACER_CAM_COUNT_LIMITS.min, Math.min(RACER_CAM_COUNT_LIMITS.max, fallback));
    }
    return Math.max(RACER_CAM_COUNT_LIMITS.min, Math.min(RACER_CAM_COUNT_LIMITS.max, parsed));
  }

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
   * Side-on sailing stance & craft geometry per discipline (sailing left -> right across the card).
   * Returns: head anchor (`hx, hy, hs`), cheer arm origin, and back/front craft + body SVG layers.
   */
  function buildSideOnCraftScene(discipline, accent, secondary, species) {
    const trim = secondary || "#ffffff";
    const furMid = species.furMid;
    const furDark = species.furDark;
    const innerEar = species.innerEar;

    if (discipline === "Windfoil") {
      // Side-on Windfoil (inspired by iQFoil side action): rider hiked back on left,
      // nose-up foil board flying above lake on angled carbon hydrofoil mast, swept-back
      // foil race sail with clear monofilm window, battens, curved boom, and harness lines.
      return {
        hx: 34,
        hy: 42,
        hs: 0.72,
        fxX: 34,
        fxY: 36,
        cheerPawSvg: `
          <g class="rc-cheer-paw" style="transform-origin: 36px 56px">
            <path d="M 36 56 Q 23 43 21 29" fill="none" stroke="#18232d" stroke-width="5.2" stroke-linecap="round"/>
            <circle cx="21" cy="27" r="4.6" fill="${furMid}" stroke="${furDark}" stroke-width="1.05"/>
            <circle cx="21" cy="27.3" r="2" fill="${innerEar}" opacity="0.78"/>
          </g>
        `,
        craftBackSvg: `
          <g class="rc-craft-back rc-craft-sail">
            <!-- Flying foil board & diagonal carbon hydrofoil mast piercing the water -->
            <g class="rc-foil-assembly">
              <ellipse class="rc-foil-shadow" cx="88" cy="112" rx="24" ry="3.5" fill="#061924" opacity="0.45"/>
              <path d="M 85 92 L 90 91 L 98 122 L 93 122 Z" fill="#18242e" stroke="#0b1319" stroke-width="0.9"/>
              <path d="M 87.5 92 L 95 121" stroke="rgba(255,255,255,0.25)" stroke-width="0.75"/>
              <path d="M 84 113 Q 92 108 104 114" fill="none" stroke="rgba(225,248,255,0.78)" stroke-width="1.5" stroke-linecap="round"/>
              <!-- Compact foil board pitched nose-up -->
              <path d="M 55 96 L 114 78 Q 123 76 121 81 L 114 86 L 64 102 Q 55 103 55 96 Z" fill="#eef5f8" stroke="#162530" stroke-width="1.25" stroke-linejoin="round"/>
              <path d="M 62 96 L 112 81" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>
              ${secondary ? `<path d="M 74 95 L 106 85" fill="none" stroke="${secondary}" stroke-width="1.3" stroke-linecap="round"/>` : ""}
              <!-- Footstrap loops -->
              <path d="M 65 93 Q 68 89 72 91 M 78 89 Q 81 85 85 87" fill="none" stroke="#18242e" stroke-width="1.8" stroke-linecap="round"/>
            </g>
            <!-- Angled Windfoil race sail with clear monofilm window and battens -->
            <path d="M 58 2 L 88 2 L 92 84 L 74 88 L 54 38 Z" fill="${accent}" fill-opacity="0.88" stroke="#14212b" stroke-width="1.15" stroke-linejoin="round"/>
            <path d="M 62 32 L 86 24 L 88 64 L 69 72 Z" fill="#dcf4ff" fill-opacity="0.52" stroke="rgba(255,255,255,0.5)" stroke-width="0.85"/>
            <path d="M 58 2 L 92 84" fill="none" stroke="#141f29" stroke-width="4" stroke-linecap="round"/>
            <path d="M 57 2 L 91 84" fill="none" stroke="${trim}" stroke-opacity="0.4" stroke-width="1"/>
            <g stroke="#182632" stroke-width="1.25" stroke-opacity="0.72">
              <line x1="60" y1="16" x2="88" y2="10"/>
              <line x1="62" y1="36" x2="89" y2="28"/>
              <line x1="68" y1="56" x2="90" y2="48"/>
              <line x1="72" y1="74" x2="91" y2="66"/>
            </g>
          </g>
        `,
        bodyAndFrontSvg: `
          <g class="rc-body-side">
            <!-- Wetsuit legs braced onto hovering foil board -->
            <path d="M 38 74 Q 52 72 60 80 L 68 92" fill="none" stroke="#16212b" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 42 78 Q 56 76 66 82 L 77 89" fill="none" stroke="#1f2d3a" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Leaning torso + track-colored impact PFD vest -->
            <path d="M 29 53 L 43 52 L 49 77 L 34 79 Z" fill="#18242e" stroke="#0c141b" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 31 54 L 43 53 L 47 72 L 35 73 Z" fill="${accent}" stroke="#0d161e" stroke-width="1"/>
            ${secondary ? `<path d="M 32 61 L 45 60 L 46 66 L 33 67 Z" fill="${secondary}" opacity="0.92"/>` : ""}
            <!-- Harness lines to boom -->
            <path d="M 44 71 L 60 44 M 46 72 L 66 42" stroke="#d4e6f0" stroke-width="1" opacity="0.75"/>
            <!-- Curved wishbone boom extending from mast to rider hands -->
            <g class="rc-craft-grip">
              <path d="M 76 42 Q 62 32 52 44 Q 58 51 77 45" fill="none" stroke="#111a22" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
              <!-- Back arm holding boom steady -->
              <path d="M 41 55 Q 50 53 58 46" fill="none" stroke="#18242e" stroke-width="5" stroke-linecap="round"/>
              <circle cx="58" cy="46" r="4.1" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
              <!-- Front arm gripping upper boom (lifts smoothly during cheer) -->
              <path class="rc-right-grip-arm" d="M 36 57 Q 47 50 54 41" fill="none" stroke="#1f2e3b" stroke-width="5.2" stroke-linecap="round"/>
              <circle class="rc-right-grip-paw" cx="54" cy="41" r="4.2" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
            </g>
          </g>
        `,
      };
    }

    if (discipline === "Wingfoil") {
      // Side-on Wingfoil (inspired by uploaded vertical-wing foil shot): rider standing tall
      // on hovering compact foil board with angled carbon mast, holding a curved vertical/diagonal
      // inflatable wing cleanly out in front on the right (NO mast attached to board!).
      return {
        hx: 35,
        hy: 37,
        hs: 0.72,
        fxX: 35,
        fxY: 31,
        cheerPawSvg: `
          <g class="rc-cheer-paw" style="transform-origin: 36px 53px">
            <path d="M 36 53 Q 22 40 20 25" fill="none" stroke="#18232d" stroke-width="5.2" stroke-linecap="round"/>
            <circle cx="20" cy="23" r="4.6" fill="${furMid}" stroke="${furDark}" stroke-width="1.05"/>
            <circle cx="20" cy="23.3" r="2" fill="${innerEar}" opacity="0.78"/>
          </g>
        `,
        craftBackSvg: `
          <g class="rc-craft-back rc-craft-wing">
            <!-- Compact hovering foil board + sleek angled carbon foil mast -->
            <g class="rc-foil-assembly">
              <ellipse class="rc-foil-shadow" cx="68" cy="113" rx="22" ry="3.4" fill="#061924" opacity="0.45"/>
              <path d="M 67 93 L 72 92 L 64 122 L 59 122 Z" fill="#18242e" stroke="#0b1319" stroke-width="0.9"/>
              <path d="M 55 114 Q 65 109 79 114" fill="none" stroke="rgba(225,248,255,0.8)" stroke-width="1.5" stroke-linecap="round"/>
              <!-- Compact foil board hovering cleanly above lake -->
              <path d="M 41 96 L 94 84 Q 102 83 99 88 L 92 92 L 48 100 Q 41 100 41 96 Z" fill="#f1f6f9" stroke="#162530" stroke-width="1.25" stroke-linejoin="round"/>
              <path d="M 49 95 L 91 86" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>
              <path d="M 53 91 Q 56 87 60 89 M 69 88 Q 72 84 76 86" fill="none" stroke="#18242e" stroke-width="1.7" stroke-linecap="round"/>
            </g>
            <!-- Iconic curved vertical inflatable wing held out in front (right half of card) -->
            <path d="M 96 6 Q 116 32 119 60 Q 119 78 109 92 L 92 78 Q 95 58 76 52 Q 87 30 96 6 Z" fill="#edf6fb" fill-opacity="0.9" stroke="#15242f" stroke-width="1.15" stroke-linejoin="round"/>
            <!-- Racer color accent panel + translucent window on wing canopy -->
            <path d="M 94 24 Q 110 38 111 58 L 83 52 Q 88 37 94 24 Z" fill="${accent}" fill-opacity="0.82"/>
            <path d="M 93 58 L 109 63 Q 108 75 103 83 L 88 72 Z" fill="#c7ecff" fill-opacity="0.42" stroke="rgba(255,255,255,0.55)" stroke-width="0.8"/>
            <!-- Thick curved inflated leading-edge tube (distinctive wingfoil silhouette!) -->
            <path d="M 96 7 Q 117 34 119 62 Q 119 79 110 91" fill="none" stroke="#1a2936" stroke-width="6.2" stroke-linecap="round"/>
            <path d="M 96 7 Q 117 34 119 62 Q 119 79 110 91" fill="none" stroke="${accent}" stroke-width="3.6" stroke-linecap="round"/>
            <path d="M 98 11 Q 115 35 117 61" fill="none" stroke="${trim}" stroke-opacity="0.6" stroke-width="1.2" stroke-linecap="round"/>
            <!-- Inflated center strut pointing back toward rider hands -->
            <path d="M 113 49 L 69 51" stroke="#1a2834" stroke-width="4.4" stroke-linecap="round"/>
            <path d="M 111 49 L 71 51" stroke="${trim}" stroke-opacity="0.35" stroke-width="1.1" stroke-linecap="round"/>
          </g>
        `,
        bodyAndFrontSvg: `
          <g class="rc-body-side">
            <!-- Standing athletic legs planted on the hovering foil board -->
            <path d="M 41 72 L 51 82 L 56 92" fill="none" stroke="#16212b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 46 72 L 62 80 L 71 88" fill="none" stroke="#1f2d3a" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Standing torso + track-colored PFD vest -->
            <path d="M 33 49 L 47 50 L 50 74 L 36 74 Z" fill="#18242e" stroke="#0c141b" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 35 50 L 47 51 L 48 69 L 37 69 Z" fill="${accent}" stroke="#0d161e" stroke-width="1"/>
            ${secondary ? `<path d="M 36 57 L 48 58 L 48 63 L 36 62 Z" fill="${secondary}" opacity="0.92"/>` : ""}
            <!-- Arms reaching forward gripping wing center-strut handles -->
            <g class="rc-craft-grip">
              <path d="M 46 54 L 74 51" fill="none" stroke="#16222c" stroke-width="4.8" stroke-linecap="round"/>
              <circle cx="75" cy="51" r="4" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
              <path class="rc-right-grip-arm" d="M 43 56 L 64 52" fill="none" stroke="#1f2e3b" stroke-width="5.2" stroke-linecap="round"/>
              <circle class="rc-right-grip-paw" cx="65" cy="52" r="4.1" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
            </g>
          </g>
        `,
      };
    }

    if (discipline === "Parawing") {
      // Side-on Parawing (inspired by uploaded single-skin parawing shot): rider standing on
      // compact hovering foil board on the left, holding a short control bar with a crisp
      // geometric fan of bridle lines extending out to a puffy billowing multi-cell soft wing on the right!
      return {
        hx: 30,
        hy: 42,
        hs: 0.7,
        fxX: 30,
        fxY: 36,
        cheerPawSvg: `
          <g class="rc-cheer-paw" style="transform-origin: 26px 57px">
            <path d="M 26 57 Q 14 45 14 31" fill="none" stroke="#18232d" stroke-width="5" stroke-linecap="round"/>
            <circle cx="14" cy="29" r="4.4" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
            <circle cx="14" cy="29.3" r="1.9" fill="${innerEar}" opacity="0.78"/>
          </g>
        `,
        craftBackSvg: `
          <g class="rc-craft-back rc-craft-parawing">
            <!-- Compact hovering foil board + vertical carbon foil mast under rider on left -->
            <g class="rc-foil-assembly">
              <ellipse class="rc-foil-shadow" cx="44" cy="113" rx="18" ry="3.2" fill="#061924" opacity="0.45"/>
              <path d="M 42 99 L 46 99 L 48 122 L 44 122 Z" fill="#18242e" stroke="#0b1319" stroke-width="0.9"/>
              <path d="M 34 114 Q 44 110 56 115" fill="none" stroke="rgba(225,248,255,0.8)" stroke-width="1.5" stroke-linecap="round"/>
              <path d="M 24 98 Q 44 93 64 98 Q 66 102 60 103 Q 44 101 28 103 Q 22 102 24 98 Z" fill="#f1f6f9" stroke="#162530" stroke-width="1.2"/>
              <path d="M 31 98 Q 44 95 57 98" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
            </g>
            <!-- Crisp symmetrical bridle line web fanning rightward from bar (57, 56) to canopy -->
            <g stroke="rgba(226,252,238,0.82)" stroke-width="0.85" fill="none">
              <path d="M 57 56 L 84 18 M 57 56 L 96 28 M 57 56 L 106 42 M 57 56 L 109 56 M 57 56 L 106 70 M 57 56 L 97 82 M 57 56 L 86 92"/>
              <path d="M 73 33 L 91 23 M 82 47 L 104 42 M 82 65 L 103 70 M 73 79 L 91 87" stroke-opacity="0.6"/>
            </g>
            <!-- Billowing C-curved multi-cell soft parafoil canopy on right half -->
            <path d="M 81 14 Q 100 16 112 31 Q 124 48 121 68 Q 116 86 96 96 Q 87 98 84 92 Q 103 82 107 62 Q 110 42 94 26 Q 84 21 81 14 Z" fill="${accent}" fill-opacity="0.94" stroke="#15242f" stroke-width="1.15" stroke-linejoin="round"/>
            <!-- Soft puffed cell lobe highlights along leading edge -->
            <path d="M 88 18 Q 104 22 114 38 Q 121 54 117 70 Q 112 83 96 92" fill="none" stroke="${trim}" stroke-opacity="0.52" stroke-width="2" stroke-linecap="round"/>
            <path d="M 92 26 L 106 23 M 101 37 L 116 36 M 107 50 L 121 51 M 106 64 L 120 66 M 101 77 L 113 80 M 92 87 L 102 91" stroke="#15242f" stroke-opacity="0.45" stroke-width="0.9" stroke-linecap="round"/>
          </g>
        `,
        bodyAndFrontSvg: `
          <g class="rc-body-side">
            <!-- Legs balanced on compact foil board -->
            <path d="M 32 76 L 35 87 L 37 97" fill="none" stroke="#16212b" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 37 76 L 44 86 L 48 96" fill="none" stroke="#1f2d3a" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Torso + track-colored PFD vest -->
            <path d="M 26 54 L 39 54 L 41 78 L 28 78 Z" fill="#18242e" stroke="#0c141b" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 28 55 L 39 55 L 40 72 L 29 72 Z" fill="${accent}" stroke="#0d161e" stroke-width="1"/>
            ${secondary ? `<path d="M 29 61 L 40 61 L 40 66 L 29 66 Z" fill="${secondary}" opacity="0.92"/>` : ""}
            <!-- Front arm reaching out holding compact parawing bar + rear balance arm -->
            <g class="rc-craft-grip">
              <path class="rc-right-grip-arm" d="M 27 58 Q 20 66 19 74" fill="none" stroke="#1b2732" stroke-width="4.6" stroke-linecap="round"/>
              <circle class="rc-right-grip-paw" cx="19" cy="75" r="3.6" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
              <path d="M 38 57 L 56 56" fill="none" stroke="#1f2e3b" stroke-width="5" stroke-linecap="round"/>
              <!-- Compact handheld control bar -->
              <line x1="57" y1="50" x2="57" y2="62" stroke="#0f1820" stroke-width="2.8" stroke-linecap="round"/>
              <circle cx="56" cy="56" r="4" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
            </g>
          </g>
        `,
      };
    }

    if (discipline === "Formula") {
      // Side-on Formula Windsurfing (inspired by uploaded Severne/Starboard Formula shot):
      // Rider deeply hiked out on left, locked into harness lines, driving a MASSIVE deep-cambered
      // multi-batten Formula race sail filling the right half over an extra-wide flat planing board!
      return {
        hx: 30,
        hy: 43,
        hs: 0.72,
        fxX: 30,
        fxY: 37,
        cheerPawSvg: `
          <g class="rc-cheer-paw" style="transform-origin: 31px 58px">
            <path d="M 31 58 Q 18 45 16 30" fill="none" stroke="#18232d" stroke-width="5.2" stroke-linecap="round"/>
            <circle cx="16" cy="28" r="4.5" fill="${furMid}" stroke="${furDark}" stroke-width="1.05"/>
            <circle cx="16" cy="28.3" r="2" fill="${innerEar}" opacity="0.78"/>
          </g>
        `,
        craftBackSvg: `
          <g class="rc-craft-back rc-craft-sail">
            <!-- Extra-wide flat high-volume Formula board skimming directly across water -->
            <g class="rc-board-hull">
              <path d="M 46 98 Q 84 93 122 103 L 116 109 Q 82 103 44 105 Q 40 102 46 98 Z" fill="#f3f8fa" stroke="#162530" stroke-width="1.3" stroke-linejoin="round"/>
              <path d="M 52 100 Q 84 96 116 104" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linecap="round"/>
              ${secondary ? `<path d="M 62 102 Q 86 100 110 105" fill="none" stroke="${secondary}" stroke-width="1.5" stroke-linecap="round"/>` : ""}
              <!-- Rich planing wake & rooster tail spray -->
              <path d="M 32 106 Q 46 100 62 106 M 92 108 Q 108 103 126 109" fill="none" stroke="rgba(232,250,255,0.85)" stroke-width="2" stroke-linecap="round"/>
              <path d="M 102 101 Q 115 95 127 100" fill="none" stroke="rgba(255,255,255,0.58)" stroke-width="1.4" stroke-linecap="round"/>
            </g>
            <!-- MASSIVE deep-cambered Formula race sail filling right side -->
            <path d="M 56 -2 L 128 -2 L 124 94 L 74 96 L 60 32 Z" fill="${accent}" fill-opacity="0.92" stroke="#13202a" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 68 18 L 124 26 L 122 72 L 73 78 Z" fill="#e0f4ff" fill-opacity="0.46" stroke="rgba(255,255,255,0.5)" stroke-width="0.9"/>
            ${secondary ? `<path d="M 73 72 L 123 68 L 123 82 L 74 86 Z" fill="${secondary}" fill-opacity="0.82"/>` : ""}
            <!-- Thick pro Formula cammed mast sleeve -->
            <path d="M 56 -2 Q 64 46 74 96" fill="none" stroke="#131e28" stroke-width="5.4" stroke-linecap="round"/>
            <path d="M 57 -2 Q 65 46 75 96" fill="none" stroke="${accent}" stroke-opacity="0.5" stroke-width="1.5"/>
            <!-- 5 tight Formula racing battens -->
            <g stroke="#172430" stroke-width="1.45" stroke-opacity="0.78">
              <line x1="60" y1="12" x2="127" y2="20"/>
              <line x1="63" y1="30" x2="126" y2="38"/>
              <line x1="66" y1="48" x2="125" y2="56"/>
              <line x1="70" y1="66" x2="124" y2="73"/>
              <line x1="73" y1="84" x2="123" y2="88"/>
            </g>
            <!-- Diagonal heavy race boom across sail -->
            <path d="M 61 28 L 125 60" stroke="#111a22" stroke-width="3.2" stroke-linecap="round"/>
          </g>
        `,
        bodyAndFrontSvg: `
          <g class="rc-body-side">
            <!-- Deeply hiked wetsuit legs braced onto wide Formula deck -->
            <path d="M 35 76 L 52 86 L 62 98" fill="none" stroke="#16212b" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 40 79 L 58 88 L 70 97" fill="none" stroke="#1f2d3a" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Hiked torso + track-colored vest -->
            <path d="M 26 55 L 40 54 L 46 79 L 31 81 Z" fill="#18242e" stroke="#0c141b" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 28 56 L 40 55 L 44 74 L 32 75 Z" fill="${accent}" stroke="#0d161e" stroke-width="1"/>
            ${secondary ? `<path d="M 29 63 L 42 62 L 43 68 L 30 69 Z" fill="${secondary}" opacity="0.92"/>` : ""}
            <!-- Harness lines locked to race boom -->
            <path d="M 41 72 L 58 45 M 43 73 L 64 43" stroke="#d4e6f0" stroke-width="1.1" opacity="0.78"/>
            <!-- Front curve of wishbone race boom + paws gripping -->
            <g class="rc-craft-grip">
              <path d="M 64 31 Q 50 32 54 45 L 65 48" fill="none" stroke="#111a22" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M 38 57 Q 48 56 58 47" fill="none" stroke="#18242e" stroke-width="5" stroke-linecap="round"/>
              <circle cx="58" cy="47" r="4" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
              <path class="rc-right-grip-arm" d="M 33 59 Q 45 52 54 41" fill="none" stroke="#1f2e3b" stroke-width="5.2" stroke-linecap="round"/>
              <circle class="rc-right-grip-paw" cx="54" cy="41" r="4.1" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
            </g>
          </g>
        `,
      };
    }

    // Classic fin Windsurf (inspired by uploaded North Sails planing fin shot, sailing left -> right):
    // Rider hiked back over water hooked into harness lines, feet on planing board tail skimming
    // the water with foamy spray, tall tapered freeride/slalom sail & curved boom on the right!
    return {
      hx: 32,
      hy: 44,
      hs: 0.72,
      fxX: 32,
      fxY: 38,
      cheerPawSvg: `
        <g class="rc-cheer-paw" style="transform-origin: 33px 59px">
          <path d="M 33 59 Q 20 46 18 31" fill="none" stroke="#18232d" stroke-width="5.2" stroke-linecap="round"/>
          <circle cx="18" cy="29" r="4.6" fill="${furMid}" stroke="${furDark}" stroke-width="1.05"/>
          <circle cx="18" cy="29.3" r="2" fill="${innerEar}" opacity="0.78"/>
        </g>
      `,
      craftBackSvg: `
        <g class="rc-craft-back rc-craft-sail">
          <!-- Classic pointed fin windsurf board planing directly ON the water with foamy spray -->
          <g class="rc-board-hull">
            <path d="M 52 103 L 116 95 Q 124 94 121 99 L 112 103 L 58 108 Q 50 108 52 103 Z" fill="#eef5f8" stroke="#162530" stroke-width="1.25" stroke-linejoin="round"/>
            <path d="M 59 103 L 113 97" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>
            <!-- Bright planing whitewater spray along board rail & tail -->
            <path d="M 36 108 Q 52 101 68 108 M 86 106 Q 102 101 120 106" fill="none" stroke="rgba(232,250,255,0.88)" stroke-width="2" stroke-linecap="round"/>
            <path d="M 46 103 Q 55 98 63 102" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="1.4" stroke-linecap="round"/>
          </g>
          <!-- Classic tall tapered Windsurf sail + curved mast -->
          <path d="M 86 2 Q 96 48 82 99 L 106 95 Q 114 52 104 2 Z" fill="${accent}" fill-opacity="0.86" stroke="#14212b" stroke-width="1.15" stroke-linejoin="round"/>
          <path d="M 89 34 L 107 32 L 106 68 L 86 72 Z" fill="#dff4ff" fill-opacity="0.48" stroke="rgba(255,255,255,0.5)" stroke-width="0.85"/>
          <path d="M 86 2 Q 95 48 82 99" fill="none" stroke="#16222c" stroke-width="3.8" stroke-linecap="round"/>
          <g stroke="#1b2b38" stroke-width="1.2" stroke-opacity="0.68">
            <line x1="88" y1="22" x2="106" y2="19"/>
            <line x1="90" y1="46" x2="108" y2="43"/>
            <line x1="88" y1="70" x2="106" y2="67"/>
          </g>
        </g>
      `,
      bodyAndFrontSvg: `
        <g class="rc-body-side">
          <!-- Hiked wetsuit legs extended onto planing board tail -->
          <path d="M 37 77 L 52 89 L 61 101" fill="none" stroke="#16212b" stroke-width="6.2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 42 80 L 58 91 L 70 100" fill="none" stroke="#1f2d3a" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Hiked torso + track-colored PFD vest -->
          <path d="M 28 56 L 42 55 L 47 80 L 33 82 Z" fill="#18242e" stroke="#0c141b" stroke-width="1.2" stroke-linejoin="round"/>
          <path d="M 30 57 L 42 56 L 45 75 L 34 76 Z" fill="${accent}" stroke="#0d161e" stroke-width="1"/>
          ${secondary ? `<path d="M 31 64 L 44 63 L 44 69 L 32 70 Z" fill="${secondary}" opacity="0.92"/>` : ""}
          <!-- Harness lines from waist up to wishbone boom -->
          <path d="M 43 74 L 66 52 M 45 75 L 72 52" stroke="#d4e6f0" stroke-width="1.05" opacity="0.78"/>
          <!-- Curved wishbone boom extending left from mast to rider hands -->
          <g class="rc-craft-grip">
            <path d="M 88 50 Q 68 43 58 53 Q 66 58 88 53" fill="none" stroke="#111a22" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 41 59 L 64 53" fill="none" stroke="#18242e" stroke-width="5" stroke-linecap="round"/>
            <circle cx="65" cy="53" r="4" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
            <path class="rc-right-grip-arm" d="M 37 61 Q 49 56 58 50" fill="none" stroke="#1f2e3b" stroke-width="5.2" stroke-linecap="round"/>
            <circle class="rc-right-grip-paw" cx="59" cy="50" r="4.1" fill="${furMid}" stroke="${furDark}" stroke-width="1"/>
          </g>
        </g>
      `,
    };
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
    const eyelidFill = species.id === "raccoon" ? species.furDark : species.isBird ? species.muzzle : species.furMid;

    const leftEyeX = 60 - species.eyeSpread;
    const rightEyeX = 60 + species.eyeSpread;
    const leftCheekX = 60 - species.cheekX;
    const rightCheekX = 60 + species.cheekX;

    const scene = buildSideOnCraftScene(track.discipline, accent, secondary, species);
    const fxDx = scene.fxX - 34;
    const fxDy = scene.fxY - 36;

    return `
      <svg class="rc-svg" viewBox="0 0 132 120" role="img" aria-hidden="true">
        <defs>
          <clipPath id="${ids.clip}">
            <rect x="0" y="0" width="132" height="120" rx="7"/>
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
          <!-- Lake Washington sky, hills, and seamlessly looping 40 px horizontal water waves -->
          <rect x="0" y="0" width="132" height="120" fill="url(#${ids.sky})"/>
          <g class="rc-horizon">
            <path d="M -10 78 Q 22 66 50 73 Q 82 61 112 72 Q 126 67 142 75 L 142 86 L -10 86 Z" fill="#274c43" opacity="0.72"/>
            <rect x="-10" y="78" width="152" height="50" fill="url(#${ids.water})"/>
            <g class="rc-waves">
              <path d="M -40 86 Q -30 83 -20 86 T 0 86 T 20 86 T 40 86 T 60 86 T 80 86 T 100 86 T 120 86 T 140 86 T 160 86 T 180 86" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.3"/>
              <path d="M -30 98 Q -20 95 -10 98 T 10 98 T 30 98 T 50 98 T 70 98 T 90 98 T 110 98 T 130 98 T 150 98 T 170 98 T 190 98" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
              <path d="M -40 111 Q -30 108 -20 111 T 0 111 T 20 111 T 40 111 T 60 111 T 80 111 T 100 111 T 120 111 T 140 111 T 160 111 T 180 111" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1.1"/>
            </g>
          </g>

          <!-- Side-on craft + critter rig (continuous water glide on .rc-rig; foil lift & reactions decoupled inside) -->
          <g class="rc-rig">
            <g class="rc-foil-lift">
              ${scene.craftBackSvg}

              <g class="rc-react-motion">
                ${scene.bodyAndFrontSvg}
                ${scene.cheerPawSvg}

                <!-- Varied Animal-Crossing critter head anchored cleanly in side-on chibi scale -->
                <g transform="translate(${scene.hx}, ${scene.hy}) scale(${scene.hs}) translate(-60, -56)">
                  <g class="rc-head">
                    ${buildEarsSvg(species)}
                    <path d="${species.headPath}" fill="url(#${ids.fur})" stroke="${species.furDark}" stroke-width="1.35" stroke-linejoin="round"/>
                    <ellipse cx="56" cy="36.5" rx="10" ry="3.5" fill="#ffffff" opacity="0.14"/>

                    ${buildFaceMarkingsSvg(species)}

                    <g class="rc-cheeks">
                      <ellipse cx="${leftCheekX}" cy="${species.cheekY}" rx="5.2" ry="3.1" fill="${species.cheek}"/>
                      <ellipse cx="${rightCheekX}" cy="${species.cheekY}" rx="5.2" ry="3.1" fill="${species.cheek}"/>
                    </g>

                    <g class="rc-eyes">
                      <g class="rc-eye rc-eye-left">
                        <ellipse class="rc-eye-ball" cx="${leftEyeX}" cy="53" rx="${species.eyeRx}" ry="${species.eyeRy}" fill="#182028"/>
                        <circle class="rc-eye-glint" cx="${leftEyeX + 1.4}" cy="51.2" r="1.5" fill="#ffffff"/>
                        <circle class="rc-eye-glint" cx="${leftEyeX - 1.1}" cy="54.7" r="0.72" fill="#ffffff" opacity="0.7"/>
                        <path class="rc-eye-sad-shine" d="M ${leftEyeX - 2.8} 56 Q ${leftEyeX} 58 ${leftEyeX + 2.8} 56" fill="none" stroke="#9be5ff" stroke-width="1.5" stroke-linecap="round"/>
                        <path class="rc-eye-arc" d="M ${leftEyeX - 4.8} 54.4 Q ${leftEyeX} 48.4 ${leftEyeX + 4.8} 54.4" fill="none" stroke="#1e1714" stroke-width="2.4" stroke-linecap="round"/>
                        <rect class="rc-eyelid" x="${leftEyeX - species.eyeRx - 0.8}" y="${53 - species.eyeRy - 0.8}" width="${species.eyeRx * 2 + 1.6}" height="${species.eyeRy * 2 + 1.6}" rx="4.5" fill="${eyelidFill}"/>
                      </g>
                      <g class="rc-eye rc-eye-right">
                        <ellipse class="rc-eye-ball" cx="${rightEyeX}" cy="53" rx="${species.eyeRx}" ry="${species.eyeRy}" fill="#182028"/>
                        <circle class="rc-eye-glint" cx="${rightEyeX + 1.4}" cy="51.2" r="1.5" fill="#ffffff"/>
                        <circle class="rc-eye-glint" cx="${rightEyeX - 1.1}" cy="54.7" r="0.72" fill="#ffffff" opacity="0.7"/>
                        <path class="rc-eye-sad-shine" d="M ${rightEyeX - 2.8} 56 Q ${rightEyeX} 58 ${rightEyeX + 2.8} 56" fill="none" stroke="#9be5ff" stroke-width="1.5" stroke-linecap="round"/>
                        <path class="rc-eye-arc" d="M ${rightEyeX - 4.8} 54.4 Q ${rightEyeX} 48.4 ${rightEyeX + 4.8} 54.4" fill="none" stroke="#1e1714" stroke-width="2.4" stroke-linecap="round"/>
                        <rect class="rc-eyelid" x="${rightEyeX - species.eyeRx - 0.8}" y="${53 - species.eyeRy - 0.8}" width="${species.eyeRx * 2 + 1.6}" height="${species.eyeRy * 2 + 1.6}" rx="4.5" fill="${eyelidFill}"/>
                      </g>
                    </g>

                    <path class="rc-brow rc-brow-left" d="M ${leftEyeX - 5.2} 45.2 Q ${leftEyeX} 43.3 ${leftEyeX + 5} 44.9" fill="none" stroke="${species.furDark}" stroke-width="2.15" stroke-linecap="round"/>
                    <path class="rc-brow rc-brow-right" d="M ${rightEyeX - 5} 44.9 Q ${rightEyeX} 43.3 ${rightEyeX + 5.2} 45.2" fill="none" stroke="${species.furDark}" stroke-width="2.15" stroke-linecap="round"/>

                    ${buildMouthsSvg(species)}

                    <g class="rc-tear">
                      <path d="M ${leftEyeX - 5} 57 Q ${leftEyeX - 2.6} 61 ${leftEyeX - 5} 63 Q ${leftEyeX - 7.4} 61 ${leftEyeX - 5} 57 Z" fill="#8ee6ff" stroke="#1b6787" stroke-width="0.7"/>
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </g>

          <!-- Smoothly faded Animal-Crossing emote overlays anchored cleanly around the critter head -->
          <g transform="translate(${fxDx}, ${fxDy})">
            <g class="rc-fx rc-fx-cheer">
              <path class="rc-sparkle rc-sparkle-1" d="M 11 20 L 12.6 15 L 14.2 20 L 19 21.6 L 14.2 23.2 L 12.6 28 L 11 23.2 L 6 21.6 Z" fill="#ffe169" stroke="#9c6b00" stroke-width="0.6"/>
              <path class="rc-sparkle rc-sparkle-2" d="M 54 16 L 55.4 11.5 L 56.8 16 L 61 17.4 L 56.8 18.8 L 55.4 23 L 54 18.8 L 50 17.4 Z" fill="#7cf2c2" stroke="#156b4d" stroke-width="0.6"/>
              <circle class="rc-sparkle rc-sparkle-3" cx="12" cy="46" r="2.2" fill="#ff94b8"/>
              <circle class="rc-sparkle rc-sparkle-2" cx="56" cy="36" r="2.1" fill="#ffe169"/>
              <path class="rc-sparkle rc-sparkle-1" d="M 33 11 L 34.2 7.5 L 35.4 11 L 39 12.2 L 35.4 13.4 L 34.2 17 L 33 13.4 L 29.5 12.2 Z" fill="#ffffff"/>
            </g>

            <g class="rc-fx rc-fx-frustrated">
              <g class="rc-puff-mark">
                <path d="M 52 17 Q 56 19 54 23 M 60 16 Q 57 19 59 23 M 52 25 Q 56 23 59 26" fill="none" stroke="#ff6b6b" stroke-width="1.9" stroke-linecap="round"/>
              </g>
              <g class="rc-steam-puff">
                <circle cx="13" cy="32" r="3.8" fill="rgba(255,255,255,0.86)"/>
                <circle cx="17.5" cy="28.5" r="2.9" fill="rgba(255,255,255,0.76)"/>
                <circle cx="9.5" cy="28.5" r="2.4" fill="rgba(255,255,255,0.7)"/>
              </g>
            </g>

            <g class="rc-fx rc-fx-sad">
              <g class="rc-gloom-cloud">
                <path d="M 20 19 Q 20 13.5 25.5 13.5 Q 28.5 8.5 35.5 9.5 Q 42 8.5 44.5 13.5 Q 50 13.5 50 19 Q 50 22.5 45.5 22.5 L 24.5 22.5 Q 20 22.5 20 19 Z" fill="#6b8096" stroke="#2c3d4f" stroke-width="1"/>
                <path class="rc-raindrop" d="M 28 25 L 26.5 30 M 35 24 L 33.5 29 M 42 25 L 40.5 30" stroke="#8fd8ff" stroke-width="1.45" stroke-linecap="round"/>
              </g>
            </g>
          </g>

          <!-- High-speed sea spray & wind streaks rushing past leftwards -->
          <g class="rc-spray" style="opacity:0">
            <line x1="10" y1="18" x2="28" y2="16" stroke="rgba(255,255,255,0.6)" stroke-width="1.2" stroke-linecap="round"/>
            <line x1="94" y1="24" x2="118" y2="21" stroke="rgba(255,255,255,0.48)" stroke-width="1.1" stroke-linecap="round"/>
            <circle cx="38" cy="100" r="1.6" fill="rgba(210,246,255,0.85)"/>
            <circle cx="52" cy="95" r="1.4" fill="rgba(255,255,255,0.78)"/>
            <circle cx="24" cy="106" r="1.9" fill="rgba(210,246,255,0.75)"/>
          </g>

          <!-- KSP-style cockpit cam vignette & corner reticle ticks -->
          <rect x="0" y="0" width="132" height="120" rx="7" fill="none" stroke="rgba(0,0,0,0.42)" stroke-width="6"/>
          <path d="M 6 14 L 6 6 L 14 6 M 118 6 L 126 6 L 126 14" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.1"/>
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
            telText = rankPart ? `${rankPart} · Finish` : "Finish";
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
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (globalScope) {
    globalScope.WinduroRacerCam = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
