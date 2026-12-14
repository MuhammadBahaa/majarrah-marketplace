# What to do for each problem code

A tool of the `saher` server answers with a problem as `code` and `message`. Show `message` first. Then find the `code` here.

| Code | What to do |
| --- | --- |
| `NO_TOKEN`, `TOKEN_REFUSED` | Offer to open the request page with `request_key`. The token goes in `/plugin` → `orbit-crew` → Configure options. |
| `NODE_TOO_OLD` | Ask the user to install Node.js 20 or newer, then to start Claude Code again. Stop. |
| `WRONG_SERVER_ADDRESS` | The address in `SAHER_URL` is wrong. Ask the user to fix it, or to remove it. Stop. |
| `NOT_A_REPOSITORY` | Ask for the folder of the project. |
| `GIT_MISSING` | Ask the user to install git. |
| `WRONG_BRANCH` | Ask the user to switch to that branch, or start again without the link. |
| `WRONG_REPOSITORY` | Ask for the folder of that project, or start again without the link. |
| `BASE_NOT_FOUND` | Ask for the base branch. |
| `NO_CHANGES`, `NOTHING_TO_SEND` | There is nothing to review. Stop. |
| `GIT_FAILED` | Git could not read the change. Ask the user to check the repository with `git status`, then try again. |
| `FILE_NOT_READ` | Ask the user to check that file, then try again. |
| `TOO_MANY_FILES`, `CHANGE_TOO_BIG` | Suggest a nearer base branch, or a smaller change. |
| `WRONG_LINK`, `TOOL_MISSING`, `LINK_NOT_READ` | Suggest the base branch instead of the link. |
| `SAHER_STARTING`, `SERVER_NOT_REACHABLE`, `QUEUE_FULL` | Tell the user to try again in a few minutes. Stop. |
| `SERVER_ERROR` | Tell the user to try again later. Stop. |
| `TOO_MANY_REVIEWS` | The token already has two reviews that wait or run. Wait for one to end. |
| `DAY_LIMIT_REACHED` | The money limit for today is reached. Try again after midnight, UTC time. |
| `REVIEW_NOT_FOUND` | Tell the user that Saher keeps a review for one hour. Ask before you start a new review. |
| Any other code | Stop, and tell the user to try again later. |
