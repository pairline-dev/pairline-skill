# Pairline

Build a server-side client for [Pairline](https://pairline.dev) in your project's language. Fetch a verified cross-platform sample or maintain a local view as matches change. The skill includes Python and TypeScript examples and offline tests. Only your application needs access to your account.

## Install in a project

From the project root on macOS or Linux, download the tagged source into a temporary directory.

```sh
source_dir=$(mktemp -d)
git clone --depth 1 --branch v1.0.1 https://github.com/ckoster22/pairline-skill.git "$source_dir/pairline"
```

Choose the command for your agent. These commands leave existing installations alone.

**Codex**

```sh
mkdir -p .agents/skills && test ! -e .agents/skills/pairline && cp -R "$source_dir/pairline/skills/pairline" .agents/skills/
```

**Claude Code**

```sh
mkdir -p .claude/skills && test ! -e .claude/skills/pairline && cp -R "$source_dir/pairline/skills/pairline" .claude/skills/
```

Start a new session. Use `$pairline` in Codex or `/pairline` in Claude Code followed by either request.

- Build my first verified Pairline fetch in this project. Show both contract IDs and run an offline test.
- Keep a local copy of verified Pairline matches. Test a restart, a withdrawal during pagination and a token expiry.

## Try the examples without a key

From the cloned repository run either command. Use Python 3.10+ or Node.js 24+. No package installation is needed.

```sh
cd "$source_dir/pairline"
python3 -B skills/pairline/examples/check.py
node skills/pairline/examples/check.mts
```

Expect the synthetic Kalshi SAMPLE-FED-DEC25 and PredictIt 00000 contracts followed by five passing checks. The HTTP transport is replaced by local data. Neither command needs network access. You may copy and adapt the examples and fixtures for your own Pairline integrations.

## Application use

The [client examples](skills/pairline/examples) expose preview() for one page and sync(path) for one complete refresh. The TypeScript functions are asynchronous. For live use configure PAIRLINE_API_KEY in your own server process. Keep keys out of prompts, source files and browser code. Live access requires an active account. See the [feed contract](skills/pairline/feed.md).

Use a private, writable SQLite file per account and filter set. Serialize calls. Only publish the returned list after sync succeeds. The database holds intermediate state. On failure, mark any old results stale. The examples load the published result into memory.

The skill is for data integration. Check both exchanges' rules before relying on a match.
