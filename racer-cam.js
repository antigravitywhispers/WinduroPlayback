/**
 * Winduro Racer Cam: Kerbal Space Program-inspired cockpit portrait dock with
 * cozy, gender-neutral, Animal-Crossing-esque Pacific Northwest (PNW) critters.
 *
 * Features:
 * - Deterministic per-racer critter assignment (8 PNW species) with track-colored
 *   Personal Flotation Device (PFD) vest and discipline-matched sail/wing backdrop.
 * - Live GPS speed-driven facial moods, wave scrolling, ear/fur flutter, and sea spray.
 * - Rate-limited rank-change reactions: joyful cheer (+N) when moving up or finishing,
 *   and sad (gloom cloud in light air) or frustrated (steam puff at speed) when passed.
 * - Zero DOM churn per frame; zero overhead when toggled off.
 */
(function initWinduroRacerCam(globalScope) {
  "use strict";

  const METERS_PER_SECOND_TO_KNOTS = 1.9438444924406048;

  const SPEED_THRESHOLDS = Object.freeze({
    foil: Object.freeze({ frustratedMax: 2.0, annoyedMax: 5.5, happyMax: 11.5 }),
    board: Object.freeze({ frustratedMax: 1.5, annoyedMax: 4.0, happyMax: 8.0 }),
  });

  const REACTION_CONFIG = Object.freeze({
    durationMs: 2400,
    perRacerCooldownMs: 7000,
    globalCooldownMs: 2200,
    relativeStartGraceSeconds: 15,
    frustratedVsSadSpeedKt: 4.5,
  });

  const SPECIES_LIST = Object.freeze([
    {
      id: "otter",
      label: "River Otter",
      furLight: "#a97452",
      furMid: "#87573a",
      furDark: "#5d3924",
      muzzle: "#f5e4ca",
      innerEar: "#d9ab8b",
      nose: "#2c1d16",
      cheek: "#f28b82",
      isBird: false,
    },
    {
      id: "fox",
      label: "Red Fox",
      furLight: "#eb8b42",
      furMid: "#d46a27",
      furDark: "#9c4412",
      muzzle: "#fdf3e3",
      innerEar: "#fce5c4",
      nose: "#261b18",
      cheek: "#ff8c7a",
      isBird: false,
    },
    {
      id: "seal",
      label: "Harbor Seal",
      furLight: "#a7bac6",
      furMid: "#8298a6",
      furDark: "#586d7b",
      muzzle: "#eef4f7",
      innerEar: "#cbd8e0",
      nose: "#222e36",
      cheek: "#f2969c",
      isBird: false,
    },
    {
      id: "bear",
      label: "Bear Cub",
      furLight: "#87634d",
      furMid: "#674937",
      furDark: "#452f23",
      muzzle: "#e9caa6",
      innerEar: "#d4ab82",
      nose: "#271b15",
      cheek: "#ee8880",
      isBird: false,
    },
    {
      id: "raccoon",
      label: "Tanuki",
      furLight: "#aba89e",
      furMid: "#88857c",
      furDark: "#45423d",
      muzzle: "#f5f1e7",
      innerEar: "#d7d1c4",
      nose: "#252320",
      cheek: "#f09088",
      isBird: false,
    },
    {
      id: "shiba",
      label: "Golden Shiba",
      furLight: "#e8b45c",
      furMid: "#d3963c",
      furDark: "#9e681e",
      muzzle: "#fdf7eb",
      innerEar: "#f3c79b",
      nose: "#2b2019",
      cheek: "#f58e82",
      isBird: false,
    },
    {
      id: "bunny",
      label: "Snowshoe Hare",
      furLight: "#f1e5d5",
      furMid: "#dcc9b2",
      furDark: "#ad967d",
      muzzle: "#fcf7f0",
      innerEar: "#f1b6ad",
      nose: "#c97a72",
      cheek: "#f49797",
      isBird: false,
    },
    {
      id: "owl",
      label: "Coastal Owl",
      furLight: "#8da0b0",
      furMid: "#697d8e",
      furDark: "#465766",
      muzzle: "#f7f1e5",
      innerEar: "#d6dde3",
      nose: "#e8aa3a",
      cheek: "#f29489",
      isBird: true,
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
    return discipline === "Windfoil" || discipline === "Wingfoil" || discipline === "Parawing" || discipline === "Formula";
  }

  function isWingDiscipline(discipline) {
    return discipline === "Wingfoil" || discipline === "Parawing";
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
    // Cap implausible GPS jitter spikes to keep telemetry realistic.
    return Math.min(35, mps * METERS_PER_SECOND_TO_KNOTS);
  }

  /**
   * Pure telemetry -> base mood & animation parameters mapper.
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
    const thresholds = isFoilDiscipline(discipline) ? SPEED_THRESHOLDS.foil : SPEED_THRESHOLDS.board;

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

    // Active rank-change reaction temporarily overrides facial expression.
    let displayMood = mood;
    if (reaction && reaction.type === "cheer") {
      displayMood = "cheer";
    } else if (reaction && reaction.type === "passed") {
      displayMood = reaction.variant === "sad" ? "sad" : "frustrated";
    }

    const activeOnWater = started && !finished && !didNotFinish;
    const speedNorm = activeOnWater ? Math.max(0, Math.min(1, safeSpeed / (thresholds.happyMax * 1.25))) : 0;
    const bobSec = Number((2.5 - speedNorm * 0.95).toFixed(2));
    const earSec = Number((2.2 - speedNorm * 1.55).toFixed(2));
    const waveSec = Number((3.0 - speedNorm * 2.25).toFixed(2));
    const sprayOpacity = activeOnWater
      ? Number(Math.max(0, Math.min(1, (safeSpeed - thresholds.annoyedMax) / (thresholds.happyMax - thresholds.annoyedMax + 1.5))).toFixed(2))
      : 0;

    return {
      mood,
      displayMood,
      statusLabel,
      speedKt: safeSpeed,
      bobSec,
      earSec,
      waveSec,
      sprayOpacity,
    };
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
    let activeReactions = new Map(); // name -> { type, variant, delta, label, expiresAtMs }
    let lastRacerTriggerMs = new Map(); // name -> last trigger wall-clock ms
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
      // Never fire reactions when paused, in fixed-order Absolute mode, when the participant
      // set just changed (visibility toggle), or during the noisy start-line cluster.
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

        // Crossing finish line triggers a celebratory cheer (even if rank held steady).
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

        // Ignore rank changes for already-finished or DNF riders.
        if (entry.finished || entry.didNotFinish || !racerReady) continue;

        const delta = prevRank - entry.rank; // positive = moved UP in ranking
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
        // Pick at most one top cheer AND one top passed reaction per burst (pairs an overtake cleanly!).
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
    if (id === "otter") {
      return `
        <g class="rc-ears">
          <g class="rc-ear rc-ear-left">
            <circle cx="38" cy="36" r="7.5" fill="${furMid}" stroke="${furDark}" stroke-width="1.3"/>
            <circle cx="38.5" cy="36.5" r="4" fill="${innerEar}"/>
          </g>
          <g class="rc-ear rc-ear-right">
            <circle cx="82" cy="36" r="7.5" fill="${furMid}" stroke="${furDark}" stroke-width="1.3"/>
            <circle cx="81.5" cy="36.5" r="4" fill="${innerEar}"/>
          </g>
        </g>
      `;
    }
    if (id === "fox") {
      return `
        <g class="rc-ears">
          <g class="rc-ear rc-ear-left">
            <path d="M 35 45 L 29 14 Q 44 19 52 33 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M 30 19 L 29 14 Q 35 16 39 19 Z" fill="${furDark}"/>
            <path d="M 37 41 L 34 22 Q 43 25 48 34 Z" fill="${innerEar}"/>
          </g>
          <g class="rc-ear rc-ear-right">
            <path d="M 85 45 L 91 14 Q 76 19 68 33 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M 90 19 L 91 14 Q 85 16 81 19 Z" fill="${furDark}"/>
            <path d="M 83 41 L 86 22 Q 77 25 72 34 Z" fill="${innerEar}"/>
          </g>
        </g>
      `;
    }
    if (id === "seal") {
      return `
        <g class="rc-ears">
          <path d="M 35 55 Q 32 58 35 61" fill="none" stroke="${furDark}" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M 85 55 Q 88 58 85 61" fill="none" stroke="${furDark}" stroke-width="1.6" stroke-linecap="round"/>
        </g>
      `;
    }
    if (id === "bear") {
      return `
        <g class="rc-ears">
          <g class="rc-ear rc-ear-left">
            <circle cx="38" cy="33" r="9.5" fill="${furMid}" stroke="${furDark}" stroke-width="1.35"/>
            <circle cx="38.5" cy="33.5" r="5.2" fill="${innerEar}"/>
          </g>
          <g class="rc-ear rc-ear-right">
            <circle cx="82" cy="33" r="9.5" fill="${furMid}" stroke="${furDark}" stroke-width="1.35"/>
            <circle cx="81.5" cy="33.5" r="5.2" fill="${innerEar}"/>
          </g>
        </g>
      `;
    }
    if (id === "raccoon") {
      return `
        <g class="rc-ears">
          <g class="rc-ear rc-ear-left">
            <path d="M 35 45 Q 29 22 44 23 Q 51 28 50 38 Z" fill="${furDark}" stroke="${furDark}" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 37 41 Q 34 27 43 27 Q 48 31 47 37 Z" fill="${innerEar}"/>
          </g>
          <g class="rc-ear rc-ear-right">
            <path d="M 85 45 Q 91 22 76 23 Q 69 28 70 38 Z" fill="${furDark}" stroke="${furDark}" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M 83 41 Q 86 27 77 27 Q 72 31 73 37 Z" fill="${innerEar}"/>
          </g>
        </g>
      `;
    }
    if (id === "shiba") {
      return `
        <g class="rc-ears">
          <g class="rc-ear rc-ear-left">
            <path d="M 36 45 L 32 18 Q 45 21 52 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M 38 41 L 36 24 Q 44 26 48 35 Z" fill="${innerEar}"/>
          </g>
          <g class="rc-ear rc-ear-right">
            <path d="M 84 45 L 88 18 Q 75 21 68 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M 82 41 L 84 24 Q 76 26 72 35 Z" fill="${innerEar}"/>
          </g>
        </g>
      `;
    }
    if (id === "bunny") {
      return `
        <g class="rc-ears">
          <g class="rc-ear rc-ear-left">
            <path d="M 44 37 C 37 22 36 8 44 7 C 51 6 54 20 53 35 Z" fill="${furLight}" stroke="${furDark}" stroke-width="1.3"/>
            <path d="M 45 34 C 41 22 41 12 45 11 C 49 11 50 21 50 33 Z" fill="${innerEar}"/>
          </g>
          <g class="rc-ear rc-ear-right">
            <path d="M 76 37 C 83 22 86 10 78 8 C 71 7 66 20 67 35 Z" fill="${furLight}" stroke="${furDark}" stroke-width="1.3"/>
            <path d="M 75 34 C 79 22 80 13 76 12 C 72 12 70 21 70 33 Z" fill="${innerEar}"/>
          </g>
        </g>
      `;
    }
    // Owl feathered ear tufts
    return `
      <g class="rc-ears">
        <g class="rc-ear rc-ear-left">
          <path d="M 36 42 L 31 20 Q 43 24 50 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.25" stroke-linejoin="round"/>
          <path d="M 38 38 L 36 25 Q 43 28 47 34 Z" fill="${furLight}"/>
        </g>
        <g class="rc-ear rc-ear-right">
          <path d="M 84 42 L 89 20 Q 77 24 70 34 Z" fill="${furMid}" stroke="${furDark}" stroke-width="1.25" stroke-linejoin="round"/>
          <path d="M 82 38 L 84 25 Q 77 28 73 34 Z" fill="${furLight}"/>
        </g>
      </g>
    `;
  }

  function buildFaceMarkingsSvg(species) {
    const { id, muzzle, furDark, furLight, nose } = species;
    if (id === "otter") {
      return `
        <ellipse cx="60" cy="67" rx="18" ry="13.5" fill="${muzzle}"/>
        <ellipse cx="60" cy="59.5" rx="4.4" ry="3.1" fill="${nose}"/>
        <circle cx="58.7" cy="58.5" r="0.95" fill="#ffffff" opacity="0.65"/>
        <path d="M 38 63 L 46 64.5 M 37 68 L 46 68 M 82 63 L 74 64.5 M 83 68 L 74 68" stroke="${furDark}" stroke-width="1" stroke-linecap="round" opacity="0.65"/>
      `;
    }
    if (id === "fox") {
      return `
        <path d="M 36 59 Q 46 57 54 64 Q 60 68 66 64 Q 74 57 84 59 Q 84 78 60 82 Q 36 78 36 59 Z" fill="${muzzle}"/>
        <path d="M 55.5 60.5 Q 60 58 64.5 60.5 Q 62.5 64.5 60 65 Q 57.5 64.5 55.5 60.5 Z" fill="${nose}"/>
        <circle cx="58.8" cy="60.3" r="0.9" fill="#ffffff" opacity="0.6"/>
      `;
    }
    if (id === "seal") {
      return `
        <ellipse cx="54.5" cy="66" rx="8.5" ry="6.2" fill="${muzzle}"/>
        <ellipse cx="65.5" cy="66" rx="8.5" ry="6.2" fill="${muzzle}"/>
        <ellipse cx="60" cy="61" rx="4.2" ry="3" fill="${nose}"/>
        <circle cx="58.7" cy="60.2" r="0.9" fill="#ffffff" opacity="0.7"/>
        <circle cx="51" cy="65.5" r="0.85" fill="${furDark}" opacity="0.55"/>
        <circle cx="54" cy="67.5" r="0.85" fill="${furDark}" opacity="0.55"/>
        <circle cx="69" cy="65.5" r="0.85" fill="${furDark}" opacity="0.55"/>
        <circle cx="66" cy="67.5" r="0.85" fill="${furDark}" opacity="0.55"/>
        <path d="M 39 64 L 47 65.5 M 38 69 L 47 68.5 M 81 64 L 73 65.5 M 82 69 L 73 68.5" stroke="${furDark}" stroke-width="0.95" stroke-linecap="round" opacity="0.55"/>
      `;
    }
    if (id === "bear") {
      return `
        <ellipse cx="60" cy="66.5" rx="14.5" ry="11.5" fill="${muzzle}"/>
        <ellipse cx="60" cy="60" rx="4.8" ry="3.4" fill="${nose}"/>
        <circle cx="58.5" cy="59.1" r="1" fill="#ffffff" opacity="0.6"/>
      `;
    }
    if (id === "raccoon") {
      return `
        <ellipse cx="48.5" cy="54" rx="10.2" ry="7.4" fill="${furDark}" opacity="0.82"/>
        <ellipse cx="71.5" cy="54" rx="10.2" ry="7.4" fill="${furDark}" opacity="0.82"/>
        <path d="M 41 64 Q 60 55 79 64 Q 78 80 60 82 Q 42 80 41 64 Z" fill="${muzzle}"/>
        <ellipse cx="60" cy="61" rx="4.3" ry="3" fill="${nose}"/>
        <circle cx="58.7" cy="60.1" r="0.9" fill="#ffffff" opacity="0.65"/>
      `;
    }
    if (id === "shiba") {
      return `
        <path d="M 37 59 Q 48 56 60 62 Q 72 56 83 59 Q 83 79 60 82 Q 37 79 37 59 Z" fill="${muzzle}"/>
        <ellipse cx="49" cy="45" rx="3.4" ry="2.2" fill="${muzzle}" opacity="0.9"/>
        <ellipse cx="71" cy="45" rx="3.4" ry="2.2" fill="${muzzle}" opacity="0.9"/>
        <path d="M 55.8 60.5 Q 60 58.3 64.2 60.5 Q 62.2 64.2 60 64.6 Q 57.8 64.2 55.8 60.5 Z" fill="${nose}"/>
        <circle cx="58.8" cy="60.2" r="0.85" fill="#ffffff" opacity="0.65"/>
      `;
    }
    if (id === "bunny") {
      return `
        <ellipse cx="60" cy="67.5" rx="15" ry="11" fill="${muzzle}"/>
        <path d="M 56.5 60.5 Q 60 58.8 63.5 60.5 Q 61.8 63.8 60 64.2 Q 58.2 63.8 56.5 60.5 Z" fill="${nose}"/>
        <path d="M 40 65 L 47 66 M 39 69 L 47 69 M 80 65 L 73 66 M 81 69 L 73 69" stroke="${furDark}" stroke-width="0.9" stroke-linecap="round" opacity="0.5"/>
      `;
    }
    // Owl facial disc + forehead tuft
    return `
      <path d="M 40 53 C 40 42 52 40 60 47 C 68 40 80 42 80 53 C 80 71 71 80 60 81 C 49 80 40 71 40 53 Z" fill="${muzzle}"/>
      <path d="M 55 34 Q 60 28 65 34 Q 60 36 55 34 Z" fill="${furLight}"/>
    `;
  }

  function buildMouthsSvg(species) {
    if (species.isBird) {
      // Cute animated owl beak for each mood!
      return `
        <g class="rc-mouth rc-mouth-cheer rc-mouth-stoked">
          <path d="M 54.5 60.5 L 60 56.5 L 65.5 60.5 L 60 63.2 Z" fill="#f0b643" stroke="#7d5314" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 55.5 62 L 64.5 62 L 60 70.5 Z" fill="#c9464d" stroke="#7d5314" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 57.2 65.2 Q 60 67.6 62.8 65.2 L 60 69.2 Z" fill="#f0787f"/>
        </g>
        <g class="rc-mouth rc-mouth-happy rc-mouth-finished rc-mouth-chill">
          <path d="M 55 60.5 L 60 57 L 65 60.5 L 60 66.5 Z" fill="#f0b643" stroke="#7d5314" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 56.2 61.3 Q 60 63.5 63.8 61.3" fill="none" stroke="#7d5314" stroke-width="0.9" stroke-linecap="round"/>
        </g>
        <g class="rc-mouth rc-mouth-annoyed rc-mouth-frustrated">
          <path d="M 55 61.5 L 60 58.2 L 65 61.5 L 60 66 Z" fill="#e09f34" stroke="#66400e" stroke-width="1.1" stroke-linejoin="round"/>
          <line x1="55.8" y1="62.2" x2="64.2" y2="62.2" stroke="#5c380a" stroke-width="1.1" stroke-linecap="round"/>
        </g>
        <g class="rc-mouth rc-mouth-sad">
          <path d="M 55.5 62 L 60 59.5 L 64.5 62 L 60 67.5 Z" fill="#dca142" stroke="#6d4714" stroke-width="1" stroke-linejoin="round"/>
          <path d="M 56.8 64.4 Q 60 62.2 63.2 64.4" fill="none" stroke="#5c380a" stroke-width="0.95" stroke-linecap="round"/>
        </g>
      `;
    }

    return `
      <g class="rc-mouth rc-mouth-cheer rc-mouth-stoked">
        <path d="M 51 67.5 Q 60 69.5 69 67.5 Q 68.5 78.2 60 78.6 Q 51.5 78.2 51 67.5 Z" fill="#8b2935" stroke="#3c1b1d" stroke-width="1.15" stroke-linejoin="round"/>
        <path d="M 54.5 74.5 Q 60 72.2 65.5 74.5 Q 63 77.8 60 78 Q 57 77.8 54.5 74.5 Z" fill="#ef7582"/>
      </g>
      <g class="rc-mouth rc-mouth-happy rc-mouth-finished">
        <path d="M 60 64.5 L 60 68.5" stroke="#3d241c" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M 51.5 68.2 Q 55.8 73.2 60 68.5 Q 64.2 73.2 68.5 68.2" fill="none" stroke="#3d241c" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="rc-mouth rc-mouth-chill">
        <path d="M 60 64.5 L 60 68.2" stroke="#3d241c" stroke-width="1.35" stroke-linecap="round"/>
        <path d="M 53.5 68.8 Q 56.8 71.4 60 68.4 Q 63.2 71.4 66.5 68.8" fill="none" stroke="#3d241c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="rc-mouth rc-mouth-annoyed">
        <path d="M 53.5 71.2 Q 60 68.4 66.5 71.5" fill="none" stroke="#3d241c" stroke-width="1.9" stroke-linecap="round"/>
      </g>
      <g class="rc-mouth rc-mouth-frustrated">
        <path d="M 51.5 72 Q 54.5 68.5 57.5 72 Q 60 74.8 62.5 72 Q 65.5 68.5 68.5 72" fill="none" stroke="#3d241c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="rc-mouth rc-mouth-sad">
        <path d="M 53 73.4 Q 60 67.6 67 73.4" fill="none" stroke="#3d241c" stroke-width="1.95" stroke-linecap="round"/>
      </g>
    `;
  }

  function buildBackdropGearSvg(discipline, accent, secondary) {
    if (isWingDiscipline(discipline)) {
      // Hint of inflatable wing canopy edge + strut in racer color
      return `
        <path d="M -4 4 Q 18 0 28 24 Q 16 48 -4 58 Z" fill="${accent}" opacity="0.34" stroke="rgba(255,255,255,0.22)" stroke-width="1.4"/>
        <path d="M -2 22 Q 14 24 23 26" fill="none" stroke="${secondary || "#ffffff"}" opacity="0.32" stroke-width="2.2" stroke-linecap="round"/>
      `;
    }
    // Hint of windsurf sail panel + mast edge in racer color
    return `
      <path d="M -4 -2 L 26 -2 Q 16 42 12 88 L -4 88 Z" fill="${accent}" opacity="0.28"/>
      <line x1="22" y1="-2" x2="10" y2="92" stroke="${secondary || "rgba(255,255,255,0.28)"}" opacity="0.45" stroke-width="2.2"/>
    `;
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

    return `
      <svg class="rc-svg" viewBox="0 0 120 124" role="img" aria-hidden="true">
        <defs>
          <clipPath id="${ids.clip}">
            <rect x="0" y="0" width="120" height="124" rx="7"/>
          </clipPath>
          <linearGradient id="${ids.sky}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#195282"/>
            <stop offset="68%" stop-color="#458cc0"/>
            <stop offset="100%" stop-color="#a7d7ec"/>
          </linearGradient>
          <linearGradient id="${ids.water}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1a5c7a"/>
            <stop offset="100%" stop-color="#0b2b3d"/>
          </linearGradient>
          <radialGradient id="${ids.fur}" cx="46%" cy="34%" r="60%">
            <stop offset="0%" stop-color="${species.furLight}"/>
            <stop offset="68%" stop-color="${species.furMid}"/>
            <stop offset="100%" stop-color="${species.furDark}"/>
          </radialGradient>
        </defs>

        <g clip-path="url(#${ids.clip})">
          <!-- Lake Washington sky, Mercer Island hills, and rolling water -->
          <rect x="0" y="0" width="120" height="124" fill="url(#${ids.sky})"/>
          <g class="rc-horizon">
            <path d="M -8 76 Q 20 63 45 71 Q 72 58 99 69 Q 113 64 128 73 L 128 84 L -8 84 Z" fill="#274c43" opacity="0.74"/>
            <rect x="-8" y="76" width="136" height="54" fill="url(#${ids.water})"/>
            <g class="rc-waves">
              <path d="M -20 84 Q -5 81 10 84 T 40 84 T 70 84 T 100 84 T 130 84 T 160 84" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>
              <path d="M -15 96 Q 2 93 18 96 T 52 96 T 86 96 T 120 96 T 154 96" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>
            </g>
          </g>

          <!-- Subtle discipline-matched sail or wing accent -->
          ${buildBackdropGearSvg(track.discipline, accent, secondary)}

          <!-- Animated critter racer rig -->
          <g class="rc-rig">
            <!-- Wetsuit shoulders + track-colored PFD vest -->
            <path d="M 18 126 Q 23 95 45 89 L 75 89 Q 97 95 102 126 Z" fill="#1b2630" stroke="#0c141b" stroke-width="1.5"/>
            <path d="M 33 126 L 38 92 L 51 90 L 53 126 Z" fill="${accent}" opacity="0.94" stroke="#0c141b" stroke-width="1.15"/>
            <path d="M 87 126 L 82 92 L 69 90 L 67 126 Z" fill="${accent}" opacity="0.94" stroke="#0c141b" stroke-width="1.15"/>
            ${secondary ? `<path d="M 38 92 L 51 90 L 51.6 97 L 37.3 98.5 Z M 82 92 L 69 90 L 68.4 97 L 82.7 98.5 Z" fill="${secondary}" opacity="0.92"/>` : ""}
            <rect x="49" y="102" width="22" height="5" rx="2" fill="#0f1820" stroke="${vestTrim}" stroke-width="0.95"/>
            <rect x="57" y="101" width="6" height="7" rx="1.2" fill="#3a4f60"/>

            <!-- Celebratory raised paw/wing (shown during cheer reaction!) -->
            <g class="rc-cheer-paw">
              <path d="M 90 105 Q 103 91 102 74" fill="none" stroke="#1b2630" stroke-width="7.5" stroke-linecap="round"/>
              <circle cx="102" cy="72" r="6.4" fill="${species.furMid}" stroke="${species.furDark}" stroke-width="1.2"/>
              <circle cx="101.5" cy="72.5" r="2.8" fill="${species.innerEar}" opacity="0.78"/>
            </g>

            <!-- Cozy Animal-Crossing critter head -->
            <g class="rc-head">
              ${buildEarsSvg(species)}

              <!-- Soft plump Animal-Crossing head silhouette -->
              <path d="M 35 56 C 35 36 45 28 60 28 C 75 28 85 36 85 56 C 85 73 75 84 60 84 C 45 84 35 73 35 56 Z" fill="url(#${ids.fur})" stroke="${species.furDark}" stroke-width="1.3"/>
              <!-- Soft crown sheen -->
              <ellipse cx="56" cy="36" rx="11" ry="4" fill="#ffffff" opacity="0.14"/>

              ${buildFaceMarkingsSvg(species)}

              <!-- Cozy rosy cheeks -->
              <g class="rc-cheeks">
                <ellipse cx="43.5" cy="63" rx="5.6" ry="3.4" fill="${species.cheek}" opacity="0.45"/>
                <ellipse cx="76.5" cy="63" rx="5.6" ry="3.4" fill="${species.cheek}" opacity="0.45"/>
              </g>

              <!-- Expressive button eyes + joyful curved arcs + glistening sad eyes + blinking lids -->
              <g class="rc-eyes">
                <g class="rc-eye rc-eye-left">
                  <ellipse class="rc-eye-ball" cx="48.5" cy="53.5" rx="4.5" ry="5.1" fill="#182028"/>
                  <circle class="rc-eye-glint" cx="50" cy="51.6" r="1.6" fill="#ffffff"/>
                  <circle class="rc-eye-glint" cx="47.4" cy="55.3" r="0.75" fill="#ffffff" opacity="0.7"/>
                  <path class="rc-eye-sad-shine" d="M 45.6 56.5 Q 48.5 58.6 51.4 56.5" fill="none" stroke="#9be5ff" stroke-width="1.5" stroke-linecap="round"/>
                  <path class="rc-eye-arc" d="M 43.2 54.8 Q 48.5 48.5 53.8 54.8" fill="none" stroke="#1e1714" stroke-width="2.4" stroke-linecap="round"/>
                  <rect class="rc-eyelid" x="43" y="47.5" width="11" height="12" rx="4.5" fill="${eyelidFill}"/>
                </g>
                <g class="rc-eye rc-eye-right">
                  <ellipse class="rc-eye-ball" cx="71.5" cy="53.5" rx="4.5" ry="5.1" fill="#182028"/>
                  <circle class="rc-eye-glint" cx="73" cy="51.6" r="1.6" fill="#ffffff"/>
                  <circle class="rc-eye-glint" cx="70.4" cy="55.3" r="0.75" fill="#ffffff" opacity="0.7"/>
                  <path class="rc-eye-sad-shine" d="M 68.6 56.5 Q 71.5 58.6 74.4 56.5" fill="none" stroke="#9be5ff" stroke-width="1.5" stroke-linecap="round"/>
                  <path class="rc-eye-arc" d="M 66.2 54.8 Q 71.5 48.5 76.8 54.8" fill="none" stroke="#1e1714" stroke-width="2.4" stroke-linecap="round"/>
                  <rect class="rc-eyelid" x="66" y="47.5" width="11" height="12" rx="4.5" fill="${eyelidFill}"/>
                </g>
              </g>

              <!-- Expressive eyebrows -->
              <path class="rc-brow rc-brow-left" d="M 43 45.5 Q 48.5 43.5 53.8 45.2" fill="none" stroke="${species.furDark}" stroke-width="2.2" stroke-linecap="round"/>
              <path class="rc-brow rc-brow-right" d="M 66.2 45.2 Q 71.5 43.5 77 45.5" fill="none" stroke="${species.furDark}" stroke-width="2.2" stroke-linecap="round"/>

              <!-- Mood-switched mouths (or owl beak) -->
              ${buildMouthsSvg(species)}

              <!-- Animated teardrop on sad reaction -->
              <g class="rc-tear">
                <path d="M 43 57.5 Q 45.5 61.5 43 63.5 Q 40.5 61.5 43 57.5 Z" fill="#8ee6ff" stroke="#1b6787" stroke-width="0.7"/>
              </g>
            </g>
          </g>

          <!-- Animal-Crossing-style CHEER sparkles & confetti stars -->
          <g class="rc-fx rc-fx-cheer">
            <path class="rc-sparkle rc-sparkle-1" d="M 21 26 L 23 20 L 25 26 L 31 28 L 25 30 L 23 36 L 21 30 L 15 28 Z" fill="#ffe169" stroke="#9c6b00" stroke-width="0.6"/>
            <path class="rc-sparkle rc-sparkle-2" d="M 97 22 L 98.6 17 L 100.2 22 L 105 23.6 L 100.2 25.2 L 98.6 30 L 97 25.2 L 92 23.6 Z" fill="#7cf2c2" stroke="#156b4d" stroke-width="0.6"/>
            <circle class="rc-sparkle rc-sparkle-3" cx="28" cy="46" r="2.6" fill="#ff94b8"/>
            <circle class="rc-sparkle rc-sparkle-2" cx="94" cy="45" r="2.4" fill="#ffe169"/>
            <path class="rc-sparkle rc-sparkle-1" d="M 60 12 L 61.3 8 L 62.6 12 L 66.5 13.3 L 62.6 14.6 L 61.3 18.5 L 60 14.6 L 56 13.3 Z" fill="#ffffff"/>
          </g>

          <!-- Animal-Crossing-style FRUSTRATED steam puffs / annoyance mark -->
          <g class="rc-fx rc-fx-frustrated">
            <g class="rc-puff-mark">
              <path d="M 94 21 Q 98 23 96 27 M 103 20 Q 100 23 102 27 M 94 30 Q 98 28 101 31" fill="none" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
            </g>
            <g class="rc-steam-puff">
              <circle cx="19" cy="40" r="4.3" fill="rgba(255,255,255,0.84)"/>
              <circle cx="24" cy="36.5" r="3.2" fill="rgba(255,255,255,0.74)"/>
              <circle cx="15" cy="36" r="2.7" fill="rgba(255,255,255,0.68)"/>
            </g>
          </g>

          <!-- Animal-Crossing-style SAD gloom cloud & raindrops -->
          <g class="rc-fx rc-fx-sad">
            <g class="rc-gloom-cloud">
              <path d="M 43 22 Q 43 16 49 16 Q 52 10 60 11 Q 67 10 70 16 Q 76 16 76 22 Q 76 26 71 26 L 48 26 Q 43 26 43 22 Z" fill="#6b8096" stroke="#2c3d4f" stroke-width="1"/>
              <path class="rc-raindrop" d="M 52 29 L 50.5 34 M 60 28 L 58.5 33 M 68 29 L 66.5 34" stroke="#8fd8ff" stroke-width="1.5" stroke-linecap="round"/>
            </g>
          </g>

          <!-- High-speed sea spray & wind streaks -->
          <g class="rc-spray" style="opacity:0">
            <line x1="12" y1="22" x2="34" y2="17" stroke="rgba(255,255,255,0.65)" stroke-width="1.3" stroke-linecap="round"/>
            <line x1="86" y1="30" x2="112" y2="24" stroke="rgba(255,255,255,0.52)" stroke-width="1.1" stroke-linecap="round"/>
            <circle cx="22" cy="74" r="1.7" fill="rgba(210,246,255,0.84)"/>
            <circle cx="99" cy="64" r="1.5" fill="rgba(255,255,255,0.78)"/>
            <circle cx="105" cy="86" r="2" fill="rgba(210,246,255,0.74)"/>
          </g>

          <!-- KSP-style cockpit cam vignette & corner reticle ticks -->
          <rect x="0" y="0" width="120" height="124" rx="7" fill="none" stroke="rgba(0,0,0,0.42)" stroke-width="6"/>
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

  /**
   * Zero-churn DOM renderer for the KSP-style Winduro Racer Cam dock.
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
      { enabled = false, nowMs = 0, forceTelemetry = false, dotBackgroundFn, dotBorderFn, onTogglePin } = {},
    ) {
      if (!containerEl) return;
      if (!enabled || !entries || entries.length === 0) {
        clear();
        return;
      }

      containerEl.hidden = false;
      const desiredKeys = new Set(entries.map((e) => e.key));
      for (const [key, card] of cardsByKey.entries()) {
        if (!desiredKeys.has(key)) {
          card.remove();
          cardsByKey.delete(key);
        }
      }

      // Throttle telemetry string updates to ~4 Hz so text layout doesn't churn at 60 FPS.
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
          card._lastMood = "";
          card._lastReaction = "";
          card._lastReactionVariant = "";
          card._lastReactionLabel = "";
          card._lastTelemetry = "";
          card._lastStatusSig = "";
          card._lastBob = "";
          card._lastEar = "";
          card._lastWave = "";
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

        const bobVal = `${camState.bobSec}s`;
        if (card._lastBob !== bobVal) {
          card._lastBob = bobVal;
          card.style.setProperty("--rc-bob-sec", bobVal);
        }
        const earVal = `${camState.earSec}s`;
        if (card._lastEar !== earVal) {
          card._lastEar = earVal;
          card.style.setProperty("--rc-ear-sec", earVal);
        }
        const waveVal = `${camState.waveSec}s`;
        if (card._lastWave !== waveVal) {
          card._lastWave = waveVal;
          card.style.setProperty("--rc-wave-sec", waveVal);
        }
        const sprayVal = String(camState.sprayOpacity);
        if (card._lastSpray !== sprayVal) {
          card._lastSpray = sprayVal;
          card._spray.style.opacity = sprayVal;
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

      // Only mutate DOM child order when the visible card sequence actually changed.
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
      }
    }

    return { render, clear };
  }

  const api = {
    SPECIES_LIST,
    SPEED_THRESHOLDS,
    REACTION_CONFIG,
    getSpeciesForRacer,
    computeTrackSpeedKnots,
    computeBaseCamState,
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
