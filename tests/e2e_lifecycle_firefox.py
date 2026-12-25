#!/usr/bin/env python3
"""Headless Firefox end-to-end lifecycle checkpoint harness for Winduro Race Playback.

Uses Python's standard library plus Firefox Marionette (no external browser packages required).
Verifies initial-state UI coherence, pre-start, mid-course, final-approach/finish, DNF,
mixed-direction racer history, and multi-aspect-ratio layout/status-label invariants.
"""

import argparse
import functools
import http.server
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALID_PILL_RE = re.compile(r"^(#\d+ · )?(DNF|Finish|Ready|\d+kt)$")
AMBIGUOUS_FIN_RE = re.compile(r"\bFin\b")


class MarionetteClient:
    """Minimal synchronous client for Firefox's native Marionette wire protocol."""

    def __init__(self, host="127.0.0.1", port=2828, timeout=30.0):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.sock = None
        self.buf = b""
        self.msg_id = 0

    def connect(self, deadline=25.0, proc=None):
        end = time.monotonic() + deadline
        last_err = None
        while time.monotonic() < end:
            if proc is not None and proc.poll() is not None:
                raise RuntimeError(f"Firefox exited early with code {proc.returncode}")
            try:
                sock = socket.create_connection((self.host, self.port), timeout=5.0)
                sock.settimeout(self.timeout)
                self.sock = sock
                return self._recv()
            except OSError as exc:
                last_err = exc
                time.sleep(0.15)
        raise RuntimeError(f"Could not connect to Marionette on port {self.port}: {last_err}")

    def _recv_exact(self, count):
        while len(self.buf) < count:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise EOFError("Marionette socket closed unexpectedly")
            self.buf += chunk
        out = self.buf[:count]
        self.buf = self.buf[count:]
        return out

    def _recv(self):
        while b":" not in self.buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise EOFError("Marionette socket closed before length prefix")
            self.buf += chunk
        colon = self.buf.index(b":")
        length = int(self.buf[:colon].decode("ascii"))
        self.buf = self.buf[colon + 1 :]
        payload = self._recv_exact(length)
        return json.loads(payload.decode("utf-8"))

    def command(self, name, params=None):
        self.msg_id += 1
        mid = self.msg_id
        msg = json.dumps([0, mid, name, params or {}]).encode("utf-8")
        self.sock.sendall(f"{len(msg)}:".encode("ascii") + msg)
        while True:
            resp = self._recv()
            if isinstance(resp, list) and len(resp) == 4 and resp[0] == 1 and resp[1] == mid:
                err, result = resp[2], resp[3]
                if err is not None:
                    raise RuntimeError(f"Marionette error in {name}: {err}")
                return result

    def close(self):
        if self.sock is not None:
            try:
                self.sock.close()
            except OSError:
                pass
            self.sock = None


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def start_static_server(directory):
    port = find_free_port()
    handler = functools.partial(QuietHandler, directory=str(directory))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def launch_firefox(marionette_port, profile_dir):
    firefox_bin = shutil.which("firefox")
    if not firefox_bin:
        raise FileNotFoundError("firefox binary not found on PATH")
    user_js = Path(profile_dir) / "user.js"
    user_js.write_text(
        "\n".join(
            [
                f'user_pref("marionette.port", {marionette_port});',
                'user_pref("marionette.enabled", true);',
                'user_pref("browser.shell.checkDefaultBrowser", false);',
                'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
                'user_pref("toolkit.telemetry.enabled", false);',
                'user_pref("app.update.enabled", false);',
                'user_pref("browser.tabs.warnOnClose", false);',
                'user_pref("gfx.webrender.software", true);',
                'user_pref("layers.acceleration.disabled", true);',
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    env = os.environ.copy()
    env["MOZ_DISABLE_CONTENT_SANDBOX"] = "1"
    env["MOZ_HEADLESS"] = "1"
    return subprocess.Popen(
        [firefox_bin, "--headless", "--marionette", "--no-remote", "--profile", str(profile_dir)],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def execute_js(client, script, args=None):
    return client.command("WebDriver:ExecuteScript", {"script": script, "args": args or []}).get("value")


def set_viewport(client, width, height):
    client.command("WebDriver:SetWindowRect", {"width": width, "height": height, "x": 0, "y": 0})
    dims = execute_js(client, "return [window.innerWidth, window.innerHeight];")
    dw = width - dims[0]
    dh = height - dims[1]
    if dw != 0 or dh != 0:
        client.command("WebDriver:SetWindowRect", {"width": width + dw, "height": height + dh, "x": 0, "y": 0})


def install_error_hooks(client):
    execute_js(
        client,
        """
        window.__e2eErrors = [];
        window.addEventListener("error", (e) => {
          window.__e2eErrors.push("error: " + (e.message || String(e)));
        });
        window.addEventListener("unhandledrejection", (e) => {
          window.__e2eErrors.push("rejection: " + String(e.reason));
        });
        """,
    )


def wait_event_loaded(client, timeout=30.0):
    t0 = time.monotonic()
    last = None
    while time.monotonic() - t0 < timeout:
        last = execute_js(
            client,
            """
            const slider = document.querySelector("#seek");
            const max = slider ? parseFloat(slider.max) : 0;
            const play = document.querySelector("#play-toggle");
            const status = document.querySelector("#status")?.textContent || "";
            return {
              ready: Boolean(play && !play.disabled && Number.isFinite(max) && max > 100),
              max,
              status,
              errors: window.__e2eErrors || [],
            };
            """,
        )
        if last["ready"]:
            time.sleep(0.35)
            return last
        time.sleep(0.15)
    raise TimeoutError(f"Timed out waiting for Winduro view to load: {last}")


def navigate_and_wait(client, url):
    client.command("WebDriver:Navigate", {"url": url})
    install_error_hooks(client)
    return wait_event_loaded(client)


def set_playing(client, playing):
    execute_js(
        client,
        """
        const btn = document.querySelector("#play-toggle");
        const isPlaying = (btn.textContent || "").trim().toLowerCase() === "pause";
        if (Boolean(arguments[0]) !== isPlaying) btn.click();
        """,
        [playing],
    )


def set_leaderboard_expanded(client, expanded):
    execute_js(
        client,
        """
        const btn = document.querySelector("#leaderboard-collapse");
        const content = document.querySelector("#leaderboard-content");
        if (btn && content && (Boolean(arguments[0]) !== !content.hidden)) btn.click();
        """,
        [expanded],
    )


def set_racer_cam(client, enabled=True, count=4):
    execute_js(
        client,
        """
        const toggle = document.querySelector("#racer-cam-toggle");
        if (toggle && toggle.checked !== Boolean(arguments[0])) toggle.click();
        const select = document.querySelector("#racer-cam-count");
        if (select && arguments[1] != null) {
          select.value = String(arguments[1]);
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        """,
        [enabled, count],
    )


def set_speed(client, speed):
    execute_js(
        client,
        """
        const slider = document.querySelector("#speed");
        slider.value = String(arguments[0]);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        """,
        [speed],
    )


def seek_to(client, slider_value):
    execute_js(
        client,
        """
        const slider = document.querySelector("#seek");
        slider.value = String(arguments[0]);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        """,
        [slider_value],
    )


def get_sync_zero_seek(client):
    """Return the #seek slider offset where relative race clock equals 00:00:00."""
    return execute_js(
        client,
        """
        const slider = document.querySelector("#seek");
        const probe = Math.round(parseFloat(slider.max) * 0.5);
        slider.value = String(probe);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        const txt = (document.querySelector("#clock")?.textContent || "").trim();
        const neg = txt.startsWith("-");
        const parts = txt.replace(/^[+-]/, "").split(":").map(Number);
        const secs = (parts[0] * 3600 + parts[1] * 60 + parts[2]) * (neg ? -1 : 1);
        return probe - secs;
        """,
    )


def read_snapshot(client):
    return execute_js(
        client,
        """
        const dock = document.querySelector("#racer-cam-dock");
        const dockRect = dock && !dock.hidden ? dock.getBoundingClientRect() : null;
        const cards = [...document.querySelectorAll("#racer-cam-dock .racer-cam-card")].map((card) => {
          const frame = card.querySelector(".racer-cam-frame").getBoundingClientRect();
          const pillEl = card.querySelector(".rc-telemetry");
          const pr = pillEl.getBoundingClientRect();
          return {
            name: (card.querySelector(".racer-cam-name")?.textContent || "").trim(),
            pill: (pillEl.textContent || "").trim(),
            fitsFrame: pr.left >= frame.left - 1 && pr.right <= frame.right + 1 && pr.height <= 26,
            clippedText: pillEl.scrollWidth > pillEl.clientWidth + 1,
          };
        });
        const leaderboard = [...document.querySelectorAll("#leaderboard-list .leaderboard-row")].map((row) => ({
          rank: (row.querySelector(".leaderboard-place")?.textContent || "").trim(),
          name: (row.querySelector(".leaderboard-name")?.textContent || "").trim(),
          status: (row.querySelector(".leaderboard-time")?.textContent || "").trim(),
        }));
        return {
          clock: (document.querySelector("#clock")?.textContent || "").trim(),
          mode: document.querySelector("#time-mode")?.value || "",
          camChecked: Boolean(document.querySelector("#racer-cam-toggle")?.checked),
          camCount: parseInt(document.querySelector("#racer-cam-count")?.value || "0", 10),
          dockVisible: Boolean(dock && !dock.hidden),
          dockRect: dockRect ? {
            left: Math.round(dockRect.left),
            right: Math.round(dockRect.right),
            top: Math.round(dockRect.top),
            bottom: Math.round(dockRect.bottom),
          } : null,
          viewport: { w: window.innerWidth, h: window.innerHeight },
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          cards,
          leaderboard,
          errors: window.__e2eErrors || [],
        };
        """,
    )


def assert_clean_pills(snap, context):
    assert not snap["errors"], f"{context}: JS errors detected: {snap['errors']}"
    for card in snap["cards"]:
        pill = card["pill"]
        assert VALID_PILL_RE.match(pill), f"{context}: unexpected telemetry pill '{pill}' on {card['name']}"
        assert not AMBIGUOUS_FIN_RE.search(pill), f"{context}: ambiguous 'Fin' abbreviation in '{pill}' on {card['name']}"
        assert card["fitsFrame"] and not card["clippedText"], f"{context}: pill overflow/clipping on {card}"


def load_finish_durations(event_id):
    catalog = json.loads((ROOT / "generated" / "catalog.json").read_text(encoding="utf-8"))
    manifest = json.loads((ROOT / "by-date" / event_id / "tracks.json").read_text(encoding="utf-8"))
    durations = {}
    for tr in manifest["tracks"]:
        key = f"{event_id}/{Path(tr['file']).stem}"
        audit = catalog["routeAudits"].get(key, {})
        if audit.get("status") == "finished" and audit.get("finishEpochSeconds") and audit.get("startEpochSeconds"):
            durations[tr["name"]] = audit["finishEpochSeconds"] - audit["startEpochSeconds"]
    return dict(sorted(durations.items(), key=lambda kv: kv[1]))


# Verify initial-state UI coherence: default active controls match rendered dock and playback state.
def check_initial_ui_coherence(client, base_url):
    navigate_and_wait(client, f"{base_url}/?date=2026-11-15")
    set_viewport(client, 1280, 800)
    snap = read_snapshot(client)
    assert snap["mode"] == "relative", f"Expected default relative mode, got {snap['mode']}"
    assert snap["camChecked"], "Expected Racer Cam checkbox checked by default"
    assert snap["dockVisible"], "Racer Cam checkbox is checked but dock is hidden"
    assert len(snap["cards"]) == snap["camCount"], f"Expected {snap['camCount']} cards, got {len(snap['cards'])}"
    assert_clean_pills(snap, "initial_load")


# Verify pre-start, mid-course, final-approach, finish playback, and DNF checkpoints on 2026-11-15.
def check_event_2026_11_15_lifecycle(client, base_url):
    navigate_and_wait(client, f"{base_url}/?date=2026-11-15")
    set_viewport(client, 1280, 800)
    set_playing(client, False)
    set_racer_cam(client, enabled=True, count=4)
    set_leaderboard_expanded(client, True)
    sync_zero = get_sync_zero_seek(client)
    finishers = load_finish_durations("2026-11-15")

    # Pre-start checkpoint: no premature Finish or DNF statuses before racing starts.
    for rel_t in (-30, 0):
        seek_to(client, sync_zero + rel_t)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"2026-11-15 pre-start rel={rel_t}")
        for card in snap["cards"]:
            assert "Finish" not in card["pill"] and "DNF" not in card["pill"], (
                f"Premature terminal status at rel={rel_t}: {card}"
            )

    # Mid-course checkpoint: active speed telemetry across the fleet.
    seek_to(client, sync_zero + 7800)
    mid_snap = read_snapshot(client)
    assert_clean_pills(mid_snap, "2026-11-15 mid-course")
    assert any("kt" in c["pill"] for c in mid_snap["cards"]), f"Expected live kt telemetry mid-course: {mid_snap['cards']}"

    # Final-approach & finish sweep (-60s to +30s): zero sudden >=2 rank drops and clean Finish labels.
    prev_ranks = {}
    for rel_t in range(int(finishers["Thomas M"]) - 60, int(finishers["Sevena S"]) + 35, 5):
        seek_to(client, sync_zero + rel_t)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"2026-11-15 finish-window rel={rel_t}")
        lb_names = [row["name"] for row in snap["leaderboard"]]
        for name in ("Thomas M", "Sevena S"):
            rank = lb_names.index(name) + 1
            if name in prev_ranks:
                assert rank - prev_ranks[name] < 2, (
                    f"2026-11-15 sudden rank drop for {name} at rel={rel_t}: {prev_ranks[name]} -> {rank} ({lb_names})"
                )
            prev_ranks[name] = rank

    # Live 10x playback across both leaders finishing: card slots stay #1 Thomas M, #2 Sevena S -> Finish.
    set_speed(client, 10)
    seek_to(client, sync_zero + 15525)
    time.sleep(0.35)
    set_playing(client, True)
    seen_finish = set()
    for step in range(15):
        time.sleep(0.38)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"2026-11-15 live-playback step={step}")
        names = [c["name"] for c in snap["cards"]]
        assert names[:2] == ["Thomas M", "Sevena S"], f"Card order glitched at step={step}: {snap['cards']}"
        for c in snap["cards"]:
            if c["pill"].endswith("· Finish"):
                seen_finish.add(c["name"])
    set_playing(client, False)
    assert {"Thomas M", "Sevena S"}.issubset(seen_finish), f"Expected both leaders to show Finish, saw {seen_finish}"

    # DNF checkpoint (after James K track ends at ~15845s while Stewart M is still sailing to 16015s).
    seek_to(client, sync_zero + 15900)
    dnf_snap = read_snapshot(client)
    assert_clean_pills(dnf_snap, "2026-11-15 DNF checkpoint")
    card_map = {c["name"]: c["pill"] for c in dnf_snap["cards"]}
    assert card_map.get("Thomas M") == "#1 · Finish", f"Expected Thomas M Finish, got {card_map}"
    assert card_map.get("Sevena S") == "#2 · Finish", f"Expected Sevena S Finish, got {card_map}"
    assert card_map.get("James K") == "#4 · DNF", f"Expected James K '#4 · DNF', got {card_map}"


# Verify multi-racer west-channel mid-course and top-6 final-approach stability on 2026-11-08.
def check_event_2026_11_08_lifecycle(client, base_url):
    navigate_and_wait(client, f"{base_url}/?date=2026-11-08")
    set_playing(client, False)
    set_racer_cam(client, enabled=True, count=4)
    set_leaderboard_expanded(client, True)
    sync_zero = get_sync_zero_seek(client)
    top6 = dict(list(load_finish_durations("2026-11-08").items())[:6])

    # Mercer Island west-channel checkpoint: leaders stay ahead of mid-pack west-channel riders.
    for rel_t in range(3800, 4920, 160):
        seek_to(client, sync_zero + rel_t)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"2026-11-08 west-channel rel={rel_t}")
        top4 = [row["name"] for row in snap["leaderboard"][:4]]
        assert top4 == ["Stasi B", "Dalton B", "Nikolay B", "Ryan Z"], (
            f"2026-11-08 west-channel rank flip at rel={rel_t}: {top4}"
        )

    # Top-6 finish windows (-60s to +30s): zero sudden >=2 drops and clean Finish transitions.
    for name, fin_t in top6.items():
        prev_rank = None
        for rel_t in range(int(fin_t) - 60, int(fin_t) + 35, 10):
            seek_to(client, sync_zero + rel_t)
            snap = read_snapshot(client)
            assert_clean_pills(snap, f"2026-11-08 {name} rel={rel_t}")
            lb_names = [row["name"] for row in snap["leaderboard"]]
            rank = lb_names.index(name) + 1
            if prev_rank is not None:
                assert rank - prev_rank < 2, f"2026-11-08 sudden drop for {name} at rel={rel_t}: {prev_rank} -> {rank}"
            prev_rank = rank


