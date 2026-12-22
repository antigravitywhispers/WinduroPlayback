import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadAppProgressFunctions() {
  const src = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  const start = src.indexOf("function createTwoCenterContext(");
  const end = src.indexOf("function copySyncLine(");
  assert.ok(start !== -1 && end > start, "Could not locate two-center progress functions in app.js");
  const snippet = src.slice(start, end);
  const sandbox = {
    DEG_TO_RAD: Math.PI / 180,
    Float64Array,
    Math,
    Number,
  };
  vm.runInNewContext(
    `${snippet}\nthis.__exports = { createTwoCenterContext, getTwoCenterAngles, getTwoCenterProgress, buildTrackCourseProgress };`,
    sandbox,
  );
  return sandbox.__exports;
}

function readSignedVarint(bytes, cursor) {
  const first = bytes[cursor.offset++];
  if (first < 0x80) return (first & 1) === 0 ? first >> 1 : -((first + 1) >> 1);
  let unsigned = first & 0x7f;
  let multiplier = 128;
  while (true) {
    const byte = bytes[cursor.offset++];
    if (byte < 0x80) {
      unsigned += byte * multiplier;
      return unsigned % 2 === 0 ? unsigned / 2 : -((unsigned + 1) / 2);
    }
    unsigned += (byte & 0x7f) * multiplier;
    multiplier *= 128;
  }
}

function decodeBundle(buf) {
  const raw = zlib.gunzipSync(buf);
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const trackCount = view.getUint16(5, true);
  const cursor = { offset: 7 };
  const map = new Map();
  for (let t = 0; t < trackCount; t += 1) {
    const keyLen = view.getUint16(cursor.offset, true);
    cursor.offset += 2;
    const key = Buffer.from(bytes.subarray(cursor.offset, cursor.offset + keyLen)).toString("utf8");
    cursor.offset += keyLen;
    const flags = bytes[cursor.offset++];
    const hasTimestamps = (flags & 1) !== 0;
    const pointCount = view.getUint32(cursor.offset, true);
    cursor.offset += 4;
    const lat = new Float64Array(pointCount);
    const lon = new Float64Array(pointCount);
    let time = null;
    if (pointCount > 0) {
      let curLat = view.getInt32(cursor.offset, true);
      let curLon = view.getInt32(cursor.offset + 4, true);
      cursor.offset += 8;
      lat[0] = curLat * 1e-7;
      lon[0] = curLon * 1e-7;
      for (let i = 1; i < pointCount; i += 1) {
        curLat += readSignedVarint(bytes, cursor);
        curLon += readSignedVarint(bytes, cursor);
        lat[i] = curLat * 1e-7;
        lon[i] = curLon * 1e-7;
      }
      if (hasTimestamps) {
        time = new Float64Array(pointCount);
        let curTsMs = view.getFloat64(cursor.offset, true);
        cursor.offset += 8;
        time[0] = curTsMs * 1e-3;
        for (let i = 1; i < pointCount; i += 1) {
          curTsMs += readSignedVarint(bytes, cursor);
          time[i] = curTsMs * 1e-3;
        }
      }
    }
    map.set(key, { lat, lon, time, pointCount });
  }
  return map;
}

