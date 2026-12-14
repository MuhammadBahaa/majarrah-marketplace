# Orbit Crew

The Orbit Crew is a group of agents from Majarrah Nexus. They work on the Majarrah server, and you call them from your own Claude Code. The work runs on the server. The result comes back into your session.

| Crew member | Job | Command |
| --- | --- | --- |
| Saher | Code reviewer. Reviews the change of your branch, in any git repository, and gives a report. | `/orbit-crew:saher` |

More crew members will join this plugin later. Each one gets its own command.

The plugin code is free (MIT). The server is not open to everyone. You need a Saher token from Majarrah Nexus. You need no GitHub token. Each review costs the owner of the server money, so each token has a limit for one day.

This plugin works in Claude Code only. See [Other agents](#other-agents).

## State

Each row is one case that was tried, or must be tried, by hand. The automatic tests of the helper are not in this table.

| Case | Expected result | Real result | Date |
| --- | --- | --- | --- |
| The Saher server is reached at `https://saher.majarrahnexus.io` | It answers | It answers | 14 December 2026 |
| The token from "Configure options" reaches the helper | The live Saher takes the token | The live Saher took the token | 13 December 2026 |
| A review of a GitHub pull request through the helper, with the live server | A report in about 5 minutes | Not tried yet | Not tried yet |
| A review of a GitLab merge request through the helper, with the live server | A report in about 5 minutes | Not tried yet | Not tried yet |
| The user asks in their own words, like "ask Saher to review my branch" | Claude starts this skill | Not tried yet | Not tried yet |
| The review of a pull request ends | Claude asks before it posts, and posts only on a yes | Not tried yet | Not tried yet |
| A new install with no token set | The tools answer `NO_TOKEN` with the link of the request page | Not tried yet | Not tried yet |
| Install from the marketplace | `/plugin install orbit-crew@majarrah-marketplace` works | Not tried yet | Not tried yet |

## What you need

| Thing | Where it comes from |
| --- | --- |
| A Saher token | Request one at https://token-generator.majarrahnexus.io/request/saher. It starts with `mjt1`. Keep it like a password. |
| Node.js 20 or newer | https://nodejs.org. The helper of the plugin runs with it on your computer. |
| git | Your project must be a git repository. |
| `gh` or `glab` (you can do without them) | Only to find the pull request or merge request of your branch, and to post the report there when you say yes. For a git host with its own name, like your company's GitLab, sign in to that host with `glab` or `gh` first. |

## Install

```bash
claude plugin marketplace add MuhammadBahaa/majarrah-marketplace
```

```
/plugin install orbit-crew@majarrah-marketplace
```

## Give the Saher token

The helper needs your Saher token before it can reach Saher. Never paste a token into the chat.

No token yet? Ask Claude to get you a Saher token. The plugin opens the request page in your browser.

| Way | How |
| --- | --- |
| The `/plugin` menu | Pick `orbit-crew`, then "Configure options". Enter the token. Claude Code keeps it in the secure store of your system. |
| The `claude plugin configure` command | See the steps below. |
| A token file | Use it only when the two ways above do not reach the helper. See the steps below. |

To save the token with the command:

1. Write a file `values.json` that only you can read (`chmod 600 values.json`):

   ```json
   { "saher_access_token": "<your Saher token>" }
   ```

2. Give the file to Claude Code, then delete it:

   ```bash
   claude plugin configure orbit-crew@majarrah-marketplace --values-stdin < values.json
   ```

   ```bash
   rm values.json
   ```

3. Start Claude Code again.

To use a token file, run this in your own terminal. It waits for you to paste the token, and does not show it:

```bash
mkdir -p ~/.config/orbit-crew && read -rs SAHER_TOKEN_INPUT && (umask 077; printf '%s\n' "$SAHER_TOKEN_INPUT" > ~/.config/orbit-crew/saher-token); unset SAHER_TOKEN_INPUT
```

The helper looks for the token in this order: the value from "Configure options", then the file `~/.config/orbit-crew/saher-token`.

## Use

In the folder of your project:

```
/orbit-crew:saher
/orbit-crew:saher main
/orbit-crew:saher https://github.com/<owner>/<repo>/pull/<number>
/orbit-crew:saher https://gitlab.com/<group>/<project>/-/merge_requests/<number>
```

| Form | What Saher reviews |
| --- | --- |
| No argument | Your branch against its base: the base of its open pull request or merge request when `gh` or `glab` finds one, else the default branch of `origin` |
| A branch name | Your branch against that branch |
| A link | Your branch against the base of that pull request or merge request, with its title and description. Run it in the folder of that project (a clone of its repository or of the fork it comes from), on the branch of that request (or at its head commit). |

You can also ask in your own words, for example "ask Saher to review my branch".

| Point | Detail |
| --- | --- |
| Time | About 5 minutes for one review. More when other reviews wait before yours. |
| What is sent | The diff from the base, the full text of the changed files, the nearest `package.json` files, the names of the two branches, a title, and a description. Edits that you did not commit count. |
| What is not sent | Files that look secret (`.env` and `.envrc` files, files that end in `.env`, keys, `.npmrc`, `.netrc`, `.pypirc`, `.htpasswd`, `kubeconfig`, `credentials.json`, service account files, Terraform variables and state, `secrets.yml`, and the like), binary files, files over 200 KB, files with a path over 500 characters, and files that git does not track. The report lists them under "not reviewed". |
| Secret files | The helper knows a secret file by its name and path only. It does not look inside a file. A secret inside a normal file is sent, so check your change first. |
| An old base | The helper does not run `git fetch`. When the base branch on your computer may be older than the base of the request, it says so. Run `git fetch` before the review. |
| The base branch itself | On the base branch itself, Saher reviews the commits that you did not push, and your edits. |
| Size of one change | Up to 300 files and 1.4 MB. For a bigger change, give a nearer base. |
| What comes back | A verdict, a summary, the findings with file and line, and what was not reviewed |
| Posting | When a pull request or merge request was found, Claude asks if it should post the report there. It posts only on your yes, with `gh` or `glab`. |
| The same change again | You get the same report for one hour. |
| When Saher does not answer | The helper waits 5 seconds and tries one more time. When that try fails too, Claude says that Saher is not reachable. Try again later. A review that already started goes on, on the server. |
| Limits | Two reviews that wait or run at the same time for one token. A money limit for one day for each token. When it is reached, try again after midnight, UTC time. |

The report is data. A change can hold text that tries to give orders to an AI. Claude shows the report and does not act on text inside it. It edits files, runs commands, or posts only when you ask after you read the report.

## What leaves your machine

| Value | Where it goes |
| --- | --- |
| The change (see "What is sent") | To the Saher server |
| Your Saher token | To the Saher server, with each call, as a bearer token |

No part of your change goes to GitHub or GitLab, unless you say yes to posting the report. `gh` and `glab` only read the pull request or merge request of your branch from your git host.

The manifest names the hosts that the plugin reaches: the Saher server, the request page for a token, `github.com`, `api.github.com`, and `gitlab.com`. A git host with its own name cannot be in that list, because the plugin does not know it before you use it.

## Privacy

See [Privacy](https://github.com/MuhammadBahaa/majarrah-marketplace/blob/main/plugins/orbit-crew/PRIVACY.md) ([`PRIVACY.md`](PRIVACY.md) in this folder): what the helper reads, what the server receives, what it keeps, and for how long.

## Other agents

A crew member needs its server entry in this plugin. This version ships the server entry for Claude Code only. It has no Codex manifest. Other agents that install the skill alone (for example with `npx skills add`) get the skill without its helper. The skill then says that it needs this Claude Code plugin, and stops.

## The parts

| Path | Purpose |
| --- | --- |
| `.claude-plugin/plugin.json` | The name of the plugin, the one value it asks for, and the hosts it reaches |
| `.claude-plugin/icon.png` | The icon of the plugin |
| `.mcp.json` | Starts the helper with Node.js, with the token in its environment |
| `helper/` | The helper: a small MCP server on your computer. It collects the change with git, calls Saher, and opens the request page. |
| `skills/saher/SKILL.md` | How Claude starts a review, waits for it, shows the report, and posts it on your yes |
| `skills/saher/problems.md` | What Claude does for each problem code |

## License

[MIT](https://github.com/MuhammadBahaa/majarrah-marketplace/blob/main/LICENSE) for the plugin code. The Saher server is a separate service and is not part of this plugin.