# Verify historical edge cases: 2025-10-12 turnaround DNF, 2022-09-17 CW course, and mixed-direction ?racer=Jon_P.
def check_edge_case_events_and_racer_view(client, base_url):
    # 2025-10-12 turnaround DNF (Nikolay B returns to start beach around rel=8800..9300s) must never jump to top 3.
    navigate_and_wait(client, f"{base_url}/?date=2025-10-12")
    set_playing(client, False)
    set_leaderboard_expanded(client, True)
    sync_zero = get_sync_zero_seek(client)
    for rel_t in (8850, 9050, 9250):
        seek_to(client, sync_zero + rel_t)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"2025-10-12 turnaround-DNF rel={rel_t}")
        top3 = [row["name"] for row in snap["leaderboard"][:3]]
        assert "Nikolay B" not in top3, f"Turnaround DNF Nikolay B jumped into top 3 at rel={rel_t}: {top3}"

    # 2022-09-17 clockwise course: clean mid-course and post-finish state.
    navigate_and_wait(client, f"{base_url}/?date=2022-09-17")
    set_playing(client, False)
    sync_zero_cw = get_sync_zero_seek(client)
    for rel_t in (9000, 17980, 18030):
        seek_to(client, sync_zero_cw + rel_t)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"2022-09-17 CW rel={rel_t}")
    assert any(c["pill"].endswith("Finish") for c in snap["cards"]), f"Expected Finish on 2022-09-17: {snap['cards']}"

    # Mixed CW + CCW single-racer comparison view (?racer=Jon_P).
    navigate_and_wait(client, f"{base_url}/?racer=Jon_P")
    set_playing(client, False)
    sync_zero_r = get_sync_zero_seek(client)
    for rel_t in (1000, 4500, 9500):
        seek_to(client, sync_zero_r + rel_t)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"racer=Jon_P rel={rel_t}")