function loadTracksFromManifest(manifestPath, bundlePath, catalog, auditKeyForDef) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const bundle = decodeBundle(fs.readFileSync(bundlePath));
  const syncLine = {
    start: { lat: manifest.syncLine.start[0], lon: manifest.syncLine.start[1] },
    end: { lat: manifest.syncLine.end[0], lon: manifest.syncLine.end[1] },
  };
  const tracks = [];
  for (const def of manifest.tracks) {
    const tr = bundle.get(def.file);
    const audit = catalog.routeAudits[auditKeyForDef(def)];
    if (!tr || tr.pointCount < 2 || !audit || audit.checks?.start?.status !== "passed") continue;

    const elapsed = new Float64Array(tr.pointCount);
    let syncElapsed = 0;
    if (tr.time) {
      for (let i = 0; i < tr.pointCount; i += 1) elapsed[i] = tr.time[i] - tr.time[0];
      syncElapsed = audit.startEpochSeconds - tr.time[0];
    } else if (def.timing) {
      const startEpoch = Date.parse(def.timing.start) / 1000;
      for (let i = 0; i < tr.pointCount; i += 1) {
        elapsed[i] = (i / (tr.pointCount - 1)) * def.timing.durationSeconds;
      }
      syncElapsed = audit.startEpochSeconds - startEpoch;
    } else {
      continue;
    }

    const finDur =
      audit.status === "finished" && Number.isFinite(audit.finishEpochSeconds)
        ? audit.finishEpochSeconds - audit.startEpochSeconds
        : null;
    tracks.push({
      name: def.name,
      lat: tr.lat,
      lon: tr.lon,
      elapsed,
      pointCount: tr.pointCount,
      syncElapsed,
      finDur,
      finished: audit.status === "finished" && finDur !== null,
      error: null,
    });
  }
  return { syncLine, tracks };
}

function indexAtRelSec(track, relSec) {
  let i = 0;
  while (i < track.pointCount - 1 && track.elapsed[i] - track.syncElapsed < relSec) i += 1;
  return i;
}

const { createTwoCenterContext, buildTrackCourseProgress } = loadAppProgressFunctions();
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, "generated/catalog.json"), "utf8"));

// Verify synthetic CCW, CW, turnaround-DNF, and outlier-fleet loops stay continuous without wrap cliffs.
test("buildTrackCourseProgress preserves continuity on CCW, CW, turnaround-DNF, and outlier-contaminated fleets", async (t) => {
  const originLat = 47.56;
  const originLon = -122.22;
  const rLat = 0.04;
  const rLon = 0.025;
  const syncLine = {
    start: { lat: originLat, lon: originLon + rLon * 0.7 },
    end: { lat: originLat, lon: originLon + rLon * 1.3 },
  };

  for (const { label, dir } of [
    { label: "counter-clockwise loop", dir: 1 },
    { label: "clockwise loop", dir: -1 },
  ]) {
    await t.test(label, () => {
      const count = 200;
      const lat = new Float64Array(count);
      const lon = new Float64Array(count);
      const elapsed = new Float64Array(count);
      for (let i = 0; i < count; i += 1) {
        const frac = -0.03 + (i / (count - 1)) * 1.06;
        const theta = dir * frac * 2 * Math.PI;
        lat[i] = originLat + rLat * Math.sin(theta);
        lon[i] = originLon + rLon * Math.cos(theta);
        elapsed[i] = i;
      }
      const loopTrack = { lat, lon, elapsed, pointCount: count, syncElapsed: 5, error: null };

      // Add a turnaround-DNF track that ventures 20% around the course and returns past start.
      const dnfCount = 80;
      const dLat = new Float64Array(dnfCount);
      const dLon = new Float64Array(dnfCount);
      const dElapsed = new Float64Array(dnfCount);
      for (let i = 0; i < dnfCount; i += 1) {
        const frac = i < 40 ? (i / 39) * 0.2 : ((79 - i) / 39) * 0.2 - 0.02;
        const theta = dir * frac * 2 * Math.PI;
        dLat[i] = originLat + rLat * Math.sin(theta);
        dLon[i] = originLon + rLon * Math.cos(theta);
        dElapsed[i] = i;
      }
      const turnaroundDnf = { lat: dLat, lon: dLon, elapsed: dElapsed, pointCount: dnfCount, syncElapsed: 0, error: null };

      // Add a far-north outlier DNF track to ensure median looping bounds keep centers inside the course.
      const outLat = new Float64Array([originLat, originLat + rLat * 2.5, originLat + rLat * 2.6]);
      const outLon = new Float64Array([originLon + rLon, originLon, originLon - rLon * 0.2]);
      const outlierDnf = { lat: outLat, lon: outLon, elapsed: new Float64Array([0, 10, 20]), pointCount: 3, syncElapsed: 0, error: null };

      const ctx = createTwoCenterContext([loopTrack, turnaroundDnf, outlierDnf], syncLine);
      buildTrackCourseProgress(loopTrack, ctx);
      buildTrackCourseProgress(turnaroundDnf, ctx);

      assert.equal(ctx.direction, dir);
      assert.ok(Math.abs(loopTrack.courseProgress[5]) <= 0.05, `Start wrapped: ${loopTrack.courseProgress[5]}`);
      const mid = loopTrack.courseProgress[Math.floor(count / 2)];
      assert.ok(mid > 0.4 && mid < 0.6, `Midpoint drifted: ${mid}`);
      assert.ok(loopTrack.courseProgress[count - 1] >= 0.98, `Finish wrapped low: ${loopTrack.courseProgress[count - 1]}`);
      for (let i = 1; i < count; i += 1) {
        const step = Math.abs(loopTrack.courseProgress[i] - loopTrack.courseProgress[i - 1]);
        assert.ok(step < 0.08, `Loop discontinuity at i=${i}: step=${step}`);
      }

      // Turnaround DNF must return near 0 rather than wrapping up toward 1.0.
      const dnfEnd = turnaroundDnf.courseProgress[dnfCount - 1];
      assert.ok(dnfEnd < 0.1, `Turnaround DNF wrapped high at beach return: ${dnfEnd}`);
      for (let i = 1; i < dnfCount; i += 1) {
        const step = Math.abs(turnaroundDnf.courseProgress[i] - turnaroundDnf.courseProgress[i - 1]);
        assert.ok(step < 0.08, `Turnaround DNF jump at i=${i}: step=${step}`);
      }
    });
  }
});

