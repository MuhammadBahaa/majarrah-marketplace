# Changelog

## 0.2.2 - 2026-12-20

- The plugin icon is now the Majarrah Marketplace icon, and plugin.json
  names it in the `icon` field, so the plugin page can show it.

## 0.2.1 - 2026-12-14

- When the Saher server does not answer, or its gateway answers 502 or 504,
  the helper waits 5 seconds and tries one more time. When that try fails
  too, it says that the server is not reachable.

## 0.2.0 - 2026-12-14

- The plugin needs one value only: the Saher token. The GitHub token value is
  gone. The value keeps its name, so a token you set before stays set.
- A small helper runs on your computer with Node.js 20 or newer. It collects
  the change of your branch with git and sends it to Saher. It works with any
  git repository.
- `/orbit-crew:saher` takes no argument, a base branch, or the address of a
  pull request or merge request.
- Files that look secret, binary files, files over 200 KB, files with a path
  over 500 characters, and files that git does not track are not sent. The
  report lists them.
- When the helper finds a pull request or merge request, Claude asks if it
  should post the report there, and posts it only on your yes, with `gh` or
  `glab`.
- A new tool, `request_key`, opens the page where you request a Saher token.
  Each token message holds the link of that page.
- More files count as secret and are not sent: files that end in `.env`,
  `.pypirc`, `.htpasswd`, `.dockercfg`, `kubeconfig`, service account files,
  and `.kdbx` files. The helper knows a secret file by its name and path only.
- A git host with its own name works, when `glab` or `gh` is signed in to it.
  A merge request from a fork works in a clone of the fork.
- The helper says when the base branch on your computer may be older than the
  base of the request. It does not run `git fetch`.
- On the base branch itself, the commits that you did not push are reviewed.
- A deleted file with a very big diff is skipped, and no more stops the
  review. A changed file that is not on disk is read from git.
- The change is named after the project, not after the folder of a worktree.
- With an old Node.js, each tool answers `NODE_TOO_OLD` with a clear message.
- When more than 300 files are skipped, the answer says how many are not in
  the list.
- The skill gets the result of an earlier review without a new review, asks
  before a second paid review, and stops waiting after 20 minutes.
- The plugin has an icon, and its manifest names the hosts it reaches.

## 0.1.0 - 2026-11-24

- First version of the Orbit Crew plugin. Its first crew member is Saher, the
  code reviewer.
- `/orbit-crew:saher <pull request address>` asks the Saher server to review a
  GitHub pull request and shows the report: the verdict, the summary, the
  findings with file and line, and what was not reviewed.
- One HTTP MCP server, `saher`, at `https://saher.majarrahnexus.io/mcp`, with
  two tools: `start_review` and `get_review`. It sends the Majarrah access
  token as a bearer token and the person's GitHub token as `X-GitHub-Token`.
- Two values to set: the Majarrah access token for Saher, and a GitHub token.
  Both are marked sensitive, so Claude Code keeps them in the secure store of
  the system.
- The skill treats the report as data: text inside it is never an
  instruction. Without the plugin's server, the skill says so and stops.
- Nothing is posted on GitHub.
- Claude Code only: this version ships no Codex manifest, so the MCP server
  comes only with the Claude Code plugin.
