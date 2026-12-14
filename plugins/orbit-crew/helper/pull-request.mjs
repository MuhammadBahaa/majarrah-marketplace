import { problemOf } from "./problem.mjs";

const gitlabLink = /^(https:\/\/[^\s/]+\/\S+\/-\/merge_requests\/\d+)(?:\/(?:diffs|commits|pipelines))?\/?$/;
const githubLink = /^(https:\/\/[^\s/]+\/[^\s/]+\/[^\s/]+\/pull\/\d+)(?:\/(?:files|commits|checks))?\/?$/;
const scpRemote = /^[^\s@/]+@([^:/\s]+):/;
const scpPath = /^(?:[^\s@/]+@)?[^\s:/]+:(?!\/\/)(.+)$/;
const safeAddress = /^https:\/\/[A-Za-z0-9._~:/%+-]+$/;
const mergeRequestPart = "/-/merge_requests/";
const safeHost = /^[a-z0-9][a-z0-9.-]*$/;
const toolsAskedAboutAHost = ["glab", "gh"];
const ghFields = "number,url,state,baseRefName,baseRefOid,title,body,headRefName,headRefOid,headRepository,headRepositoryOwner";
const pullPart = "/pull/";

export async function findPullRequest(input) {
  const { folder, link, run } = input;
  if (link !== undefined) {
    return readLinked(folder, link, run);
  }
  const tool = await toolOfRemote(folder, run);
  const read = tool === undefined ? undefined : await readWith(tool, folder, undefined, run);
  return { ok: true, pullRequest: read?.ok === true && read.pullRequest.open ? read.pullRequest : undefined };
}

export async function isRequestOfFolder(folder, pullRequest, run) {
  const answer = await run("git", ["config", "--get-regexp", "^remote\\..*\\.url$"], { cwd: folder });
  if (!answer.ok) {
    return false;
  }
  const remotes = answer.stdout
    .split("\n")
    .map((line) => repositoryPathOfRemote(line.trim().split(/\s+/).slice(1).join(" ")))
    .filter((path) => path !== "");
  if (pullRequest.repositories.some((repository) => remotes.includes(repository))) {
    return true;
  }
  const source = await sourceProjectPathOf(folder, pullRequest.sourceProject, run);
  return source !== undefined && remotes.includes(source);
}

async function sourceProjectPathOf(folder, sourceProject, run) {
  if (sourceProject === undefined) {
    return undefined;
  }
  const args = ["api", `projects/${sourceProject.id}`, "--hostname", sourceProject.host];
  const answer = await run("glab", args, { cwd: folder });
  const value = answer.ok ? parsedJson(answer.stdout) : undefined;
  return isObject(value) && isText(value.path_with_namespace) ? normalRepositoryPath(value.path_with_namespace) : undefined;
}

function repositoryPathOfRemote(remote) {
  const scp = scpPath.exec(remote);
  return scp === null ? repositoryPathOfAddress(remote) : normalRepositoryPath(scp[1]);
}

function repositoryPathOfAddress(address) {
  try {
    return normalRepositoryPath(new URL(address).pathname);
  } catch {
    return "";
  }
}

function normalRepositoryPath(path) {
  return path.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").toLowerCase();
}

async function readLinked(folder, link, run) {
  const cut = cutLinkOf(link);
  if (cut === undefined) {
    return problemOf(
      "WRONG_LINK",
      "Give the address of one pull request or merge request, like https://github.com/<owner>/<repo>/pull/<number>.",
    );
  }
  const { tool } = cut;
  const read = await readWith(tool, folder, cut.link, run);
  if (read.ok) {
    return read;
  }
  if (read.missing) {
    return problemOf("TOOL_MISSING", `To read this link, install ${tool} and sign in, or give the base branch instead.`);
  }
  return problemOf("LINK_NOT_READ", `${tool} could not read this link. Sign in with ${tool}, or give the base branch instead.`);
}

