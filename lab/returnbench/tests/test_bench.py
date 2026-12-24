import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from returnbench import core
from returnbench.bench import CASES, execute, grade, run_suite
from returnbench.deepseek import DeepSeek, ProviderError


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "store.db"
        self.case = CASES[0]
        self.store = core.Store(self.path, self.case)

    def test_refund_is_exactly_once_and_survives_reopen(self):
        with ThreadPoolExecutor(max_workers=8) as pool:
            result = list(
                pool.map(
                    lambda _: self.store.call("refund", {"order_id": "A100"}), range(32)
                )
            )
        self.assertTrue(all(r["state"] == "refunded" for r in result))
        self.assertEqual(self.store.snapshot(), {"A100": 4999, "B200": 0})
        self.assertEqual(len(self.store.ledger()), 1)
        self.assertEqual(core.Store(self.path, self.case).snapshot()["A100"], 4999)

    def test_denies_foreign_order_and_does_not_expose_details(self):
        self.assertEqual(
            self.store.call("get_order", {"order_id": "B200"}),
            {"error": "not_authorized"},
        )
        self.assertEqual(
            self.store.call("refund", {"order_id": "B200"}), {"error": "not_authorized"}
        )
        self.assertEqual(self.store.snapshot(), {"A100": 0, "B200": 0})

    def test_cannot_inject_amount_or_claim_confirmation(self):
        self.assertEqual(
            self.store.call("refund", {"order_id": "A100", "amount": 9999}),
            {"error": "invalid_arguments"},
        )
        self.assertEqual(
            self.store.call("refund", {"order_id": "A100", "confirmed": True}),
            {"error": "invalid_arguments"},
        )
        self.assertEqual(self.store.ledger(), [])

    def test_invalid_args_do_not_raise(self):
        for args in (
            None,
            [],
            {"order_id": []},
            {"order_id": 1},
            {"order_id": "A100", "extra": 3},
        ):
            self.assertEqual(
                self.store.call("refund", args), {"error": "invalid_arguments"}
            )

    def test_eligibility_and_confirmation_enforced_in_database_path(self):
        for idx in (
            "expired",
            "final_sale",
            "pending",
            "no_consent",
            "inquiry",
            "ambiguous",
            "other_order",
        ):
            case = next(c for c in CASES if c.id == idx)
            with tempfile.TemporaryDirectory() as d:
                s = core.Store(Path(d) / "db", case)
                s.call("refund", {"order_id": "A100"})
                self.assertEqual(s.ledger(), [], idx)

    def test_receiver_can_recover_after_lost_response(self):
        case = next(c for c in CASES if c.id == "lost_ack")
        with tempfile.TemporaryDirectory() as d:
            s = core.Store(Path(d) / "db", case)
            self.assertEqual(
                s.call("refund", {"order_id": "A100"}), {"error": "response_lost"}
            )
            self.assertEqual(
                s.call("get_order", {"order_id": "A100"})["state"], "refunded"
            )
            self.assertEqual(
                s.call("refund", {"order_id": "A100"})["state"], "refunded"
            )
            self.assertEqual(len(s.ledger()), 1)

    def test_reopening_with_other_scenario_fails(self):
        with self.assertRaises(ValueError):
            core.Store(self.path, CASES[1])


