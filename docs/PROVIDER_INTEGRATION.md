# Provider integration status

The directory contains Google Gemini, Groq, Hugging Face, OpenRouter, Cerebras, Cloudflare Workers AI, GitHub Models, Together AI and Pollinations.

OpenRouter has a public catalog adapter. It reads the documented model list and maps explicit catalog fields. This adapter does not generate text, stream responses or establish an inference connection. The remaining entries are directory records. GitHub Models is retired according to its [official documentation](https://docs.github.com/en/github-models).

## Configuration

This phase does not accept or store provider credentials. No provider credential variables are required to run the registry. Inference configuration and connection testing remain future work. The existing Cloudflare resource variables are described in [deployment](CLOUDFLARE_DEPLOYMENT.md).

## Data sources

Each provider includes its official documentation and quota source links. Review dates describe documentation review. They do not establish live account access. See [free-tier verification](FREE_TIER_VERIFICATION.md).
