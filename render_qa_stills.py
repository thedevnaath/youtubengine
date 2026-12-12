import argparse
import os
import platform
import subprocess
import sys

# All 19 core QA frames from SPEC.md Section 5.3 + 6 scene transition boundaries
CORE_FRAMES = [
    (35, "01_hook_one_habit"),
    (155, "02_distractors_strikes"),
    (235, "03_converge_just_one"),
    (308, "04_transition_s1_s2"),
    (395, "05_motivation_crash_chart"),
    (555, "06_keystone_hub_diagram"),
    (675, "07_dynamic_text_daily_output"),
    (825, "08_dynamic_text_produce_contrast"),
    (1060, "09_output_examples_grid"),
    (1195, "10_one_greater_than_zero"),
    (1465, "11_kills_overthinking"),
    (1665, "12_builds_proof_bars"),
    (1830, "13_compounding_line_chart"),
    (2085, "14_identity_shift"),
    (2375, "15_infinite_consumption_cycle"),
    (2575, "16_no_day_without_output"),
    (2780, "17_one_year_volume_mid"),
    (2895, "18_one_year_volume_peak"),
    (3050, "19_closing_question"),
]

TRANSITION_BOUNDARY_FRAMES = [
    (614, "t_s2_s3"),
    (857, "t_s3_s4"),
    (1314, "t_s4_s5"),
    (2140, "t_s5_s6"),
    (2651, "t_s6_s7"),
    (2933, "t_s7_s8"),
]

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
