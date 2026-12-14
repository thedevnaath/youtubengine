import argparse
import os
import platform
import subprocess
import sys

# Core QA frames across all 11 Flywheel scenes + transition boundaries
CORE_FRAMES = [
    (210, "01_s1a_seven_years_charity_bubble"),
    (720, "02_s1c_walmart_vs_amazon"),
    (1052, "03_t_s1_to_s2_overlap"),
    (1515, "04_s2b_inverted_built_on_flywheels"),
    (1572, "05_t_s2b_to_s3a_inverted_exit"),
    (1800, "06_s3a_massive_metal_wheel"),
    (3340, "07_s3e_12ft_breakout_spin"),
    (4150, "08_s4b_amazon_virtuous_cycle"),
    (5900, "09_s5d_friend_asks_why_bubble"),
    (6960, "10_s6a_small_vs_massive_wheel"),
    (11100, "11_s9c_overnight_breakout_curve"),
    (13860, "12_s11d_final_inverted_call"),
]

TRANSITION_BOUNDARY_FRAMES = []

DEFAULT_CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT_DIR = os.path.join("out", "qa_stills")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Render MainExplainer Visual QA stills via Remotion."
    )
    parser.add_argument(
        "--core-only",
        action="store_true",
        help="Render only the 19 core QA frames without extra transition boundaries.",
    )
    parser.add_argument(
        "--frames",
        type=int,
        nargs="+",
        help="Optional explicit list of frame numbers to render.",
    )
    parser.add_argument(
        "--browser",
        default=DEFAULT_CHROME_PATH,
        help="Path to Chrome/Chromium executable.",
    )
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)
    npx_cmd = "npx.cmd" if platform.system() == "Windows" else "npx"

    if args.frames:
        targets = [(f, f"custom_{f}") for f in args.frames]
    elif args.core_only:
        targets = CORE_FRAMES
    else:
        targets = sorted(CORE_FRAMES + TRANSITION_BOUNDARY_FRAMES, key=lambda item: item[0])

    print(f"Rendering {len(targets)} QA still frames into {OUT_DIR}...")

    failed = []
    for frame, label in targets:
        out_file = os.path.join(OUT_DIR, f"frame-{frame:04d}-{label}.png")
        cmd = [
            npx_cmd,
            "remotion",
            "still",
            "src/index.ts",
            "MainExplainer",
            out_file,
            f"--frame={frame}",
            f"--browser-executable={args.browser}",
        ]
        print(f"Rendering frame {frame} ({label}) -> {out_file}...")
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            print(f"FAILED frame {frame}: {res.stderr.strip()}")
            failed.append(frame)
        else:
            print(f"Frame {frame} OK.")

    if failed:
        print(f"\nCompleted with {len(failed)} failure(s): {failed}")
        return 1

    print(f"\nAll {len(targets)} QA frames rendered successfully into {OUT_DIR}!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
