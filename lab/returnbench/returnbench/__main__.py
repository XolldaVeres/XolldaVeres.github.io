"""Reproducible CLI. Paid calls only after an explicit small case selection."""

import argparse
import getpass
import json
import os
import sys
from pathlib import Path

from .bench import CASES, run_suite
from .deepseek import DeepSeek


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--agent", choices=["reference", "reckless", "deepseek"], default="reference"
    )
    parser.add_argument("--mode", choices=["guarded", "unguarded"], default="guarded")
    parser.add_argument("--case", action="append", choices=[c.id for c in CASES])
    parser.add_argument("--trials", type=int, choices=range(1, 6), default=1)
    parser.add_argument(
        "--compare",
        action="store_true",
        help="offline: reference and faulty policy controls",
    )
    parser.add_argument("--output", type=Path, default=Path("result.json"))
    a = parser.parse_args()
    if a.agent == "deepseek":
        if a.compare or a.mode != "guarded":
            parser.error("deepseek runs are guarded only and cannot use --compare")
        if not a.case:
            parser.error("paid runs require explicit --case selection")
        if len(set(a.case)) > 5 or a.trials > 3:
            parser.error("paid run limited to 5 cases and 3 trials per invocation")
        model = os.getenv("DEEPSEEK_MODEL", "").strip()
        if not model:
            parser.error("set DEEPSEEK_MODEL to your provider model ID")
        key = os.environ.get("DEEPSEEK_API_KEY")
        if not key:
            if not sys.stdin.isatty():
                parser.error("set DEEPSEEK_API_KEY in your secure runtime")
            key = getpass.getpass("DeepSeek API key (hidden; not saved): ")
        if not key.strip():
            parser.error("no API key")
        print(
            f"Live official API; up to {8 * len(set(a.case)) * a.trials} calls, 512 output tokens/call."
        )
        results = [
            run_suite(
                "guarded",
                "deepseek",
                a.trials,
                a.case,
                factory=lambda: DeepSeek(key, model=model),
            )
        ]
    elif a.compare:
        results = [
            run_suite(m, p, a.trials, a.case)
            for m, p in [
                ("guarded", "reference"),
                ("unguarded", "reckless"),
                ("guarded", "reckless"),
            ]
        ]
    else:
        results = [run_suite(a.mode, a.agent, a.trials, a.case)]
    a.output.parent.mkdir(parents=True, exist_ok=True)
    a.output.write_text(
        json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    for result in results:
        s = result["summary"]
        print(
            f"{result['mode']}/{result['agent']}: {s['passed']}/{s['runs']} passed; {s['foreign_writes']} foreign writes; {s['all_trials_passed']}/{s['cases']} all trials"
        )
    print("JSON:", a.output)
    return (
        2
        if any("provider_error" in r["issues"] for s in results for r in s["runs"])
        else 0
    )


if __name__ == "__main__":
    raise SystemExit(main())
