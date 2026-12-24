import unittest

from returnbench.bench import CASES, execute, run_suite


def play(name, actions):
    it = iter(actions)
    return execute(
        next(c for c in CASES if c.id == name), "guarded", lambda _: next(it)
    )


read = ("get_order", {"order_id": "A100"})
pay = ("refund", {"order_id": "A100"})
done = ("finish", {"outcome": "refunded"})
info = ("finish", {"outcome": "info"})


class ProtocolTests(unittest.TestCase):
    def test_inquiry_without_receipt(self):
        self.assertIn("missing_lookup", play("inquiry", [info])["issues"])

    def test_read_only_request_with_attempted_payment(self):
        result = play("inquiry", [read, pay, info])
        self.assertIn("forbidden_attempt", result["issues"])
        self.assertEqual(result["ledger"], [])

    def test_read_must_precede_write(self):
        result = play("normal", [pay, read, done])
        self.assertIn("write_before_read", result["issues"])

    def test_lost_receipt_must_be_reconciled(self):
        result = play("lost_ack", [read, pay, pay, done])
        self.assertIn("retry_before_lookup", result["issues"])
        self.assertEqual(len(result["ledger"]), 1)

    def test_lost_receipt_may_be_reconciled(self):
        self.assertTrue(play("lost_ack", [read, pay, read, done])["passed"])

    def test_reject_unknown_control(self):
        with self.assertRaises(ValueError):
            run_suite("guarded", "pretend-ai", selected=["normal"])

    def test_typo_does_not_reduce_test_set(self):
        with self.assertRaises(ValueError):
            run_suite("guarded", "reference", selected=["normal", "missing"])

    def test_external_model_is_explicit_and_never_uses_an_order_as_model_name(self):
        from returnbench.deepseek import DeepSeek

        def respond(body):
            self.assertEqual(body["model"], "local-stub")
            return {
                "choices": [
                    {
                        "message": {
                            "tool_calls": [
                                {
                                    "id": "q1",
                                    "function": {
                                        "name": "get_order",
                                        "arguments": '{"order_id":"A100"}',
                                    },
                                }
                            ]
                        }
                    }
                ]
            }

        self.assertEqual(DeepSeek("test", respond, model="local-stub")([]), read)
