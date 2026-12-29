# Pairline

Match prediction markets across Kalshi, Polymarket US and PredictIt with the [Pairline API](https://pairline.dev). Build a server-side client in your project's language. Fetch a verified cross-platform sample or maintain a local view as matches change. The skill includes Python and TypeScript examples and offline tests. Only your application needs access to your account.

## Install

### Gemini Predictions candidate · offline only

Gemini support is pending production rollout. The candidate uses the standard paid feed and requires no extra enrollment. To test the synthetic examples in a clean directory, use Python 3.10+ and Node.js 24+. No API key is needed.

```sh
git clone --no-checkout https://github.com/pairline-dev/pairline-skill.git pairline-candidate
cd pairline-candidate
git checkout --detach 83059ad758ded5e4f91dd9a2730ea8d36449f3a9
python3 -B plugins/pairline/skills/pairline/examples/check.py
node plugins/pairline/skills/pairline/examples/check.mts
```

Expect six passing checks, including a Gemini withdrawal. The following marketplace commands use the repository default branch. The tagged install examples use v1.2.2. Neither selects the candidate commit.

### Standard installation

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
git clone --depth 1 --branch v1.2.2 https://github.com/pairline-dev/pairline-skill.git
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

- Build my first verified Pairline fetch in this project. Show both contract IDs and run an offline test.
- Keep a local copy of verified Pairline matches. Test a restart, a withdrawal during pagination and a token expiry.

## Try the examples without a key

Run either example from the tagged source. Use Python 3.10+ or Node.js 24+. No package installation is needed.

```sh
source_dir=$(mktemp -d)
git clone --depth 1 --branch v1.2.2 https://github.com/pairline-dev/pairline-skill.git "$source_dir/pairline"
cd "$source_dir/pairline"
python3 -B plugins/pairline/skills/pairline/examples/check.py
node plugins/pairline/skills/pairline/examples/check.mts
```

Expect the synthetic Kalshi SAMPLE-FED-DEC25 and PredictIt 00000 contracts followed by five passing checks. The HTTP transport is replaced by local data. Neither command needs network access. You may copy and adapt the examples and fixtures for your own Pairline integrations.

## Application use

The [client examples](plugins/pairline/skills/pairline/examples) expose preview() for one page and sync(path) for one complete refresh. The TypeScript functions are asynchronous. For live use configure PAIRLINE_API_KEY in your own server process. Keep keys out of prompts, source files and browser code. Live access requires an active account. See the [feed contract](plugins/pairline/skills/pairline/feed.md).

The reference clients optionally identify example traffic. Set `PAIRLINE_IDENTIFY_EXAMPLE=1` on your server to send the fixed `User-Agent` value `Pairline-Example/1` on live API calls. Pairline counts successful requests with that label in aggregate. The label contains no user or device identifier. It is off by default. Leave it off unless the operator opts in.

Use a private, writable SQLite file per account and filter set. Serialize calls. Only publish the returned list after sync succeeds. The database holds intermediate state. On failure, mark any old results stale. The examples load the published result into memory.

The skill is for data integration. Check both exchanges' rules before relying on a match.

## Manual installation

If your agent lacks plugin support, copy the full [skill folder](plugins/pairline/skills/pairline) into your project's `.agents/skills/` for Codex or `.claude/skills/` for Claude Code. Keep the fixtures and examples together. Restart the agent and invoke `$pairline` or `/pairline`, respectively.
