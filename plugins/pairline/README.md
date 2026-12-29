# Pairline

Build a server-side client for matched prediction markets on Kalshi, Polymarket US, PredictIt and Gemini Predictions. Pairline supplies contract IDs and verified outcomes. Get prices separately.

[Installation instructions](https://github.com/pairline-dev/pairline-skill#install)

Ask your agent to “Use Pairline to fetch a page of verified matches and show both contract IDs. Run the offline example with sample data.” For continuous sync, ask it to persist checkpoints and test restarts and withdrawals.

The [Python and TypeScript examples](skills/pairline/examples) use synthetic fixtures for offline checks. Live data requires a paid Pairline account. Keep PAIRLINE_API_KEY in your server environment and out of chat. See the [feed contract](skills/pairline/feed.md).
