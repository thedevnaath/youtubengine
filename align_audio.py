"""
align_audio.py:
Generates precise word-level timestamps.json from a user-provided voiceover audio
file and script text using faster-whisper + script-guided forced alignment.

Usage:
  python align_audio.py --audio path/to/voiceover.mp3 --script script.txt
  python align_audio.py --audio public/current/audio.mp3 --script script.txt --output /tmp/test_ts.json
"""

import argparse
import difflib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional


WORKSPACE_ROOT = Path(__file__).resolve().parent
PUBLIC_CURRENT = WORKSPACE_ROOT / "public" / "current"
SRC_TIMESTAMPS = WORKSPACE_ROOT / "src" / "timestamps.json"


def normalize_word(w: str) -> str:
    w = w.lower().replace("’", "'").replace("`", "'")
    return re.sub(r"[^a-z0-9']", "", w)


def tokenize_script(script_text: str) -> List[str]:
    return [tok for tok in script_text.strip().split() if tok]


def align_whisper_to_script(
    whisper_words: List[Dict], script_text: str
) -> List[Dict]:
    """
    Maps Whisper word-level timestamps onto the exact words in script_text
    using SequenceMatcher so spelling/punctuation match the script while
    preserving exact spoken start/end times.
    """
    script_tokens = tokenize_script(script_text)
    if not script_tokens:
        return whisper_words
    if not whisper_words:
        raise RuntimeError("Whisper produced no word timestamps from audio.")

    norm_w = [normalize_word(w["word"]) for w in whisper_words]
    norm_s = [normalize_word(s) for s in script_tokens]

    matcher = difflib.SequenceMatcher(None, norm_w, norm_s, autojunk=False)
    aligned: List[Optional[Dict]] = [None] * len(script_tokens)

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for wi, sj in zip(range(i1, i2), range(j1, j2)):
                aligned[sj] = {
                    "word": script_tokens[sj],
                    "start": round(float(whisper_words[wi]["start"]), 3),
                    "end": round(float(whisper_words[wi]["end"]), 3),
                }
        elif tag == "replace":
            span_start = float(whisper_words[i1]["start"])
            span_end = float(whisper_words[i2 - 1]["end"])
            count = j2 - j1
            step = max(0.02, (span_end - span_start) / max(1, count))
            for k, sj in enumerate(range(j1, j2)):
                s_t = span_start + k * step
                e_t = span_start + (k + 1) * step if k < count - 1 else span_end
                aligned[sj] = {
                    "word": script_tokens[sj],
                    "start": round(s_t, 3),
                    "end": round(max(s_t + 0.02, e_t), 3),
                }

    # Fill any remaining 'insert' gaps smoothly between neighbors
    n = len(aligned)
    last_end = 0.0
    i = 0
    while i < n:
        if aligned[i] is not None:
            last_end = aligned[i]["end"]
            i += 1
            continue
        # Find next non-None
        j = i
        while j < n and aligned[j] is None:
            j += 1
        next_start = (
            aligned[j]["start"]
            if j < n and aligned[j] is not None
            else last_end + 0.25 * (j - i)
        )
        gap = max(0.05 * (j - i), next_start - last_end)
        step = gap / (j - i)
        for k in range(i, j):
            s_t = last_end + (k - i) * step
            e_t = s_t + step
            aligned[k] = {
                "word": script_tokens[k],
                "start": round(s_t, 3),
                "end": round(e_t, 3),
            }
        i = j

    return [entry for entry in aligned if entry is not None]


def transcribe_with_faster_whisper(audio_path: Path, model_size: str) -> List[Dict]:
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise RuntimeError(
            "faster-whisper is not installed. Install it with:\n"
            "  python -m pip install faster-whisper"
        ) from exc

    device = "cpu"
    compute_type = "int8"
    try:
        import torch  # type: ignore
        if torch.cuda.is_available():
            device = "cuda"
            compute_type = "float16"
    except ImportError:
        pass

    print(f"Loading faster-whisper '{model_size}' on {device} ({compute_type})...")
    model = WhisperModel(model_size, device=device, compute_type=compute_type)
    segments, _info = model.transcribe(str(audio_path), word_timestamps=True)

    words_data: List[Dict] = []
    for segment in segments:
        if not segment.words:
            continue
        for w in segment.words:
            clean = w.word.strip()
            if clean:
                words_data.append(
                    {
                        "word": clean,
                        "start": round(float(w.start), 3),
                        "end": round(float(w.end), 3),
                    }
                )
    return words_data


def prepare_audio(src_audio: Path, dest_mp3: Path) -> None:
    dest_mp3.parent.mkdir(parents=True, exist_ok=True)
    if src_audio.resolve() == dest_mp3.resolve():
        return
    if src_audio.suffix.lower() == ".mp3":
        shutil.copy2(src_audio, dest_mp3)
        print(f"Copied audio to {dest_mp3}")
        return

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError(
            f"Audio is '{src_audio.suffix}' and ffmpeg was not found on PATH to convert to MP3."
        )
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(src_audio),
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "192k",
        str(dest_mp3),
    ]
    subprocess.check_call(cmd)
    print(f"Converted audio to {dest_mp3}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Align user-provided voiceover audio and script text into timestamps.json"
    )
    parser.add_argument("--audio", required=True, help="Path to voiceover audio file")
    parser.add_argument(
        "--script",
        default=str(WORKSPACE_ROOT / "script.txt"),
        help="Path to script text file (default: script.txt)",
    )
    parser.add_argument(
        "--model",
        default="base.en",
        help="faster-whisper model size (default: base.en)",
    )
    parser.add_argument(
        "--output",
        default=None,
        help="Optional custom output JSON path (skips overwriting public/current/ and src/)",
    )
    args = parser.parse_args()

    audio_path = Path(args.audio)
    script_path = Path(args.script)

    if not audio_path.exists():
        print(f"Error: Audio file not found: {audio_path}", file=sys.stderr)
        sys.exit(1)
    if not script_path.exists():
        print(f"Error: Script file not found: {script_path}", file=sys.stderr)
        sys.exit(1)

    script_text = script_path.read_text(encoding="utf-8").strip()
    if not script_text:
        print("Error: Script file is empty.", file=sys.stderr)
        sys.exit(1)

    if not args.output:
        dest_audio = PUBLIC_CURRENT / "audio.mp3"
        prepare_audio(audio_path, dest_audio)
        transcribe_target = dest_audio
    else:
        transcribe_target = audio_path

    whisper_words = transcribe_with_faster_whisper(transcribe_target, args.model)
    aligned = align_whisper_to_script(whisper_words, script_text)

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(aligned, indent=2), encoding="utf-8")
        print(f"Wrote {len(aligned)} aligned word timestamps to {out_path}")
    else:
        PUBLIC_CURRENT.mkdir(parents=True, exist_ok=True)
        pub_ts = PUBLIC_CURRENT / "timestamps.json"
        pub_ts.write_text(json.dumps(aligned, indent=2), encoding="utf-8")
        SRC_TIMESTAMPS.write_text(json.dumps(aligned, indent=2), encoding="utf-8")
        print(
            f"Wrote {len(aligned)} aligned word timestamps to {pub_ts} and {SRC_TIMESTAMPS}"
        )


if __name__ == "__main__":
    main()
