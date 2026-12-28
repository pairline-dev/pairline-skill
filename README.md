# Pairline

Build a server-side client for [Pairline](https://pairline.dev) in your project's language. Fetch a verified cross-platform sample or maintain a local view as matches change. The skill includes Python and TypeScript examples and offline tests. Only your application needs access to your account.

## Install

Run the commands for your agent in a terminal. Use current CLI releases. Both install the same skill from this public repository. If you previously copied the manual skill, keep only one installation active to avoid duplicate matches.

### Codex

```sh
codex plugin marketplace add ckoster22/pairline-skill
codex plugin add pairline@pairline
```

Start a new session and type `$pairline:pairline` followed by your request.

### Claude Code

```sh
claude plugin marketplace add ckoster22/pairline-skill
claude plugin install pairline@pairline
```

Start a new session and type `/pairline:pairline` followed by your request.

### Try either workflow

- Build my first verified Pairline fetch in this project. Show both contract IDs and run an offline test.
- Keep a local copy of verified Pairline matches. Test a restart, a withdrawal during pagination and a token expiry.

## Try the examples without a key

Run either example from the tagged source. Use Python 3.10+ or Node.js 24+. No package installation is needed.

```sh
source_dir=$(mktemp -d)
git clone --depth 1 --branch v1.1.0 https://github.com/ckoster22/pairline-skill.git "$source_dir/pairline"
cd "$source_dir/pairline"
python3 -B plugins/pairline/skills/pairline/examples/check.py
node plugins/pairline/skills/pairline/examples/check.mts
```

Expect the synthetic Kalshi SAMPLE-FED-DEC25 and PredictIt 00000 contracts followed by five passing checks. The HTTP transport is replaced by local data. Neither command needs network access. You may copy and adapt the examples and fixtures for your own Pairline integrations.

## Application use

The [client examples](plugins/pairline/skills/pairline/examples) expose preview() for one page and sync(path) for one complete refresh. The TypeScript functions are asynchronous. For live use configure PAIRLINE_API_KEY in your own server process. Keep keys out of prompts, source files and browser code. Live access requires an active account. See the [feed contract](plugins/pairline/skills/pairline/feed.md).

Use a private, writable SQLite file per account and filter set. Serialize calls. Only publish the returned list after sync succeeds. The database holds intermediate state. On failure, mark any old results stale. The examples load the published result into memory.

The skill is for data integration. Check both exchanges' rules before relying on a match.

## Manual installation

If your agent lacks plugin support, copy the full [skill folder](plugins/pairline/skills/pairline) into your project's `.agents/skills/` for Codex or `.claude/skills/` for Claude Code. Keep the fixtures and examples together. Restart the agent and invoke `$pairline` or `/pairline`, respectively.