// Verify boundary-crossing continuity, seam monotonicity, and cross-fleet ordering across all historical events.
test("all historical Winduro events satisfy start/mid/finish continuity and cross-fleet ordering invariants", async (t) => {
  let totalFinishers = 0;

  for (const ev of CATALOG.dates) {
    await t.test(`event ${ev.id}`, () => {
      const { syncLine, tracks } = loadTracksFromManifest(
        path.join(ROOT, `by-date/${ev.id}/tracks.json`),
        path.join(ROOT, `generated/by-date/${ev.id}/tracks.wtrb`),
        CATALOG,
        (def) => `${ev.id}/${path.basename(def.file, ".gpx")}`,
      );
      const ctx = createTwoCenterContext(tracks, syncLine);
      assert.ok(ctx, `${ev.id}: failed to build two-center context`);
      assert.equal(ctx.direction, ev.id === "2022-09-17" ? -1 : 1, `${ev.id}: unexpected course direction`);

      for (const tr of tracks) buildTrackCourseProgress(tr, ctx);

      // Every track (finishers and DNFs) must remain step-continuous with no branch-cut jumps.
      for (const tr of tracks) {
        const iStart = indexAtRelSec(tr, 0);
        const iEnd = tr.finished ? indexAtRelSec(tr, tr.finDur) : tr.pointCount - 1;
        for (let i = Math.max(1, iStart); i <= iEnd; i += 1) {
          if (tr.elapsed[i] - tr.elapsed[i - 1] > 60) continue; // ignore GPS recording pause gaps
          const step = Math.abs(tr.courseProgress[i] - tr.courseProgress[i - 1]);
          assert.ok(
            step <= 0.1,
            `${ev.id} ${tr.name}: discontinuity at i=${i} (${tr.courseProgress[i - 1].toFixed(3)} -> ${tr.courseProgress[i].toFixed(3)})`,
          );
        }
      }

      for (const f of tracks) {
        if (!f.finished) continue;
        totalFinishers += 1;

        // Start boundary seam: pre-start and start must sit near 0 without wrapping to ~1.0.
        const startP = f.courseProgress[indexAtRelSec(f, 0)];
        assert.ok(Math.abs(startP) <= 0.1, `${ev.id} ${f.name}: start progress out of bounds (${startP})`);
        const preStartP = f.courseProgress[indexAtRelSec(f, -5)];
        assert.ok(preStartP <= 0.2, `${ev.id} ${f.name}: pre-start progress wrapped high (${preStartP})`);

        // Finish boundary seam: stay >= 0.72 across final 2 min and close to 1.0 right across the line.
        for (const dt of [-120, -60, -20, -5, -1]) {
          const tRel = f.finDur + dt;
          if (tRel <= 0) continue;
          const fp = f.courseProgress[indexAtRelSec(f, tRel)];
          assert.ok(fp >= 0.72, `${ev.id} ${f.name}: pre-finish drop at dt=${dt}s (p=${fp})`);
        }
        const finishP = f.courseProgress[indexAtRelSec(f, f.finDur)];
        assert.ok(
          finishP >= 0.9 && finishP <= 1.1,
          `${ev.id} ${f.name}: finish progress drifted from 1.0 (${finishP})`,
        );

        // Cross-fleet ordering invariant across the final minute: slower/DNF tracks cannot outrank a finisher.
        for (const dt of [-60, -20, -5]) {
          const tCheck = f.finDur + dt;
          if (tCheck <= 0) continue;
          const fp = f.courseProgress[indexAtRelSec(f, tCheck)];
          for (const other of tracks) {
            if (other === f) continue;
            if (other.finished && other.finDur <= f.finDur + 600) continue;
            const op = other.courseProgress[indexAtRelSec(other, tCheck)];
            assert.ok(
              op <= fp,
              `${ev.id} dt=${dt}s: slower/DNF ${other.name} (p=${op.toFixed(3)}) outranked finishing ${f.name} (p=${fp.toFixed(3)})`,
            );
          }
        }
      }
    });
  }

  assert.ok(totalFinishers >= 80, `Expected >= 80 verified finishers across all events, checked ${totalFinishers}`);
});

