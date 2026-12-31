# Pairline

Start with [GET /v1/markets](https://pairline.dev/docs/markets) to see grouped contracts and their direct assessments. Pass no parameters on the first request and only token afterward. Apply filters locally. Use /v1/pairs for server-filtered pairs and /v1/gemini/pairs for symbol snapshots.

Match prediction markets across Kalshi, Polymarket US, PredictIt and Gemini Predictions with the [Pairline API](https://pairline.dev). Build a server-side client in your project's language. Fetch a verified cross-platform sample or maintain a local view as matches change. The skill includes Python and TypeScript examples and offline tests. Only your application needs access to your account.

## Install

Choose one method per agent. Every option uses the same skill. Remove any previous manual copy first. A project skill in `.agents/skills/` is shared by several agents. Skip native installs for agents already loading that copy.

### Universal skill

From your project directory, run the [Skills CLI](https://skills.sh) with Node.js and Git installed. Select your agent and project scope when prompted.

```sh
npx skills add pairline-dev/pairline-skill --skill pairline
```

Start a new session and ask “Use Pairline to build a verified prediction market fetch and test it offline.” This also works with agents that read project skills from `.agents/skills/`. For a native plugin, use one of the following options instead.

### Codex

```sh
codex plugin marketplace add pairline-dev/pairline-skill
codex plugin add pairline@pairline
```

Start a new session and type `$pairline:pairline` followed by your request.

### Claude Code

```sh
claude plugin marketplace add pairline-dev/pairline-skill
claude plugin install pairline@pairline
```

Start a new session and type `/pairline:pairline` followed by your request.

### Antigravity and Cursor native plugins

Clone once into a fresh directory. Run the following commands from the parent of the clone in a macOS or Linux shell.

```sh
git clone --depth 1 --branch v1.4.0 https://github.com/pairline-dev/pairline-skill.git
```

For **Antigravity**, install the local plugin with the Antigravity CLI. Start a new session and type `/pairline` followed by your request.

```sh
agy plugin install "$PWD/pairline-skill/plugins/pairline"
agy plugin list
```

For **Cursor**, install the plugin in the local plugins folder and restart Cursor. The copy command stops if a Pairline installation already exists. Ask “Use Pairline to test a verified fetch offline.”

```sh
mkdir -p "$HOME/.cursor/plugins/local" &&
  mkdir "$HOME/.cursor/plugins/local/pairline" &&
  cp -R pairline-skill/plugins/pairline/. "$HOME/.cursor/plugins/local/pairline/"
```

To load it for one Cursor CLI session without installing a persistent copy, run `agent --plugin-dir "$PWD/pairline-skill/plugins/pairline"`.

These local installs are snapshots. To remove the Antigravity copy, run `agy plugin uninstall pairline`. For Cursor, move the `pairline` directory you created out of `~/.cursor/plugins/local/` and restart Cursor. To update, remove the old copy and repeat the install from a fresh clone of the new release. Move any incomplete Cursor copy aside before retrying.

### Try either workflow

- Build my first verified Pairline fetch in this project. Show all contracts and direct assessments and run an offline test.
- Keep a local copy of verified Pairline matches. Test a restart, a withdrawal during pagination and a token expiry.

## Try the examples without a key

Run either example from the tagged source. Use Python 3.10+ or Node.js 24+. No package installation is needed.

```sh
source_dir=$(mktemp -d)
git clone --depth 1 --branch v1.4.0 https://github.com/pairline-dev/pairline-skill.git "$source_dir/pairline"
cd "$source_dir/pairline"
python3 -B plugins/pairline/skills/pairline/examples/check.py
node plugins/pairline/skills/pairline/examples/check.mts
```

Expect the synthetic Kalshi SAMPLE-FED-DEC25 and PredictIt 00000 contracts and a Gemini Predictions example. Both clients also test a grouped four-platform response with three direct assessments. The HTTP transport is replaced by local data. Neither command needs network access. You may copy and adapt the examples and fixtures for your own Pairline integrations.

## Application use

The [client examples](plugins/pairline/skills/pairline/examples) in `markets.py` and `markets.mts` expose `preview()` for one page, `sync(path)` for one complete refresh and `assessments(markets)` to deduplicate direct evidence while retaining market references. Use verified(markets) for verified cross-platform evidence. Keep the matching `client.py` or `client.mts` alongside them for shared transport and the separate pairs workflow. The TypeScript functions are asynchronous. For live use configure PAIRLINE_API_KEY in your own server process. Keep keys out of prompts, source files and browser code. Live access requires an active account. See the [feed contract](plugins/pairline/skills/pairline/feed.md).

The reference clients optionally identify example traffic. Set `PAIRLINE_IDENTIFY_EXAMPLE=1` on your server to send the fixed `User-Agent` value `Pairline-Example/1` on live API calls. Pairline counts successful requests with that label in aggregate. The label contains no user or device identifier. It is off by default. Leave it off unless the operator opts in.

The default feed includes Gemini Predictions. For just Gemini pairs in the separate client module, use the v1.3.0 or later reference clients. Use Python `preview(gemini=True)` and `sync("gemini.db", gemini=True)` or TypeScript `preview(undefined, undefined, true)` and `sync("gemini.db", undefined, undefined, true)`. Choose a separate file when changing filters. Never open a Gemini-only file with a client older than v1.3.0, including during rollback. On token expiry it can silently refill the file with all platforms even when sync succeeds. If an older client opened the file or any pair lacks a Gemini leg, stop publishing, mark prior results stale and rebuild in a fresh file with the Gemini filter enabled on v1.3.0 or later. Finding only Gemini pairs cannot rule out an incorrect checkpoint.

Use a private, writable SQLite file per account and filter set. Serialize calls. Only publish the returned list after sync succeeds. The database holds intermediate state. On failure, mark any old results stale. The examples load the published result into memory.

The skill is for data integration. Check all relevant exchanges' rules before relying on a match.

## Manual installation

If your agent lacks plugin support, copy the full [skill folder](plugins/pairline/skills/pairline) into your project's `.agents/skills/` for Codex or `.claude/skills/` for Claude Code. Keep the fixtures and examples together. Restart the agent and invoke `$pairline` or `/pairline`, respectively.