# Verify multi-aspect-ratio viewports, dynamic mobile browser-chrome height, and true narrow mobile layouts.
def check_multi_aspect_viewports(client, base_url):
    desktop_viewports = [
        ("desktop_standard", 1280, 800, "2026-11-15", 4, 15900),
        ("desktop_ultrawide_short", 1600, 600, "2026-11-15", 4, 15900),
        ("portrait_desktop_site_4cams", 980, 1600, "2026-11-15", 4, 15900),
        ("portrait_desktop_site_8cams", 980, 1600, "2026-11-08", 8, 5700),
    ]
    for label, width, height, event_id, cam_count, rel_seek in desktop_viewports:
        set_viewport(client, width, height)
        navigate_and_wait(client, f"{base_url}/?date={event_id}")
        set_playing(client, False)
        set_racer_cam(client, enabled=True, count=cam_count)
        sync_zero = get_sync_zero_seek(client)
        seek_to(client, sync_zero + rel_seek)
        time.sleep(0.35)
        snap = read_snapshot(client)
        assert_clean_pills(snap, f"viewport={label} ({width}x{height})")
        assert snap["overflowX"] <= 0, f"{label}: horizontal overflow {snap['overflowX']}px"
        assert snap["dockVisible"] and snap["dockRect"], f"{label}: Racer Cam dock missing"
        bounds = execute_js(
            client,
            """
            const mapRect = document.querySelector(".map-area").getBoundingClientRect();
            const attrRect = document.querySelector(".leaflet-control-attribution")?.getBoundingClientRect() || null;
            const cards = [...document.querySelectorAll("#racer-cam-dock .racer-cam-card")].map((c) => {
              const r = c.getBoundingClientRect();
              return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
            });
            return {
              appHeightVar: document.documentElement.style.getPropertyValue("--app-height").trim(),
              map: { left: Math.round(mapRect.left), right: Math.round(mapRect.right), top: Math.round(mapRect.top), bottom: Math.round(mapRect.bottom) },
              attrTop: attrRect ? Math.round(attrRect.top) : null,
              cards,
            };
            """,
        )
        assert bounds["appHeightVar"].endswith("px"), f"{label}: --app-height not initialized ({bounds})"
        assert len(bounds["cards"]) == cam_count, f"{label}: expected {cam_count} cards, got {len(bounds['cards'])}"
        for card in bounds["cards"]:
            assert card["left"] >= bounds["map"]["left"] - 1 and card["right"] <= bounds["map"]["right"] + 1, (
                f"{label}: card clips map horizontally: card={card} map={bounds['map']}"
            )
            assert card["top"] >= bounds["map"]["top"] and card["bottom"] <= bounds["map"]["bottom"] + 1, (
                f"{label}: card clips map vertically: card={card} map={bounds['map']}"
            )
            if bounds["attrTop"] is not None:
                assert card["bottom"] <= bounds["attrTop"] + 2, (
                    f"{label}: card overlaps Leaflet attribution: card={card} attrTop={bounds['attrTop']}"
                )

    # Simulate Android browser top+bottom bars shrinking visible height inside a 980x1600 Desktop-site viewport.
    set_viewport(client, 980, 1600)
    navigate_and_wait(client, f"{base_url}/?date=2026-11-15")
    set_playing(client, False)
    set_racer_cam(client, enabled=True, count=4)
    shrunk = execute_js(
        client,
        """
        document.documentElement.style.setProperty("--app-height", "1340px");
        const appRect = document.querySelector(".app").getBoundingClientRect();
        const mapRect = document.querySelector(".map-area").getBoundingClientRect();
        const dockRect = document.querySelector("#racer-cam-dock").getBoundingClientRect();
        return {
          appBottom: Math.round(appRect.bottom),
          mapBottom: Math.round(mapRect.bottom),
          dockTop: Math.round(dockRect.top),
          dockBottom: Math.round(dockRect.bottom),
        };
        """,
    )
    assert shrunk["appBottom"] <= 1341 and shrunk["mapBottom"] <= 1341, f"Dynamic height ignored: {shrunk}"
    assert shrunk["dockTop"] >= 0 and shrunk["dockBottom"] <= 1341, (
        f"Racer Cam dock pushed below mobile browser toolbar height (1340px): {shrunk}"
    )

    # True narrow mobile viewports via same-origin iframe (bypasses desktop Firefox's 500px min window width).
    set_viewport(client, 640, 960)
    navigate_and_wait(client, f"{base_url}/?date=2026-11-15")
    mobile_cases = [
        ("mobile_360x640_4cams", 360, 640, "2026-11-15", 4, 15900, 1),
        ("mobile_390x844_4cams", 390, 844, "2026-11-15", 4, 15900, 1),
        ("mobile_412x780_4cams", 412, 780, "2026-11-15", 4, 15900, 1),
        ("mobile_390x844_8cams", 390, 844, "2026-11-08", 8, 5700, 2),
    ]
    for label, width, height, event_id, cam_count, rel_seek, max_rows in mobile_cases:
        execute_js(
            client,
            """
            const [w, h, url] = arguments;
            document.body.innerHTML = "";
            document.body.style.margin = "0";
            const fr = document.createElement("iframe");
            fr.id = "e2e-mobile-frame";
            fr.style.cssText = `width:${w}px;height:${h}px;border:0;display:block;`;
            fr.src = url;
            document.body.appendChild(fr);
            """,
            [width, height, f"{base_url}/?date={event_id}"],
        )
        t0 = time.monotonic()
        while time.monotonic() - t0 < 25.0:
            ready = execute_js(
                client,
                """
                const fr = document.getElementById("e2e-mobile-frame");
                const doc = fr && fr.contentDocument;
                const btn = doc && doc.querySelector("#play-toggle");
                const sk = doc && doc.querySelector("#seek");
                return Boolean(btn && !btn.disabled && sk && parseFloat(sk.max) > 100);
                """,
            )
            if ready:
                time.sleep(0.35)
                break
            time.sleep(0.15)
        else:
            raise TimeoutError(f"{label}: timed out waiting for mobile iframe to load")

        execute_js(
            client,
            """
            const [camCount, relSeek] = arguments;
            const fr = document.getElementById("e2e-mobile-frame");
            const doc = fr.contentDocument;
            const play = doc.querySelector("#play-toggle");
            if ((play.textContent || "").trim().toLowerCase() === "pause") play.click();
            const sel = doc.querySelector("#racer-cam-count");
            sel.value = String(camCount);
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            const sk = doc.querySelector("#seek");
            const probe = Math.round(parseFloat(sk.max) * 0.5);
            sk.value = String(probe);
            sk.dispatchEvent(new Event("input", { bubbles: true }));
            const txt = (doc.querySelector("#clock")?.textContent || "").trim();
            const neg = txt.startsWith("-");
            const parts = txt.replace(/^[+-]/, "").split(":").map(Number);
            const secs = (parts[0] * 3600 + parts[1] * 60 + parts[2]) * (neg ? -1 : 1);
            const syncZero = probe - secs;
            sk.value = String(syncZero + relSeek);
            sk.dispatchEvent(new Event("input", { bubbles: true }));
            """,
            [cam_count, rel_seek],
        )
        time.sleep(0.5)
        snap = execute_js(
            client,
            """
            const fr = document.getElementById("e2e-mobile-frame");
            const win = fr.contentWindow;
            const doc = fr.contentDocument;
            const mapRect = doc.querySelector(".map-area").getBoundingClientRect();
            const attrRect = doc.querySelector(".leaflet-control-attribution")?.getBoundingClientRect() || null;
            const cards = [...doc.querySelectorAll("#racer-cam-dock .racer-cam-card")].map((card) => {
              const r = card.getBoundingClientRect();
              const frame = card.querySelector(".racer-cam-frame").getBoundingClientRect();
              const pillEl = card.querySelector(".rc-telemetry");
              const pr = pillEl.getBoundingClientRect();
              return {
                name: (card.querySelector(".racer-cam-name")?.textContent || "").trim(),
                pill: (pillEl.textContent || "").trim(),
                left: Math.round(r.left),
                right: Math.round(r.right),
                top: Math.round(r.top),
                bottom: Math.round(r.bottom),
                fitsFrame: pr.left >= frame.left - 1 && pr.right <= frame.right + 1 && pr.height <= 26,
                clippedText: pillEl.scrollWidth > pillEl.clientWidth + 1,
              };
            });
            return {
              vw: win.innerWidth,
              vh: win.innerHeight,
              overflowX: doc.documentElement.scrollWidth - win.innerWidth,
              map: { left: Math.round(mapRect.left), right: Math.round(mapRect.right), top: Math.round(mapRect.top), bottom: Math.round(mapRect.bottom) },
              attrTop: attrRect ? Math.round(attrRect.top) : null,
              cards,
              errors: [],
            };
            """,
        )
        assert snap["vw"] == width and snap["vh"] == height, f"{label}: viewport mismatch {snap['vw']}x{snap['vh']}"
        assert snap["overflowX"] <= 0, f"{label}: horizontal overflow {snap['overflowX']}px"
        assert len(snap["cards"]) == cam_count, f"{label}: expected {cam_count} cards, got {len(snap['cards'])}"
        assert_clean_pills(snap, label)
        # Count distinct rows by clustering card tops within 6px.
        row_tops = []
        for card in snap["cards"]:
            assert card["left"] >= snap["map"]["left"] - 1 and card["right"] <= snap["map"]["right"] + 1, (
                f"{label}: card clips horizontally: {card} vs {snap['map']}"
            )
            assert card["top"] >= snap["map"]["top"] and card["bottom"] <= snap["map"]["bottom"] + 1, (
                f"{label}: card clips vertically: {card} vs {snap['map']}"
            )
            if snap["attrTop"] is not None:
                assert card["bottom"] <= snap["attrTop"] + 1, (
                    f"{label}: card overlaps Leaflet attribution: card={card} attrTop={snap['attrTop']}"
                )
            if not any(abs(card["top"] - rt) <= 6 for rt in row_tops):
                row_tops.append(card["top"])
        assert len(row_tops) <= max_rows, f"{label}: expected <= {max_rows} cam row(s), got {len(row_tops)} ({row_tops})"


