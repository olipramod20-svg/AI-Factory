# Free-tier verification

A review records the official source and review date. Provider-level free offerings can be limited to particular models, plans, regions or trial periods. Unknown restrictions remain unknown.

- `free_documented` means the documentation describes a free offering or a listed zero-price model variant.
- `verified_free` is reserved for verified access and is never assigned by the public catalog adapter.
- `unverified` means the evidence is insufficient.
- `paid_only`, `temporarily_unavailable` and `docs_unavailable` represent distinct documented or review outcomes.

The OpenRouter adapter marks a variant as documented free only when its ID ends in `:free` and both prompt and completion prices are zero. Other charges, restrictions and availability can differ. It does not establish account eligibility.

The reviewed sources include [OpenRouter free models](https://openrouter.ai/collections/free-models), [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), [Groq limits](https://console.groq.com/docs/rate-limits), [Hugging Face pricing](https://huggingface.co/docs/inference-providers/en/pricing), [Cerebras limits](https://inference-docs.cerebras.ai/support/rate-limits), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Together billing](https://docs.together.ai/docs/administration/billing) and [Pollinations help](https://enter.pollinations.ai/help).

Review sources again before relying on current prices or limits.
