#!/usr/bin/env python3
"""Local Charlie server with a video-saving endpoint."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse
from datetime import datetime
import json
import re
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parent
MOVIES = ROOT / "savedMovies"
MAX_VIDEO_BYTES = 500 * 1024 * 1024


class CharlieHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        path = urlparse(self.path).path
        if path == "/" or path.endswith((".html", ".js", ".css")) or path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def send_json(self, status, payload):
        response = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)

    def movie_path(self, name):
        safe_name = Path(unquote(name)).name
        if safe_name != unquote(name) or not safe_name.endswith(".webm"):
            return None
        return MOVIES / safe_name

    def do_GET(self):
        if urlparse(self.path).path == "/api/movies":
            MOVIES.mkdir(exist_ok=True)
            movies = []
            for movie in sorted(MOVIES.glob("*.webm"), key=lambda item: item.stat().st_mtime, reverse=True):
                stat = movie.stat()
                movies.append({
                    "name": movie.name,
                    "url": f"/savedMovies/{movie.name}",
                    "size": stat.st_size,
                    "modified": datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds"),
                })
            self.send_json(200, {"movies": movies})
            return
        super().do_GET()

    def do_DELETE(self):
        prefix = "/api/movies/"
        path = urlparse(self.path).path
        if not path.startswith(prefix):
            self.send_error(404)
            return
        movie = self.movie_path(path[len(prefix):])
        if not movie or not movie.is_file():
            self.send_error(404, "Movie not found")
            return
        movie.unlink()
        self.send_json(200, {"deleted": True})

    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/api/stitch":
            self.stitch_movies()
            return
        if path != "/api/movies":
            self.send_error(404)
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_error(400, "Invalid content length")
            return

        if length <= 0 or length > MAX_VIDEO_BYTES:
            self.send_error(413, "Video is empty or too large")
            return

        requested_name = self.headers.get("X-Filename", "charlie-stop-motion.webm")
        safe_name = re.sub(r"[^a-zA-Z0-9._-]", "-", requested_name)
        if not safe_name.endswith(".webm"):
            safe_name += ".webm"

        MOVIES.mkdir(exist_ok=True)
        destination = MOVIES / safe_name
        stem, suffix = destination.stem, destination.suffix
        number = 2
        while destination.exists():
            destination = MOVIES / f"{stem}-{number}{suffix}"
            number += 1

        remaining = length
        with destination.open("wb") as video_file:
            while remaining:
                chunk = self.rfile.read(min(1024 * 1024, remaining))
                if not chunk:
                    destination.unlink(missing_ok=True)
                    self.send_error(400, "Video upload ended early")
                    return
                video_file.write(chunk)
                remaining -= len(chunk)

        self.send_json(201, {"saved": True, "path": f"savedMovies/{destination.name}"})

    def stitch_movies(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length))
            names = payload.get("movies", [])
        except (ValueError, json.JSONDecodeError):
            self.send_error(400, "Invalid stitch request")
            return
        if not 2 <= len(names) <= 50:
            self.send_error(400, "Select between 2 and 50 movies")
            return
        sources = [self.movie_path(name) for name in names]
        if any(source is None or not source.is_file() for source in sources):
            self.send_error(404, "One or more movies were not found")
            return

        MOVIES.mkdir(exist_ok=True)
        timestamp = datetime.now().strftime("%Y-%m-%dT%H-%M-%S")
        destination = MOVIES / f"charlie-stitched-{timestamp}.webm"
        number = 2
        while destination.exists():
            destination = MOVIES / f"charlie-stitched-{timestamp}-{number}.webm"
            number += 1
        with tempfile.NamedTemporaryFile("w", suffix=".txt", dir=ROOT, delete=False) as manifest:
            for source in sources:
                manifest.write(f"file '{source.resolve()}'\n")
            manifest_path = Path(manifest.name)
        try:
            result = subprocess.run(
                ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(manifest_path), "-c", "copy", str(destination)],
                capture_output=True, text=True, timeout=300,
            )
        except (FileNotFoundError, subprocess.TimeoutExpired):
            destination.unlink(missing_ok=True)
            self.send_error(500, "FFmpeg is unavailable or timed out")
            return
        finally:
            manifest_path.unlink(missing_ok=True)
        if result.returncode != 0:
            destination.unlink(missing_ok=True)
            self.send_error(500, "Could not stitch these movies")
            return
        self.send_json(201, {"saved": True, "path": f"savedMovies/{destination.name}"})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("localhost", 8000), CharlieHandler)
    print("Charlie is running at http://localhost:8000")
    print(f"Movies will be saved in {MOVIES}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Charlie.")