def main():
    parser = argparse.ArgumentParser(description="Run Winduro headless Firefox E2E lifecycle checks.")
    parser.add_argument("--url", help="Live or pre-running base URL (e.g. https://winduro.thomasmanning.dev)")
    parser.add_argument("--site-dir", help="Local static directory to serve (defaults to _site/ if built, else repo root)")
    args = parser.parse_args()

    server = None
    base_url = args.url.rstrip("/") if args.url else None
    if not base_url:
        site_dir = Path(args.site_dir) if args.site_dir else (ROOT / "_site" if (ROOT / "_site").is_dir() else ROOT)
        server, port = start_static_server(site_dir)
        base_url = f"http://127.0.0.1:{port}"

    profile_dir = tempfile.mkdtemp(prefix="ff_winduro_e2e_")
    mport = find_free_port()
    proc = launch_firefox(mport, profile_dir)
    client = MarionetteClient(port=mport, timeout=30.0)

    checks = [
        ("initial_ui_coherence", check_initial_ui_coherence),
        ("event_2026_11_15_lifecycle", check_event_2026_11_15_lifecycle),
        ("event_2026_11_08_lifecycle", check_event_2026_11_08_lifecycle),
        ("edge_case_events_and_racer_view", check_edge_case_events_and_racer_view),
        ("multi_aspect_viewports", check_multi_aspect_viewports),
    ]

    try:
        client.connect(deadline=25.0, proc=proc)
        client.command("WebDriver:NewSession", {"capabilities": {"alwaysMatch": {"pageLoadStrategy": "eager"}}})
        client.command("WebDriver:SetTimeouts", {"script": 30000, "pageLoad": 30000})

        t_all = time.monotonic()
        for name, fn in checks:
            t0 = time.monotonic()
            fn(client, base_url)
            print(f"PASS {name} ({time.monotonic() - t0:.2f}s)")
        print(f"All {len(checks)} Firefox E2E lifecycle checkpoints passed against {base_url} in {time.monotonic() - t_all:.2f}s.")
        return 0
    finally:
        try:
            client.command("WebDriver:DeleteSession")
        except Exception:
            pass
        client.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        shutil.rmtree(profile_dir, ignore_errors=True)
        if server is not None:
            server.shutdown()


if __name__ == "__main__":
    sys.exit(main())
