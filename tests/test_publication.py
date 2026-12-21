import json
from pathlib import Path

from lens.publication import EXCLUDED_SEGMENTS

ROOT = Path(__file__).resolve().parent.parent
DATA_OUT = ROOT / "web" / "public" / "data"
MEDIA_OUT = ROOT / "web" / "public" / "media"


def test_excluded_segments_never_appear_in_public_assets_or_change_diffs():
    assert EXCLUDED_SEGMENTS == {"zugspitze:40", "zugspitze:45"}

    manifest = json.loads((DATA_OUT / "manifest.json").read_text(encoding="utf-8"))
    assert set(manifest["excludedSegments"]) == EXCLUDED_SEGMENTS

    for key in EXCLUDED_SEGMENTS:
        video, raw_idx = key.split(":")
        idx = int(raw_idx)
        assert not (MEDIA_OUT / video / f"{idx:03d}.webp").exists()

    for path in (DATA_OUT / "readouts").glob("*.json"):
        payload = json.loads(path.read_text(encoding="utf-8"))
        segments = payload["segments"]
        for key in EXCLUDED_SEGMENTS:
            assert key not in segments
            video, raw_idx = key.split(":")
            next_key = f"{video}:{int(raw_idx) + 1}"
            if next_key in segments and "change" in segments[next_key]:
                raise AssertionError(f"{path.name}: {next_key} must not expose change diff from {key}")
