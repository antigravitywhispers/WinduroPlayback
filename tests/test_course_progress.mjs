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

const { createTwoCenterContext, buildTrackCourseProgress } = loadAppProgressFunctions();

// Verify synthetic CCW and CW loops stay continuous across start, mid-course west channel, and finish overshoot.
test("buildTrackCourseProgress stays monotonic across start, west midpoint, and finish for CCW and CW loops", () => {
  const originLat = 47.56;
  const originLon = -122.22;
  const rLat = 0.04;
  const rLon = 0.025;
  const syncLine = {
    start: { lat: originLat, lon: originLon + rLon * 0.7 },
    end: { lat: originLat, lon: originLon + rLon * 1.3 },
  };

  for (const dir of [1, -1]) {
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
    const track = { lat, lon, elapsed, pointCount: count, syncElapsed: 5, error: null };
    const ctx = createTwoCenterContext([track], syncLine);
    buildTrackCourseProgress(track, ctx);

    assert.equal(ctx.direction, dir);
    assert.ok(track.courseProgress[0] < 0.05, `Start wrapped high for dir=${dir}: ${track.courseProgress[0]}`);
    const mid = track.courseProgress[Math.floor(count / 2)];
    assert.ok(mid > 0.4 && mid < 0.6, `Mid-course west side flipped for dir=${dir}: ${mid}`);
    assert.ok(
      track.courseProgress[count - 1] >= 0.98,
      `Finish wrapped low for dir=${dir}: ${track.courseProgress[count - 1]}`,
    );
    for (let i = 1; i < count; i += 1) {
      const step = Math.abs(track.courseProgress[i] - track.courseProgress[i - 1]);
      assert.ok(step < 0.12, `Discontinuity at i=${i} (dir=${dir}): step=${step}`);
    }
  }
});

// Verify cross-fleet pre-finish ranking and boundary continuity across ALL 10 real Winduro events.
test("all 10 Winduro events preserve pre-finish continuity and cross-fleet ranking without wrap drops", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "generated/catalog.json"), "utf8"));
  let totalFinishers = 0;

  for (const ev of catalog.dates) {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, `by-date/${ev.id}/tracks.json`), "utf8"));
    const bundle = decodeBundle(fs.readFileSync(path.join(ROOT, `generated/by-date/${ev.id}/tracks.wtrb`)));
    const syncLine = {
      start: { lat: manifest.syncLine.start[0], lon: manifest.syncLine.start[1] },
      end: { lat: manifest.syncLine.end[0], lon: manifest.syncLine.end[1] },
    };

    const tracks = [];
    for (const def of manifest.tracks) {
      const tr = bundle.get(def.file);
      const audit = catalog.routeAudits[`${ev.id}/${path.basename(def.file, ".gpx")}`];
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

    const ctx = createTwoCenterContext(tracks, syncLine);
    for (const t of tracks) buildTrackCourseProgress(t, ctx);

    const progressAt = (track, relSec) => {
      let i = 0;
      while (i < track.pointCount - 1 && track.elapsed[i] - track.syncElapsed < relSec) i += 1;
      return track.courseProgress[i];
    };

    for (const f of tracks) {
      if (!f.finished) continue;
      totalFinishers += 1;

      // Start progress must not wrap near 1.0, and finish approach must stay >= 0.72 throughout final 2 minutes.
      const startP = progressAt(f, 0);
      assert.ok(Math.abs(startP) <= 0.25, `${ev.id} ${f.name}: start progress wrapped (${startP})`);

      for (const dt of [-120, -60, -20, -5, -1]) {
        const tRel = f.finDur + dt;
        if (tRel <= 0) continue;
        const fp = progressAt(f, tRel);
        assert.ok(fp >= 0.72, `${ev.id} ${f.name}: pre-finish drop at dt=${dt}s (p=${fp})`);
      }

      // Cross-fleet invariant: 5s before finishing, no unfinished racer finishing >10 min later may outrank f.
      const tCheck = f.finDur - 5;
      if (tCheck > 0) {
        const fp = progressAt(f, tCheck);
        for (const other of tracks) {
          if (other === f) continue;
          if (other.finished && other.finDur <= f.finDur + 600) continue;
          const op = progressAt(other, tCheck);
          assert.ok(
            op <= fp,
            `${ev.id}: slower/DNF ${other.name} (p=${op.toFixed(3)}) outranked finishing ${f.name} (p=${fp.toFixed(3)}) at dt=-5s`,
          );
        }
      }
    }
  }

  assert.ok(totalFinishers >= 80, `Expected >= 80 verified finishers across all 10 events, checked ${totalFinishers}`);
});
