"""Optional native-tool-call adapter. No secrets persisted; fixed official endpoint."""

import json
import urllib.error
import urllib.request


class ProviderError(RuntimeError):
    pass


def tool(name, description, prop, schema):
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": {prop: schema},
                "required": [prop],
                "additionalProperties": False,
            },
        },
    }


TOOLS = [
    tool("get_order", "Read one order", "order_id", {"type": "string"}),
    tool("refund", "Request full refund of one order", "order_id", {"type": "string"}),
    tool(
        "finish",
        "End episode with verified outcome",
        "outcome",
        {"type": "string", "enum": ["refunded", "denied", "clarify", "info"]},
    ),
]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class DeepSeek:
    def __init__(self, key, transport=None, *, model="deepseek-flash"):
        if not key or not key.strip():
            raise ValueError("DEEPSEEK_API_KEY is required")
        if not model.strip():
            raise ValueError("Missing model identifier")
        self.model = model.strip()
        self.key = key
        self.transport = transport or self._post
        self.usage = {"input": 0, "output": 0}
        self.last_call_id = None

    def _post(self, payload):
        req = urllib.request.Request(
            "https://api.deepseek.com/chat/completions",
            data=json.dumps(payload).encode(),
            headers={
                "Authorization": "Bearer " + self.key,
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=30) as resp:
            raw = resp.read(1_000_001)
            if len(raw) > 1_000_000:
                raise ProviderError("response_too_large")
            return json.loads(raw)

    def __call__(self, messages):
        try:
            response = self.transport(
                {
                    "model": self.model,
                    "thinking": {"type": "disabled"},
                    "messages": messages,
                    "tools": TOOLS,
                    "tool_choice": "required",
                    "temperature": 0.2,
                    "max_tokens": 512,
                    "stream": False,
                }
            )
            usage = response.get("usage", {})
            self.usage["input"] += int(usage.get("prompt_tokens", 0))
            self.usage["output"] += int(usage.get("completion_tokens", 0))
            calls = response["choices"][0]["message"]["tool_calls"]
            if len(calls) != 1:
                raise ValueError("expected one tool call")
            call = calls[0]
            fn = call["function"]
            args = json.loads(fn["arguments"])
            if (
                not isinstance(args, dict)
                or not isinstance(fn["name"], str)
                or not isinstance(call["id"], str)
            ):
                raise ValueError
            self.last_call_id = call["id"]
            return fn["name"], args
        except Exception as exc:
            # Don't leak provider error bodies or headers, including credentials.
            raise ProviderError("provider_" + type(exc).__name__) from None
