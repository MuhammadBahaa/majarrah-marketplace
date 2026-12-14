# Changelog

## 0.2.0 - 2026-12-12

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
