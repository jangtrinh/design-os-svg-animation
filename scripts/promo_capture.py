"""promo_capture.py — checks shared by the Python scripts that film a promo page with headless Chrome.

Chrome screenshots whatever a URL returns, so a 404 page or a page from another checkout would be
encoded like real footage. Confirm the page first, and replace a video only after a good encode.
"""

from __future__ import annotations

import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SERVER_ORIGIN = "http://127.0.0.1:4323"


def require_served_page(url: str, local_file: str | os.PathLike[str]) -> None:
    """Exit unless `url` answers with the exact bytes of `local_file`."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(url, timeout=10) as response:
            served = response.read()
    except urllib.error.HTTPError as error:
        sys.exit(f"Error: {url} returned HTTP {error.code}. The page moved, or the server on this port serves another folder.")
    except OSError as error:
        sys.exit(f"Error: {url} is not reachable ({error}). Start the server with: npm run dev")
    if served != Path(local_file).read_bytes():
        sys.exit(f"Error: {url} differs from {local_file}. The server on this port belongs to another checkout; stop it, then run: npm run dev")


def promo_page(relative_path: str) -> str:
    """Return the served URL of a page in promo/, after confirming it is this checkout's page."""
    url = f"{SERVER_ORIGIN}/{relative_path}"
    require_served_page(url, ROOT_DIR / "promo" / relative_path)
    return url


def require_frames(frames_dir: str, count: int) -> None:
    """Exit if any of `count` numbered frames is missing; ffmpeg would silently stop at the gap."""
    missing = [i for i in range(count) if not os.path.exists(os.path.join(frames_dir, f"frame_{i:04d}.png"))]
    if missing:
        sys.exit(f"Error: Chrome did not capture frames {missing}; no video was written.")


def encode_video(command: list[str], output: str) -> None:
    """Run `command + [pending file]` and move the result to `output` only if ffmpeg succeeds."""
    stem, extension = os.path.splitext(output)
    pending = f"{stem}.pending{extension}"
    try:
        result = subprocess.run([*command, pending], capture_output=True, text=True)
        if result.returncode != 0:
            sys.exit(f"FFmpeg error: {result.stderr[-3000:]}")
        os.replace(pending, output)
    except FileNotFoundError:
        sys.exit(f"Error: ffmpeg not found at {command[0]}. Install ffmpeg first.")
    finally:
        if os.path.exists(pending):
            os.remove(pending)
