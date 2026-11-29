"""Run in a disposable checkout with npm ci, Python Playwright and Chromium installed."""

import json
import math
import os
import shutil
import socket
import statistics
import struct
import subprocess
import tempfile
import time
import urllib.request
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[3]
DURATIONS = ([1, 3, 6, 9, 12, 0] * 4)[:20]


def write_reference(path):
    # A 440 Hz tone with a 20 ms amplitude marker on each exact second.
    rate = 16000
    second = b"".join(
        struct.pack(
            "<h",
            int((4000 if i < 320 else 500) * math.sin(i * 2 * math.pi * 440 / rate)),
        )
        for i in range(rate)
    )
    with wave.open(str(path), "wb") as audio:
        audio.setparams((1, 2, rate, 0, "NONE", ""))
        audio.writeframes(second * 28)


def verify(page):
    page.wait_for_function('typeof window.setup === "function"')
    page.get_by_text("Start", exact=True).click()
    page.wait_for_function("stats().clock > 0.1")
    for index, duration in enumerate(DURATIONS):
        page.wait_for_function(
            "stats().both === 1 && !stats().paused && stats().clock > .1 && !stats().fade"
        )
        page.evaluate("seconds => jump(seconds)", duration)
        page.wait_for_function(
            "index => stats().idx === index",
            arg=index + 1,
            timeout=(duration + 10) * 1000,
        )
        snapshot = page.evaluate("stats()")
        page.wait_for_function(
            'index => stats().source.endsWith("=" + index)', arg=index + 1
        )
        assert snapshot["theme"] == "constellation"
        if duration:
            assert snapshot["fade"] == snapshot["id"]
            assert abs(snapshot["clock"] - duration / 2) < 0.4
        page.wait_for_function("!stats().fade && stats().both === 1")
        page.wait_for_function(
            "stats().art.includes(stats().idx % 2 ? 'solaris' : 'neo-tokyo')"
        )
    errors = sorted(page.evaluate("errorsMs"))
    median, p95 = statistics.median(errors), errors[math.ceil(len(errors) * 0.95) - 1]
    print(
        json.dumps(
            dict(
                transitions=len(DURATIONS),
                markers=len(errors),
                median_ms=median,
                p95_ms=p95,
            )
        ),
        flush=True,
    )
    assert len(errors) >= 60 and median <= 80 and p95 <= 150

    page.evaluate("jump(6)")
    page.wait_for_function("stats().both === 2 && stats().mix")
    page.evaluate("controls().setIsPlaying(false)")
    page.wait_for_function("stats().both === 0")
    paused = page.evaluate("stats().clock")
    page.wait_for_timeout(350)
    assert abs(page.evaluate("stats().clock") - paused) < 0.05
    page.evaluate("controls().setIsPlaying(true)")
    page.wait_for_function("stats().both === 2")
    page.evaluate("controls().seekTo(4000)")
    page.wait_for_function("stats().both === 1 && stats().clock >= 4")
    page.evaluate("controls().nextTrack(); controls().nextTrack()")
    page.wait_for_function(
        'stats().idx === 22 && stats().source.endsWith("=22") && stats().clock > .05'
    )
    page.route("**/*?t=23", lambda route: route.abort())
    page.evaluate("jump(3)")
    page.wait_for_timeout(2200)
    assert page.evaluate("stats().idx === 22 && stats().both === 1 && !stats().paused")
    print(
        "Overlap pause/resume, seek, rapid skips and failed preload passed.", flush=True
    )


def verify_catalog_annotations(page):
    source = (
        (ROOT / "src/data/demoTracks.ts")
        .read_text()
        .split("export const DEMO_TRACKS: DemoTrack[] = ", 1)[1]
    )
    tracks, _ = json.JSONDecoder().raw_decode(source)
    errors = []
    for track in tracks[:2]:
        page.evaluate(
            """track => {
          controls().loadCustomTrack(track);
          controls().setLyrics(track.lyrics);
          controls().setSyncOffsetMs(0);
        }""",
            track,
        )
        page.wait_for_function(
            "src => stats().source.endsWith(src) && stats().clock > .1 && stats().clock < 2 && !stats().paused",
            arg=track["audioSrc"],
        )
        for line in track["lyrics"][1:]:
            marker = line["timeMs"]
            error = page.evaluate(
                """async marker => {
              controls().seekTo(marker - 450);
              const audio = [...document.querySelectorAll('audio')].find(a => !a.paused);
              const deadline = performance.now() + 4000;
              let before = false;
              while (performance.now() < deadline) {
                await new Promise(requestAnimationFrame);
                if (audio.seeking) continue;
                const ms = audio.currentTime * 1000;
                if (ms >= marker - 500 && ms < marker) before = true;
                const state = controls();
                if (before && state.lyrics[state.activeLineIndex]?.timeMs === marker) return Math.abs(ms - marker);
              }
              throw Error(JSON.stringify({marker, before, clock: audio.currentTime, stats: stats(), line: controls().lyrics[controls().activeLineIndex]?.timeMs}));
            }""",
                marker,
            )
            errors.append(error)
    median = statistics.median(errors)
    p95 = sorted(errors)[math.ceil(len(errors) * 0.95) - 1]
    print(
        json.dumps(
            dict(
                reference_tracks=[t["title"] for t in tracks[:2]],
                lines=len(errors),
                median_ms=median,
                p95_ms=p95,
            )
        ),
        flush=True,
    )
    assert median <= 80 and p95 <= 150


def main():
    with (
        tempfile.TemporaryDirectory(
            dir=ROOT / "src/app", prefix="crossfade-review-"
        ) as route,
        tempfile.TemporaryDirectory(
            dir=ROOT / "public", prefix="timing-reference-"
        ) as media,
    ):
        route, media = Path(route), Path(media)
        write_reference(media / "reference.wav")
        fixture = Path(__file__).with_name("player.jsx").read_text()
        (route / "page.jsx").write_text(
            fixture.replace("/reference.wav", "/" + media.name + "/reference.wav")
        )
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        url = f"http://127.0.0.1:{port}/{route.name}"
        server = subprocess.Popen(
            [
                str(ROOT / "node_modules/.bin/next"),
                "dev",
                "-H",
                "127.0.0.1",
                "-p",
                str(port),
            ],
            cwd=ROOT,
        )
        try:
            for _ in range(120):
                if server.poll() is not None:
                    raise RuntimeError("Next development server exited")
                try:
                    with urllib.request.urlopen(url, timeout=60):
                        break
                except OSError:
                    time.sleep(1)
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(
                    executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"),
                    args=["--autoplay-policy=no-user-gesture-required"],
                )
                page = browser.new_page()
                page.goto(url)
                verify(page)
                verify_catalog_annotations(page)
                browser.close()
        finally:
            server.terminate()
            server.wait(timeout=30)


if __name__ == "__main__":
    main()