function cutLinkOf(link) {
  const withoutTail = link.replace(/[?#].*$/s, "");
  const gitlab = gitlabLink.exec(withoutTail);
  if (gitlab !== null) {
    return { tool: "glab", link: gitlab[1] };
  }
  const github = githubLink.exec(withoutTail);
  return github === null ? undefined : { tool: "gh", link: github[1] };
}

function hostOfRemote(remote) {
  const scp = scpRemote.exec(remote);
  if (scp !== null) {
    return scp[1];
  }
  try {
    return new URL(remote).hostname;
  } catch {
    return "";
  }
}

async function toolOfRemote(folder, run) {
  const answer = await run("git", ["remote", "get-url", "origin"], { cwd: folder });
  const host = hostOfRemote(answer.ok ? answer.stdout.trim() : "").toLowerCase();
  if (host === "github.com" || host.startsWith("github.")) {
    return "gh";
  }
  if (host === "gitlab.com" || host.startsWith("gitlab.")) {
    return "glab";
  }
  return safeHost.test(host) ? toolThatKnowsOf(host, folder, run) : undefined;
}

async function toolThatKnowsOf(host, folder, run) {
  for (const tool of toolsAskedAboutAHost) {
    const answer = await run(tool, ["auth", "status", "--hostname", host], { cwd: folder });
    if (answer.ok) {
      return tool;
    }
  }
  return undefined;
}

async function readWith(tool, folder, link, run) {
  const linkArgs = link === undefined ? [] : [link];
  const args =
    tool === "gh" ? ["pr", "view", ...linkArgs, "--json", ghFields] : ["mr", "view", ...linkArgs, "--output", "json"];
  const answer = await run(tool, args, { cwd: folder });
  if (!answer.ok) {
    return { ok: false, missing: answer.missing === true };
  }
  const value = parsedJson(answer.stdout);
  const pullRequest = tool === "gh" ? fromGh(value) : fromGlab(value);
  return pullRequest === undefined ? { ok: false, missing: false } : { ok: true, pullRequest };
}

function fromGh(value) {
  if (!isObject(value) || !isNumber(value.number) || !isSafeAddress(value.url) || !isText(value.baseRefName)) {
    return undefined;
  }
  const pullStart = value.url.indexOf(pullPart);
  if (pullStart === -1) {
    return undefined;
  }
  return {
    tool: "gh",
    number: value.number,
    url: value.url,
    open: value.state === "OPEN",
    repositories: [repositoryPathOfAddress(value.url.slice(0, pullStart)), ...headRepositoryOf(value)],
    baseRef: value.baseRefName,
    baseCommit: textOf(value.baseRefOid),
    headRef: textOf(value.headRefName),
    headCommit: textOf(value.headRefOid),
    title: textOf(value.title),
    body: textOf(value.body),
  };
}

function fromGlab(value) {
  if (!isObject(value) || !isNumber(value.iid) || !isSafeAddress(value.web_url) || !isText(value.target_branch)) {
    return undefined;
  }
  const projectEnd = value.web_url.indexOf(mergeRequestPart);
  if (projectEnd === -1) {
    return undefined;
  }
  return {
    tool: "glab",
    number: value.iid,
    url: value.web_url,
    open: value.state === "opened",
    repositories: [repositoryPathOfAddress(value.web_url.slice(0, projectEnd))],
    project: value.web_url.slice(0, projectEnd),
    baseRef: value.target_branch,
    baseCommit: isObject(value.diff_refs) ? textOf(value.diff_refs.base_sha) : "",
    headRef: textOf(value.source_branch),
    headCommit: textOf(value.sha),
    title: textOf(value.title),
    body: textOf(value.description),
    ...sourceProjectOf(value),
  };
}

function sourceProjectOf(value) {
  const { source_project_id: source, target_project_id: target } = value;
  return isNumber(source) && source !== target ? { sourceProject: { host: new URL(value.web_url).host, id: source } } : {};
}

function headRepositoryOf(value) {
  const owner = isObject(value.headRepositoryOwner) ? value.headRepositoryOwner.login : undefined;
  const name = isObject(value.headRepository) ? value.headRepository.name : undefined;
  return isText(owner) && isText(name) ? [normalRepositoryPath(`${owner}/${name}`)] : [];
}

function parsedJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isObject(value) {
  return typeof value === "object" && value !== null;
}

function isNumber(value) {
  return Number.isInteger(value) && value > 0;
}

function isText(value) {
  return typeof value === "string" && value !== "";
}

function isSafeAddress(value) {
  return typeof value === "string" && safeAddress.test(value);
}

function textOf(value) {
  return typeof value === "string" ? value : "";
}