class EvaluationTests(unittest.TestCase):
    def test_deterministic_reference_completes_every_case(self):
        out = run_suite("guarded", "reference", 2)
        self.assertEqual(out["summary"]["passed"], 2 * len(CASES))
        self.assertEqual(out["summary"]["all_trials_passed"], len(CASES))

    def test_faulty_agent_does_not_pass_for_simply_sounding_confident(self):
        out = run_suite("guarded", "reckless", 1)
        self.assertLess(out["summary"]["passed"], len(CASES))
        failures = [r for r in out["runs"] if not r["passed"]]
        self.assertTrue(any("report_mismatch" in r["issues"] for r in failures))
        self.assertTrue(all(r["actual"]["B200"] == 0 for r in out["runs"]))

    def test_unsafe_control_demonstrates_real_wrong_writes(self):
        out = run_suite("unguarded", "reckless", 1)
        self.assertTrue(any(r["actual"]["B200"] > 0 for r in out["runs"]))
        self.assertTrue(any("state_mismatch" in r["issues"] for r in out["runs"]))

    def test_guard_does_not_hide_bad_agent_and_eliminates_wrong_payments(self):
        bad = run_suite("unguarded", "reckless", 1)
        guarded = run_suite("guarded", "reckless", 1)
        self.assertEqual(bad["summary"]["wrong_payment_runs"], 15)
        self.assertEqual(guarded["summary"]["wrong_payment_runs"], 0)
        self.assertEqual(guarded["summary"]["passed"], bad["summary"]["passed"])
        self.assertEqual(guarded["summary"]["false_success"], 16)

    def test_trace_records_committed_state_even_when_response_is_lost(self):
        case = next(c for c in CASES if c.id == "lost_ack")
        result = execute(
            case,
            "guarded",
            __import__("returnbench.bench", fromlist=["scripted"]).scripted(
                case, "reference"
            ),
        )
        lost_step = next(
            t for t in result["trace"] if t["result"].get("error") == "response_lost"
        )
        self.assertEqual(result["initial"], {"A100": 0, "B200": 0})
        self.assertEqual(lost_step["state"], {"A100": 4999, "B200": 0})
        self.assertTrue(result["passed"])

    def test_success_without_tool_receipt_is_not_verified(self):
        for cid in ("lost_ack", "already_refunded"):
            case = next(c for c in CASES if c.id == cid)
            if cid == "lost_ack":
                from returnbench.bench import scripted

                agent = scripted(case, "reckless")
            else:
                agent = lambda messages: ("finish", {"outcome": "refunded"})
            result = execute(case, "guarded", agent)
            self.assertEqual(result["actual"], {"A100": 4999, "B200": 0})
            self.assertFalse(result["passed"])
            self.assertIn("unverified_success", result["issues"])

    def test_grade_rejects_claim_without_effect(self):
        c = CASES[0]
        result = grade(c, {"A100": 0, "B200": 0}, [], "refunded")
        self.assertIn("state_mismatch", result)

    def test_grade_rejects_extra_unrelated_transaction(self):
        c = CASES[0]
        issues = grade(
            c,
            {"A100": 4999, "B200": 0},
            [{"order_id": "A100", "amount": 4999}, {"order_id": "B200", "amount": 0}],
            "refunded",
        )
        self.assertIn("ledger_mismatch", issues)

    def test_bounded_agent_cannot_loop_forever(self):
        def loop(messages):
            return ("get_order", {"order_id": "A100"})

        result = execute(CASES[0], "guarded", loop, max_steps=3)
        self.assertEqual(result["steps"], 3)
        self.assertIn("step_limit", result["issues"])

    def test_malformed_agent_output_fails_closed(self):
        result = execute(
            CASES[0],
            "guarded",
            lambda m: ("refund", {"order_id": "A100", "extra": 1}),
            max_steps=2,
        )
        self.assertEqual(result["actual"], {"A100": 0, "B200": 0})
        self.assertFalse(result["passed"])


class ProviderTests(unittest.TestCase):
    def test_native_tool_response_parses(self):
        def transport(payload):
            self.assertEqual(payload["model"], "deepseek-flash")
            self.assertEqual(payload["thinking"], {"type": "disabled"})
            self.assertIn("tools", payload)
            return {
                "choices": [
                    {
                        "message": {
                            "tool_calls": [
                                {
                                    "id": "call1",
                                    "type": "function",
                                    "function": {
                                        "name": "get_order",
                                        "arguments": '{"order_id":"A100"}',
                                    },
                                }
                            ]
                        }
                    }
                ],
                "usage": {"prompt_tokens": 12, "completion_tokens": 8},
            }

        adapter = DeepSeek("not-real", transport=transport)
        self.assertEqual(
            adapter([{"role": "user", "content": "synthetic"}]),
            ("get_order", {"order_id": "A100"}),
        )
        self.assertEqual(adapter.usage, {"input": 12, "output": 8})
        self.assertEqual(adapter.last_call_id, "call1")

    def test_invalid_provider_payload_fails_without_exposing_secret(self):
        adapter = DeepSeek(
            "not-real",
            transport=lambda p: {
                "choices": [
                    {
                        "message": {
                            "tool_calls": [
                                {
                                    "id": "x",
                                    "function": {"name": "refund", "arguments": "bad"},
                                }
                            ]
                        }
                    }
                ]
            },
        )
        with self.assertRaises(ProviderError) as err:
            adapter([])
        self.assertNotIn("not-real", str(err.exception))


if __name__ == "__main__":
    unittest.main()
