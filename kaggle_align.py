"""
kaggle_align.py:
Uploads user-provided audio + script.txt to a private Kaggle dataset,
runs faster-whisper (large-v3) + WhisperX forced alignment on Kaggle GPU,
and downloads timestamps.json + audio.mp3 to public/current/ and src/.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

WORKSPACE_ROOT = Path(__file__).resolve().parent
PUBLIC_CURRENT = WORKSPACE_ROOT / "public" / "current"
SRC_TIMESTAMPS = WORKSPACE_ROOT / "src" / "timestamps.json"
ALIGN_KERNEL_DIR = WORKSPACE_ROOT / "kaggle-align"
DATASET_SLUG = "devnaath/youtube-audio-input"
KERNEL_SLUG = "devnaath/youtube-audio-align"


def get_kaggle_cmd() -> str:
    kaggle_bin = shutil.which("kaggle")
    if kaggle_bin:
        return kaggle_bin
    user_kaggle = (
        Path(os.environ.get("USERPROFILE", ""))
        / "AppData"
        / "Local"
        / "Programs"
        / "Python"
        / "Python312"
        / "Scripts"
        / "kaggle.exe"
    )
    if user_kaggle.exists():
        return str(user_kaggle)
    return "kaggle"


def run_kaggle(args_list):
    cmd = [get_kaggle_cmd()] + args_list
    print(f"--> {' '.join(cmd)}")
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.stdout:
        print(res.stdout.strip())
    if res.returncode != 0 and res.stderr:
        print(res.stderr.strip(), file=sys.stderr)
    return res.returncode == 0, res.stdout, res.stderr


def upload_dataset(audio_path: Path, script_path: Path) -> bool:
    stage = WORKSPACE_ROOT / ".kaggle_dataset_stage"
    if stage.exists():
        shutil.rmtree(stage, ignore_errors=True)
    stage.mkdir(parents=True, exist_ok=True)

    shutil.copy2(audio_path, stage / audio_path.name)
    shutil.copy2(script_path, stage / "script.txt")

    meta = {
        "title": "youtube-audio-input",
        "id": DATASET_SLUG,
        "licenses": [{"name": "CC0-1.0"}],
    }
    (stage / "dataset-metadata.json").write_text(
        json.dumps(meta, indent=2), encoding="utf-8"
    )

    # Try versioning first; if dataset doesn't exist yet, create it
    ok, _out, err = run_kaggle(
        ["datasets", "version", "-p", str(stage), "-m", "Update audio and script", "-r", "zip"]
    )
    if not ok:
        print("Dataset not found or version failed; attempting dataset create...")
        ok, _out, err = run_kaggle(["datasets", "create", "-p", str(stage), "-r", "zip"])

    shutil.rmtree(stage, ignore_errors=True)
    return ok


def push_and_wait() -> bool:
    ok, _out, _err = run_kaggle(["kernels", "push", "-p", str(ALIGN_KERNEL_DIR)])
    if not ok:
        return False

    print("Waiting for Kaggle GPU alignment (large-v3 + WhisperX)...")
    max_wait = 900
    start = time.time()
    while time.time() - start < max_wait:
        ok_s, out_s, _ = run_kaggle(["kernels", "status", KERNEL_SLUG])
        if ok_s and out_s:
            low = out_s.lower()
            if "complete" in low:
                print("Kaggle alignment kernel completed!")
                return True
            if "error" in low or "cancel" in low:
                print("Kaggle alignment kernel failed.")
                return False
        time.sleep(15)
    print("Timed out waiting for Kaggle alignment.")
    return False


def pull_outputs() -> bool:
    temp_dir = WORKSPACE_ROOT / ".kaggle_align_out"
    if temp_dir.exists():
        shutil.rmtree(temp_dir, ignore_errors=True)
    temp_dir.mkdir(parents=True, exist_ok=True)

    ok, _out, _err = run_kaggle(["kernels", "output", KERNEL_SLUG, "-p", str(temp_dir)])
    if not ok:
        shutil.rmtree(temp_dir, ignore_errors=True)
        return False

    PUBLIC_CURRENT.mkdir(parents=True, exist_ok=True)
    found_ts = False
    for f in temp_dir.iterdir():
        if f.is_file() and f.name in ("timestamps.json", "audio.mp3"):
            dest = PUBLIC_CURRENT / f.name
            shutil.copy2(f, dest)
            print(f"Saved {dest} ({f.stat().st_size} bytes)")
            if f.name == "timestamps.json":
                shutil.copy2(f, SRC_TIMESTAMPS)
                print(f"Synced {SRC_TIMESTAMPS}")
                found_ts = True

    shutil.rmtree(temp_dir, ignore_errors=True)
    return found_ts


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--audio",
        default=str(PUBLIC_CURRENT / "audiox.wav"),
        help="Path to audio file",
    )
    parser.add_argument(
        "--script",
        default=str(WORKSPACE_ROOT / "script.txt"),
        help="Path to script file",
    )
    parser.add_argument(
        "--skip-upload",
        action="store_true",
        help="Skip uploading dataset if already ready on Kaggle",
    )
    args = parser.parse_args()

    audio_path = Path(args.audio)
    script_path = Path(args.script)
    if not audio_path.exists() or not script_path.exists():
        print("Missing audio or script file.", file=sys.stderr)
        sys.exit(1)

    if not args.skip_upload:
        print("=== STAGE 1: Uploading audio + script to Kaggle Dataset ===")
        if not upload_dataset(audio_path, script_path):
            sys.exit(1)

    print("Waiting for Kaggle dataset to be ready...")
    for _ in range(24):
        ok_d, out_d, _ = run_kaggle(["datasets", "status", DATASET_SLUG])
        if ok_d and "ready" in out_d.lower():
            break
        time.sleep(5)

    print("=== STAGE 2: Pushing & Running Kaggle GPU Alignment ===")
    if not push_and_wait():
        sys.exit(1)

    print("=== STAGE 3: Pulling timestamps.json & audio.mp3 ===")
    if not pull_outputs():
        sys.exit(1)

    print("SUCCESS: Kaggle alignment complete.")


if __name__ == "__main__":
    main()