// Verify all 45 multi-event by-racer views (including mixed CW/CCW and finished+DNF histories) stay seam-continuous.
test("all by-racer historical comparison views satisfy start/finish and continuity invariants", () => {
  let checkedRacerTracks = 0;

  for (const racer of CATALOG.racers) {
    const { syncLine, tracks } = loadTracksFromManifest(
      path.join(ROOT, `generated/by-racer/${racer.id}/tracks.json`),
      path.join(ROOT, `generated/by-racer/${racer.id}/tracks.wtrb`),
      CATALOG,
      (def) => {
        const match = def.file.match(/by-date\/([^/]+)\/([^/]+)\.gpx$/);
        return match ? `${match[1]}/${match[2]}` : "";
      },
    );
    if (tracks.length === 0) continue;

    const ctx = createTwoCenterContext(tracks, syncLine);
    assert.ok(ctx, `by-racer/${racer.id}: failed to build context`);
    for (const tr of tracks) buildTrackCourseProgress(tr, ctx);

    for (const tr of tracks) {
      checkedRacerTracks += 1;
      const iStart = indexAtRelSec(tr, 0);
      const iEnd = tr.finished ? indexAtRelSec(tr, tr.finDur) : tr.pointCount - 1;
      for (let i = Math.max(1, iStart); i <= iEnd; i += 1) {
        if (tr.elapsed[i] - tr.elapsed[i - 1] > 60) continue;
        const step = Math.abs(tr.courseProgress[i] - tr.courseProgress[i - 1]);
        assert.ok(
          step <= 0.1,
          `by-racer/${racer.id} (${tr.name}): discontinuity at i=${i} (step=${step.toFixed(3)})`,
        );
      }
      if (tr.finished) {
        const sp = tr.courseProgress[iStart];
        const fp = tr.courseProgress[iEnd];
        assert.ok(Math.abs(sp) <= 0.1, `by-racer/${racer.id} (${tr.name}): start wrapped (${sp.toFixed(3)})`);
        assert.ok(fp >= 0.9 && fp <= 1.1, `by-racer/${racer.id} (${tr.name}): finish drifted (${fp.toFixed(3)})`);
      }
    }
  }

  assert.ok(checkedRacerTracks >= 85, `Expected >= 85 racer history tracks checked, got ${checkedRacerTracks}`);
});
