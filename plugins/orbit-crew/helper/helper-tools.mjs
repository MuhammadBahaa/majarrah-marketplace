import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { problemOf } from "./problem.mjs";
import {
  collectChange,
  defaultBranchOf,
  headCommitOf,
  localBranchOf,
  matchesPullRequestOf,
  oldBaseHintText,
  repositoryTopOf,
  untrackedHintText,
} from "./collect-change.mjs";
import { findPullRequest, isRequestOfFolder } from "./pull-request.mjs";
import { openInBrowser, runProgram } from "./run-program.mjs";
import { createSaherCall } from "./saher-call.mjs";

export const defaultSaherUrl = "https://saher.majarrahnexus.io/mcp";
export const defaultRequestUrl = "https://token-generator.majarrahnexus.io/request/saher";

const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const oldestNodeMajor = 20;

export const toolList = [
  {
    name: "review_change",
    title: "Review a change with Saher",
    description:
      "Collect the change of the current git branch on this computer and send it to Saher for a review. It answers at once with a reviewId. A review takes about 5 minutes and costs money, so call this only when the user asked for a review.",
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The working folder, inside the git repository of the project" },
        base: { type: "string", description: "The base branch to compare with. Leave it out to find it." },
        link: {
          type: "string",
          description: "The address of a pull request or merge request of this branch. Leave it out when there is none.",
        },
      },
      required: ["folder"],
      additionalProperties: false,
    },
  },
  {
    name: "get_review",
    title: "Get a review",
    description:
      "Get the state of a Saher review, and the report when it is done. One call waits up to 50 seconds. Call it again while the state is queued or running.",
    inputSchema: {
      type: "object",
      properties: {
        reviewId: { type: "string", description: "The reviewId that review_change gave" },
        format: {
          type: "string",
          enum: ["report", "post"],
          description: "report (the default) gives the report. post gives postText, the report as one comment to post.",
        },
      },
      required: ["reviewId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "request_key",
    title: "Request a Saher token",
    description:
      "Open the page where a person requests a Saher token, in the browser. Use it when the user asks for a token, or has none.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

export function createHelperTools({
  env = process.env,
  run = runProgram,
  fetchImpl = globalThis.fetch,
  openUrl = openInBrowser,
  readTokenFile = readDefaultTokenFile,
  nodeVersion = process.versions.node,
} = {}) {
  const requestUrl = requestUrlOf(env.SAHER_REQUEST_URL);

  async function saherCall() {
    const url = saherUrlOf(env.SAHER_URL);
    if (url === undefined) {
      return problemOf(
        "WRONG_SERVER_ADDRESS",
        "SAHER_URL must be an https address, or an http address on this computer.",
      );
    }
    const token = await tokenOf(env, readTokenFile);
    if (token === undefined) {
      return problemOf(
        "NO_TOKEN",
        `No Saher token is set. Request one at ${requestUrl}. Then set it in /plugin → orbit-crew → Configure options.`,
      );
    }
    return { ok: true, callTool: createSaherCall({ url, token, requestUrl, fetchImpl }) };
  }

  async function reviewChange(input) {
    const saher = await saherCall();
    if (!saher.ok) {
      return problemAnswer(saher.problem);
    }
    const folder = textOf(input.folder);
    if (folder !== "" && !(await folderExists(folder))) {
      return problemAnswer({ code: "NOT_A_REPOSITORY", message: `${folder} was not found.` });
    }
    const repository = folder === "" ? {} : await repositoryTopOf(folder, run);
    if (repository.gitMissing === true) {
      return problemAnswer({ code: "GIT_MISSING", message: "Git was not found. Install git, then try again." });
    }
    const { top } = repository;
    if (top === undefined) {
      return problemAnswer({
        code: "NOT_A_REPOSITORY",
        message: `${folder === "" ? "The working folder" : folder} is not inside a git repository.`,
      });
    }
    const link = optionalText(input.link);
    const found = await findPullRequest({ folder: top, link, run });
    if (!found.ok) {
      return problemAnswer(found.problem);
    }
    const { pullRequest } = found;
    const refusal = link === undefined || pullRequest === undefined ? undefined : await linkRefusalOf(top, pullRequest, run);
    if (refusal !== undefined) {
      return problemAnswer(refusal);
    }
    const base = optionalText(input.base) ?? pullRequest?.baseRef ?? (await defaultBranchOf(top, run));
    const baseCommit = base === pullRequest?.baseRef ? pullRequest.baseCommit : "";
    const collected = await collectChange({ top, baseName: base, pullRequest, baseCommit, run });
    if (!collected.ok) {
      return problemAnswer(collected.problem);
    }
    const called = await saher.callTool("start_change_review", { change: collected.change });
    if (!called.ok) {
      return problemAnswer(called.problem);
    }
    if (called.answer.ok === false) {
      return { isError: true, payload: called.answer };
    }
    const { files, skipped } = collected.change;
    const { skippedNotListed, untrackedSkipped, baseMayBeOld } = collected;
    const sameAsRequest = base === pullRequest?.baseRef && !baseMayBeOld && (await matchesPullRequestOf(top, pullRequest, run));
    const hints = [...(untrackedSkipped ? [untrackedHintText] : []), ...(baseMayBeOld ? [oldBaseHintText] : [])];
    return {
      isError: false,
      payload: {
        ...called.answer,
        base,
        filesSent: files.length,
        skipped,
        ...(skippedNotListed > 0 ? { skippedNotListed } : {}),
        pullRequest: pullRequest === undefined ? null : linkFactsOf(pullRequest),
        ...(pullRequest === undefined ? {} : { matchesPullRequest: sameAsRequest }),
        ...(hints.length > 0 ? { hint: hints.join(" ") } : {}),
      },
    };
  }

  async function getReview(input) {
    const saher = await saherCall();
    if (!saher.ok) {
      return problemAnswer(saher.problem);
    }
    const args = { reviewId: textOf(input.reviewId), ...(input.format === "post" ? { format: "post" } : {}) };
    const called = await saher.callTool("get_review", args);
    if (!called.ok) {
      return problemAnswer(called.problem);
    }
    return { isError: called.answer.ok === false, payload: called.answer };
  }

  async function requestKey() {
    const opened = await openUrl(requestUrl).catch(() => false);
    const message = opened
      ? `The request page is open in your browser: ${requestUrl}`
      : `Open this page in your browser to request a Saher token: ${requestUrl}`;
    return { isError: false, payload: { ok: true, url: requestUrl, opened, message } };
  }

  const handlers = new Map([
    ["review_change", reviewChange],
    ["get_review", getReview],
    ["request_key", requestKey],
  ]);

  return {
    list: () => toolList,
    call: async (name, input) => {
      if (majorOf(nodeVersion) < oldestNodeMajor) {
        return problemAnswer({
          code: "NODE_TOO_OLD",
          message: `The helper needs Node.js ${oldestNodeMajor} or newer, and this computer runs Node.js ${nodeVersion}. Install a newer Node.js, then start Claude Code again.`,
        });
      }
      const handler = handlers.get(name);
      if (handler === undefined) {
        return problemAnswer({ code: "UNKNOWN_TOOL", message: `The helper has no tool named ${String(name)}.` });
      }
      return handler(typeof input === "object" && input !== null ? input : {});
    },
  };
}

async function linkRefusalOf(top, pullRequest, run) {
  const head = await headCommitOf(top, run);
  if (head !== "" && head === pullRequest.headCommit) {
    return undefined;
  }
  if (!(await isRequestOfFolder(top, pullRequest, run))) {
    return {
      code: "WRONG_REPOSITORY",
      message: `The link is for a request of ${pullRequest.repositories[0]}, but this folder is not a clone of it. Open the folder of that project, or start the review without the link.`,
    };
  }
  const localBranch = await localBranchOf(top, run);
  if (pullRequest.headRef === "" || localBranch === pullRequest.headRef) {
    return undefined;
  }
  return {
    code: "WRONG_BRANCH",
    message: `The link is for the branch ${pullRequest.headRef}, but this folder is on ${localBranch}. Switch to ${pullRequest.headRef} first, or start the review without the link.`,
  };
}

function majorOf(version) {
  return Number.parseInt(String(version).split(".")[0], 10);
}

async function folderExists(folder) {
  const info = await stat(folder).catch(() => undefined);
  return info !== undefined && info.isDirectory();
}

function problemAnswer({ code, message }) {
  return { isError: true, payload: { ok: false, code, message } };
}

function linkFactsOf({ tool, number, url, project }) {
  return project === undefined ? { tool, number, url } : { tool, number, url, project };
}

async function tokenOf(env, readTokenFile) {
  return (
    usableText(env.SAHER_TOKEN) ??
    usableText(env.CLAUDE_PLUGIN_OPTION_SAHER_ACCESS_TOKEN) ??
    usableText(await readTokenFile())
  );
}

function readDefaultTokenFile() {
  return readFile(join(homedir(), ".config", "orbit-crew", "saher-token"), "utf8").catch(() => undefined);
}

function saherUrlOf(value) {
  const url = parsedUrl(usableText(value) ?? defaultSaherUrl);
  if (url === undefined) {
    return undefined;
  }
  if (url.protocol === "https:" || (url.protocol === "http:" && localHosts.has(url.hostname))) {
    return url.href;
  }
  return undefined;
}

function requestUrlOf(value) {
  const url = parsedUrl(usableText(value) ?? defaultRequestUrl);
  return url?.protocol === "https:" ? url.href : defaultRequestUrl;
}

function parsedUrl(text) {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
}

function usableText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text === "" || text.startsWith("${") ? undefined : text;
}

function optionalText(value) {
  const text = textOf(value);
  return text === "" ? undefined : text;
}

function textOf(value) {
  return typeof value === "string" ? value.trim() : "";
}
