"""Generate the compact, timing-independent trace data used by the static reader."""

import json
from pathlib import Path

from returnbench.bench import run_suite


def export():
    variants = [
        ("unguarded", "reckless"),
        ("guarded", "reckless"),
        ("guarded", "reference"),
    ]
    data = []
    for mode, agent in variants:
        suite = run_suite(mode, agent)
        summary = suite["summary"]
        summary.pop("median_elapsed_ms")
        print(mode, agent, summary)
        data.append(
            {
                "mode": mode,
                "agent": agent,
                "summary": summary,
                "dataset": suite["dataset_sha256"],
                "runs": [
                    dict(
                        request=r["request"],
                        case=r["case"],
                        expected=r["expected"],
                        report=r["report"],
                        ledger=r["ledger"],
                        initial=r["initial"],
                        issues=r["issues"],
                        actual=r["actual"],
                        trace=[
                            [
                                t["tool"],
                                t["args"].get("order_id"),
                                t["result"],
                                t["state"],
                            ]
                            for t in r["trace"]
                        ],
                    )
                    for r in suite["runs"]
                ],
            }
        )
    return (
        "window.TRACES = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    Path(__file__).with_name("runs.js").write_text(export(), encoding="utf-8")
