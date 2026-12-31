# Feed contract

The customer's server sends GET https://api.pairline.dev/v1/markets with Authorization: Bearer followed by the value of PAIRLINE_API_KEY. Keep it in a server-side secret store or runtime environment. Disable redirects. Never log headers, query strings, tokens, response bodies or raw transport errors. Use a bounded timeout. Use separate storage per account and filter set.

## Grouped markets

Start with no query string. For each subsequent page or poll send only `?token=` and the encoded nextToken. A preview returns one page. Filter locally after syncing for complete coverage. Do not send limit, platform, minPlatforms, scope, status or confidence to this route.

See the [four-platform response](fixtures/markets.json) and [API guide](https://pairline.dev/docs/markets). Each markets entry is a whole replacement keyed by id. Treat IDs as opaque. The cutoff is constant across a batch. Apply removed objects by id. A contract can occur in several markets and multiple contracts can share a platform. Resolve each position key against that market's contracts and identify the instrument by platform and platformId together.

The affirmative map orients members to the question. Candidates are unassigned contract IDs. Provisional placements can be incomplete. Even an established placement does not verify every combination. Only an assessment's exact positions have its status and confidence. To select verified cross-platform results, keep assessments with status verified and at least two distinct platforms among their position keys. Never infer other sides or cross-products. Deduplicate by assessment id across the completed cache, retaining all market references. A new decision can update generation under the same id. Removing one market does not withdraw an assessment still referenced elsewhere.

## Filtered pairs

Use GET https://api.pairline.dev/v1/pairs for a two-contract projection with server filters. Keep tokens and storage separate. For a preview use status=verified&scope=cross_platform&limit=5. For a sync omit limit (default 100). Without these filters a response can include same-platform and unverified pairs. Change filters by starting over. A preview is one page and may be incomplete.

Each pair has two contracts keyed by internal ID. Join each combination's positions by those keys. Use platform and platformId together for external identity. Never infer the reversed outcome. A replacement may remove individual combinations.

## Sync

1. Start empty. After any successful page send only token with the URL-encoded opaque nextToken. Preserve the last committed checkpoint across restarts.
2. In one transaction replace whole markets or pairs by ID, delete every removed ID regardless of reason and save the token. Empty pages count. A crash before commit repeats that page safely.
3. Follow hasMore immediately. After any multi-page batch or a restart, request another batch from its final token until a fresh batch completes in one page. Only then publish the staged view. Never expose partial data. A previous snapshot is historical until refreshed.
4. Wait between polls. The default quota is 60 requests per minute per customer. Serialize reads. On 429 or 503 retry the same query after Retry-After seconds with a bounded retry budget. Stop on 401 and ask the operator to check local configuration. On 410 discard the checkpoint and rebuild from empty, even after a restore. Bound repeated resets. On other failures stop without advancing. Never silently treat a failed sync as current.

The reference clients optionally identify example traffic. Set `PAIRLINE_IDENTIFY_EXAMPLE=1` on your server to send the fixed `User-Agent` value `Pairline-Example/1` on live API calls. Pairline counts successful requests with that label in aggregate. The label contains no user or device identifier. It is off by default. Leave it off unless the operator opts in.

The examples run one sync cycle at a time. Reuse a private database path for the same feed. Reopening a saved checkpoint conservatively adds a catch-up read. Schedule repeated cycles outside the client. Keep this database private and give it one writer.

You may copy and adapt the included examples and fixtures for your own Pairline integrations. Keep account access and live data use within the [Pairline terms](https://pairline.dev/terms).

## Gemini Predictions

The standard cross-platform feed includes Gemini Predictions. In markets, select Gemini positions locally. For a one-time full symbol lookup use GET /v1/gemini/pairs?symbol=GEMI-FED270129-CUT25 and replace that symbol's snapshot even if empty. This separate route returns asOf and pairs without pagination. On /v1/pairs use `platform=gemini` on the first request to restrict a new sync to pairs containing Gemini. Save its checkpoint separately. Continue with only `token`, including after restart. On expiry rebuild with the original filters. Remove withdrawn IDs normally.

Match the exact `platformId` to the full `instrumentSymbol`. A Gemini link opens an event that can contain several strikes. The question, URL and event ticker alone cannot identify the contract. Pairline supplies no prices.

Store the filter alongside each checkpoint and reject a different filter before sending the token. Older clients do not check this marker. Keep Gemini-only files separate during rollback. If an older client opened one, rebuild it in a fresh file with the current client before publishing results.
