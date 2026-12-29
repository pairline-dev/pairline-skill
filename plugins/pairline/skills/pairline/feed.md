# Feed contract

The customer's server sends GET https://api.pairline.dev/v1/pairs with Authorization: Bearer followed by the value of PAIRLINE_API_KEY. Keep it in a server-side secret store or runtime environment. Disable redirects. Never log headers, query strings, tokens, response bodies or raw transport errors. Use a bounded timeout. Use separate storage per account and filter set.

For a preview use status=verified&scope=cross_platform&limit=5. For a sync omit limit (default 100). Without these filters a response can include same-platform and unverified pairs. Change filters by starting over. A preview is one page and may be incomplete.

Each pair has two contracts keyed by internal ID. Join each combination's positions by those keys. Use platform and platformId together for external identity. Never infer the reversed outcome. A replacement may remove individual combinations.

The standard feed can return `kalshi`, `polymarket_us`, `predictit` and `gemini`. For Gemini Predictions the contract's `platformId` is its full instrument symbol. The event URL is shared by multiple outcomes. Keep the symbol when displaying or storing a match. To follow only Gemini pairs, start with `status=verified&scope=cross_platform&platform=gemini` and reuse that exact query whenever rebuilding after a 410. Store the pairs and checkpoint in a separate database for that subscription. The default verified cross-platform request already includes Gemini.

## Sync

1. Start empty. After any successful page send only token with the URL-encoded opaque nextToken. Preserve the last committed checkpoint across restarts.
2. In one transaction replace whole pairs by ID, delete every removed ID regardless of reason and save the token. Empty pages count. A crash before commit repeats that page safely.
3. Follow hasMore immediately. After any multi-page batch or a restart, request another batch from its final token until a fresh batch completes in one page. Only then publish the staged view. Never expose partial data. A previous snapshot is historical until refreshed.
4. Wait between polls. The default quota is 60 requests per minute per customer. Serialize reads. On 429 or 503 retry the same query after Retry-After seconds with a bounded retry budget. Stop on 401 and ask the operator to check local configuration. On 410 discard the checkpoint and rebuild from empty, even after a restore. Bound repeated resets. On other failures stop without advancing. Never silently treat a failed sync as current.

The reference clients optionally identify example traffic. Set `PAIRLINE_IDENTIFY_EXAMPLE=1` on your server to send the fixed `User-Agent` value `Pairline-Example/1` on live API calls. Pairline counts successful requests with that label in aggregate. The label contains no user or device identifier. It is off by default. Leave it off unless the operator opts in.

The examples run one sync cycle at a time. Reuse a private database path for the same feed. Reopening a saved checkpoint conservatively adds a catch-up read. Schedule repeated cycles outside the client. Keep this database private and give it one writer.

You may copy and adapt the included examples and fixtures for your own Pairline integrations. Keep account access and live data use within the [Pairline terms](https://pairline.dev/terms).
