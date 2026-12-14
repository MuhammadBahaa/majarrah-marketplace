# Orbit Crew Privacy

The plugin has a small helper that runs on your machine with Node.js. It sends no telemetry. Claude Code saves your Saher token in the secure store of your system.

Today the crew has one member, Saher, the code reviewer. When you ask Saher for a review, the helper collects the change of your branch with git, and sends it to the Saher server at `https://saher.majarrahnexus.io`. The server is run by Majarrah Nexus.

## What the helper reads on your machine

| Thing | Why |
| --- | --- |
| The git history and the files of your project | To make the diff from the base branch |
| `gh` or `glab`, when you have them | To find the pull request or merge request of your branch on your git host, and to post the report when you say yes |
| `~/.config/orbit-crew/saher-token`, when it exists | To read your token, when Claude Code does not give it |

The helper does not pass your Saher token to git, gh, glab, or the browser.

## What the server receives

| Value | Why |
| --- | --- |
| The change: the diff from the base branch, the full text of the changed files, the nearest `package.json` files, the names of the two branches, a title, and a description | To review it |
| The names of the files that were not sent, and why | To say in the report what was not reviewed |
| Your Saher token | To check that you may use Saher, and to count your limits |

The helper does not send files that look secret (`.env` files, keys, Terraform variables and state, and the like), binary files, files over 200 KB, files with a path over 500 characters, or files that git does not track.

The helper knows a secret file by its name and path only. It does not look inside a file. A secret that is written inside a normal file is sent with that file, so check your change before you ask for a review.

## What the server does with it

| Point | Detail |
| --- | --- |
| Writing the review | The server gives the change to an AI model, Claude, with the Anthropic API key of Majarrah Nexus. The model writes the report. |
| The change | Kept in the server's memory until the review ends. Not written to a file. |
| The report | Kept in the server's memory for one hour after the review ends, so the same change gives the same report. Then it is deleted. |
| Money count | The server saves how much each token spends in a day, by the token's id, to apply the day limit. |
| Logs | One line for each review: the review id, a stand-in name like `change/my-app#1`, the token's id, the result, and the cost. No token and no code is in it. |
| GitHub and GitLab | The server posts nothing. The plugin posts the report only when you say yes, from your machine, with your own `gh` or `glab`. |

## Claude Code

Claude Code shows the report in your session. That part runs under the terms and privacy policy of Claude Code itself.

## Questions

Ask Majarrah Nexus, who gave you your Saher token.
