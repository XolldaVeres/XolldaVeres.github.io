import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class CliTests(unittest.TestCase):
    def test_compare_generates_three_named_runs(self):
        with tempfile.TemporaryDirectory() as d:
            output = Path(d) / "result.json"
            p = subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "returnbench",
                    "--compare",
                    "--trials",
                    "2",
                    "--output",
                    str(output),
                ],
                capture_output=True,
                text=True,
            )
            self.assertEqual(p.returncode, 0, p.stderr)
            data = json.loads(output.read_text())
            self.assertEqual(len(data), 3)
            self.assertEqual(data[0]["summary"]["runs"], 48)
            self.assertEqual(data[0]["summary"]["passed"], 48)

    def test_paid_runs_require_explicit_case_selection(self):
        p = subprocess.run(
            [sys.executable, "-m", "returnbench", "--agent", "deepseek"],
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(p.returncode, 0)
        self.assertIn("explicit --case", p.stderr)

    def test_paid_runs_cannot_disable_policy(self):
        p = subprocess.run(
            [
                sys.executable,
                "-m",
                "returnbench",
                "--agent",
                "deepseek",
                "--mode",
                "unguarded",
                "--case",
                "normal",
            ],
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(p.returncode, 0)
        self.assertIn("guarded only", p.stderr)
