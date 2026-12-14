import { lstat, readFile, readlink } from "node:fs/promises";
import { basename, dirname, join, posix, resolve } from "node:path";
import { problemOf } from "./problem.mjs";

export const limits = { fileBytes: 200_000, changeBytes: 1_400_000, files: 300, projectFiles: 20, skipped: 300, pathLength: 500 };
export const untrackedHintText = "Files that git does not track were not sent. Add them with git add to have them reviewed.";
export const oldBaseHintText =
  "The base branch on this computer may be older than the base of the request, so the review may cover more than the request. Run git fetch before the next review.";

const secretNamePatterns = [
  /^\.env$/i,
  /^\.env\..+/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /^id_ecdsa/i,
  /^id_dsa/i,
  /^\.git-credentials$/i,
  /\.jks$/i,
  /\.ppk$/i,
  /^\.pgpass$/i,
  /\.keystore$/i,
  /^\.npmrc$/i,
  /^\.netrc$/i,
  /^\.envrc$/i,
  /^credentials\.json$/i,
  /\.tfvars(\.json)?$/i,
  /\.tfstate(\.backup)?$/i,
  /^secrets?\.(ya?ml|json)$/i,
  /\.env$/i,
  /^\.pypirc$/i,
  /^\.htpasswd$/i,
  /^\.dockercfg$/i,
  /^kubeconfig$/i,
  /\.kubeconfig$/i,
  /service[-_]?account.*\.json$/i,
  /\.kdbx$/i,
];
const secretPathPatterns = [/(^|\/)\.aws\/credentials$/i, /(^|\/)\.docker\/config\.json$/i];
const codeFileEndings = [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"];
const statusByCode = { A: "added", C: "added", D: "removed", M: "modified", R: "renamed", T: "modified", U: "modified" };
const bytesCheckedForBinary = 8000;
const titleLength = 300;
const descriptionLength = 10_000;
const refLength = 255;
const skippedNamedInAProblem = 10;
const cutPathEnding = "...";
const gitEscapes = { "\x07": "\\a", "\b": "\\b", "\t": "\\t", "\n": "\\n", "\v": "\\v", "\f": "\\f", "\r": "\\r", '"': '\\"', "\\": "\\\\" };
const charactersGitQuotes = /[\x00-\x1f"\\\x7f]/;
const lastPartOfAnAddress = /([^/:]+?)(?:\.git)?\/*$/;
const overTheFileLimit = "over 200 KB";
const untrackedReason = "not tracked by git";
const commitName = /^[0-9a-f]{40}([0-9a-f]{24})?$/i;

export function isSecretFile(path) {
  const name = path.split("/").at(-1) ?? path;
  return secretNamePatterns.some((pattern) => pattern.test(name)) || secretPathPatterns.some((pattern) => pattern.test(path));
}

export function repositoryNameOf(top) {
  const name = basename(top).replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 100);
  return name === "" || name === "." || name === ".." ? "repository" : name;
}

export function nameStatusEntriesOf(output) {
  const parts = output.split("\0");
  const entries = [];
  let index = 0;
  while (index < parts.length && parts[index] !== "") {
    const code = parts[index].charAt(0);
    if (code === "R" || code === "C") {
      entries.push({ code, previousPath: parts[index + 1], path: parts[index + 2] });
      index += 3;
    } else {
      entries.push({ code, previousPath: null, path: parts[index + 1] });
      index += 2;
    }
  }
  return entries;
}

export async function repositoryTopOf(folder, run) {
  const answer = await run("git", ["rev-parse", "--show-toplevel"], { cwd: folder });
  if (answer.missing === true) {
    return { gitMissing: true };
  }
  const top = answer.ok ? answer.stdout.trim() : "";
  return top === "" ? {} : { top };
}

export async function defaultBranchOf(top, run) {
  const head = await gitOutput(top, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], run);
  const named = (head ?? "").trim().replace(/^origin\//, "");
  if (named !== "") {
    return named;
  }
  for (const candidate of ["main", "master"]) {
    if ((await baseRefsOf(top, candidate, run)).length > 0) {
      return candidate;
    }
  }
  return "main";
}

export async function collectChange({ top, baseName, pullRequest, baseCommit = "", run }) {
  const headRef = await headRefOf(top, run);
  const foundRefs = baseName.startsWith("-") ? [] : await baseRefsOf(top, baseName, run);
  const baseRefs = comparedRefsOf(foundRefs, baseName, headRef);
  if (baseRefs.length === 0) {
    return problemOf("BASE_NOT_FOUND", `The base branch ${baseName} was not found. Give a base, like /orbit-crew:saher main.`);
  }
  const requestBase = await requestBaseOf(top, baseCommit, run);
  const mergeBase = await nearestMergeBaseOf(top, [...baseRefs, ...requestBase.refs], run);
  if (mergeBase === undefined) {
    return problemOf(
      "BASE_NOT_FOUND",
      `The base branch ${baseName} has no commit in common with this branch. Give another base.`,
    );
  }
  const listed = await gitStrictOutput(top, ["diff", "--name-status", "-z", "--find-renames", "--no-ext-diff", mergeBase], run);
  if ("problem" in listed) {
    return listed;
  }
  const entries = nameStatusEntriesOf(listed.stdout);
  const untrackedRead = await gitStrictOutput(top, ["ls-files", "--others", "--exclude-standard", "--directory", "--no-empty-directory", "-z"], run);
  if ("problem" in untrackedRead) {
    return untrackedRead;
  }
  const untracked = untrackedRead.stdout
    .split("\0")
    .filter((path) => path !== "")
    .map((path) => path.replace(/\/$/, ""));
  if (entries.length === 0 && untracked.length === 0) {
    return problemOf("NO_CHANGES", `No changes found against ${baseName}.`);
  }
  const files = [];
  const skipped = [];
  for (const entry of entries) {
    const read = await sentFileOf(top, mergeBase, entry, run);
    if ("problem" in read) {
      return read;
    }
    if ("skip" in read) {
      skipped.push(read.skip);
    } else {
      files.push(read.file);
    }
    if (files.length > limits.files) {
      return problemOf(
        "TOO_MANY_FILES",
        `The change has ${entries.length} files. The limit is ${limits.files}. Review a smaller part, or give a nearer base.`,
      );
    }
  }
  skipped.push(...untracked.map((path) => skippedFileOf(path, untrackedReason)));
  if (files.length === 0) {
    return problemOf("NOTHING_TO_SEND", nothingToSendText(skipped));
  }
  const { title, description } = await titleAndDescriptionOf(top, mergeBase, headRef, pullRequest, run);
  const change = {
    repository: await projectNameOf(top, run),
    baseRef: baseName.slice(0, refLength),
    headRef,
    title: title.slice(0, titleLength),
    description: description.slice(0, descriptionLength),
    files,
    projectFiles: await projectFilesOf(top, files, run),
    skipped: skipped.slice(0, limits.skipped),
  };
  const bytes = Buffer.byteLength(JSON.stringify(change), "utf8");
  if (bytes > limits.changeBytes) {
    return problemOf(
      "CHANGE_TOO_BIG",
      `The change is ${megaBytesOf(bytes)} MB. The limit is ${megaBytesOf(limits.changeBytes)} MB. Review a smaller part, or give a nearer base.`,
    );
  }
  return {
    ok: true,
    change,
    skippedNotListed: skipped.length - change.skipped.length,
    untrackedSkipped: untracked.length > 0,
    baseMayBeOld: requestBase.unknown && (await holdsEveryRefOf(top, baseRefs, run)),
  };
}

async function sentFileOf(top, mergeBase, { code, path, previousPath }, run) {
  const status = statusByCode[code] ?? "modified";
  const oldPath = status === "renamed" ? previousPath : null;
  if (isSecretFile(path) || (oldPath !== null && isSecretFile(oldPath))) {
    return skipOf(path, "secret file");
  }
  if (path.length > limits.pathLength || (oldPath !== null && oldPath.length > limits.pathLength)) {
    return skipOf(path, "path too long");
  }
  const read = status === "removed" ? { text: null } : await fileTextOf(top, path, run);
  if ("problem" in read) {
    return read;
  }
  if ("reason" in read) {
    return skipOf(path, read.reason);
  }
  const diff = await diffOf(top, mergeBase, oldPath === null ? [path] : [oldPath, path], run);
  if ("problem" in diff) {
    return diff;
  }
  if ("binary" in diff) {
    return skipOf(path, "binary file");
  }
  if ("tooBig" in diff || Buffer.byteLength(diff.diff, "utf8") > limits.fileBytes) {
    return skipOf(path, overTheFileLimit);
  }
  return { file: { path, status, previousPath: oldPath, text: read.text, diff: diff.diff } };
}

async function fileTextOf(top, path, run) {
  const fullPath = join(top, path);
  const info = await lstat(fullPath).catch(() => undefined);
  if (info === undefined) {
    return textInGitOf(top, path, run);
  }
  if (info.isDirectory()) {
    return { text: "" };
  }
  if (!info.isFile() && !info.isSymbolicLink()) {
    return fileNotReadOf(path, "it is not a regular file");
  }
  if (info.isFile() && info.size > limits.fileBytes) {
    return { reason: overTheFileLimit };
  }
  try {
    return info.isSymbolicLink() ? { text: await readlink(fullPath) } : textOrReasonOf(await readFile(fullPath));
  } catch (error) {
    return fileNotReadOf(path, error?.code ?? "an unknown error");
  }
}

async function textInGitOf(top, path, run) {
  const answer = await gitAnswerOf(top, ["show", `:0:${path}`], run);
  if (answer.tooBig === true) {
    return { reason: overTheFileLimit };
  }
  return answer.ok ? textOrReasonOf(Buffer.from(answer.stdout, "utf8")) : { text: "" };
}

function textOrReasonOf(bytes) {
  if (bytes.length > limits.fileBytes) {
    return { reason: overTheFileLimit };
  }
  return bytes.subarray(0, bytesCheckedForBinary).includes(0) ? { reason: "binary file" } : { text: bytes.toString("utf8") };
}

function fileNotReadOf(path, reason) {
  return problemOf("FILE_NOT_READ", `The file ${path} could not be read: ${reason}. Check the file, then try again.`);
}

async function diffOf(top, mergeBase, paths, run) {
  const args = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--find-renames", "--src-prefix=a/", "--dst-prefix=b/", mergeBase, "--", ...paths];
  const answer = await gitAnswerOf(top, args, run);
  if (answer.tooBig === true) {
    return { tooBig: true };
  }
  const read = strictOutputOf(answer);
  if ("problem" in read) {
    return read;
  }
  const header = `diff --git ${headerNameOf("a/", paths[0])} ${headerNameOf("b/", paths.at(-1))}`;
  const sections = read.stdout
    .split(/(?<=\n)(?=diff --git )/)
    .filter((part) => part.split("\n", 1)[0] === header)
    .map((part) => part.split("\n"));
  if (sections.some((lines) => !lines.some((line) => line.startsWith("@@")) && lines.some((line) => line.startsWith("Binary files ")))) {
    return { binary: true };
  }
  const hunks = sections.map((lines) => {
    const firstHunk = lines.findIndex((line) => line.startsWith("@@"));
    return firstHunk === -1 ? "" : lines.slice(firstHunk).join("\n");
  });
  return { diff: hunks.join("") };
}

function headerNameOf(prefix, path) {
  const name = `${prefix}${path}`;
  if (!charactersGitQuotes.test(name)) {
    return name;
  }
  const escaped = [...name].map((character) => gitEscapes[character] ?? escapedControlOf(character)).join("");
  return `"${escaped}"`;
}

function escapedControlOf(character) {
  return charactersGitQuotes.test(character) ? `\\${character.charCodeAt(0).toString(8).padStart(3, "0")}` : character;
}

export const localBranchOf = headRefOf;

export async function headCommitOf(top, run) {
  return ((await gitOutput(top, ["rev-parse", "HEAD"], run)) ?? "").trim();
}

export async function matchesPullRequestOf(top, pullRequest, run) {
  const head = await headCommitOf(top, run);
  if (head === "" || head !== pullRequest.headCommit) {
    return false;
  }
  const status = await gitOutput(top, ["status", "--porcelain", "--untracked-files=no"], run);
  return status !== undefined && status.trim() === "";
}

async function headRefOf(top, run) {
  const name = ((await gitOutput(top, ["rev-parse", "--abbrev-ref", "HEAD"], run)) ?? "").trim();
  if (name !== "" && name !== "HEAD") {
    return name.slice(0, refLength);
  }
  const commit = ((await gitOutput(top, ["rev-parse", "--short", "HEAD"], run)) ?? "").trim();
  return commit === "" ? "HEAD" : commit;
}

async function titleAndDescriptionOf(top, mergeBase, headRef, pullRequest, run) {
  if (pullRequest !== undefined) {
    return { title: pullRequest.title, description: pullRequest.body };
  }
  const log = (await gitOutput(top, ["log", "--format=%s", `${mergeBase}..HEAD`], run)) ?? "";
  const [newest, ...older] = log.split("\n").filter((line) => line.trim() !== "");
  const status = (await gitOutput(top, ["status", "--porcelain", "--untracked-files=no"], run)) ?? "";
  const lines = [...older.map((subject) => `- ${subject}`), ...(status.trim() === "" ? [] : ["And uncommitted edits."])];
  return { title: newest ?? `Uncommitted edits on ${headRef}`, description: lines.join("\n") };
}

async function projectFilesOf(top, files, run) {
  const codePaths = files
    .filter(({ path, status }) => status !== "removed" && codeFileEndings.some((ending) => path.endsWith(ending)))
    .map(({ path }) => path);
  const candidates = [...new Set(codePaths.flatMap(packageJsonCandidatesOf))];
  if (candidates.length === 0) {
    return [];
  }
  const listed = await gitOutput(top, ["ls-files", "-z", "--", ...candidates], run);
  if (listed === undefined) {
    return [];
  }
  const tracked = new Set(listed.split("\0").filter((path) => path !== ""));
  const found = new Map();
  for (const path of codePaths) {
    if (found.size >= limits.projectFiles) {
      break;
    }
    const nearest = await nearestPackageJsonOf(top, path, tracked);
    if (nearest !== undefined) {
      found.set(nearest.path, nearest);
    }
  }
  return [...found.values()];
}

function packageJsonCandidatesOf(path) {
  const candidates = [];
  for (let folder = posix.dirname(path); ; folder = posix.dirname(folder)) {
    candidates.push(folder === "." ? "package.json" : `${folder}/package.json`);
    if (folder === ".") {
      return candidates;
    }
  }
}

async function nearestPackageJsonOf(top, path, tracked) {
  for (const candidate of packageJsonCandidatesOf(path)) {
    if (!tracked.has(candidate)) {
      continue;
    }
    const text = await smallTextOf(join(top, candidate));
    if (text !== undefined) {
      return { path: candidate, text };
    }
  }
  return undefined;
}

async function smallTextOf(fullPath) {
  const info = await lstat(fullPath).catch(() => undefined);
  if (info === undefined || !info.isFile() || info.size > limits.fileBytes) {
    return undefined;
  }
  return readFile(fullPath, "utf8");
}

async function projectNameOf(top, run) {
  const origin = ((await gitOutput(top, ["remote", "get-url", "origin"], run)) ?? "").trim();
  const named = lastPartOfAnAddress.exec(origin)?.[1];
  if (named !== undefined) {
    return repositoryNameOf(named);
  }
  const common = ((await gitOutput(top, ["rev-parse", "--git-common-dir"], run)) ?? "").trim();
  const gitFolder = common === "" ? "" : resolve(top, common);
  return repositoryNameOf(basename(gitFolder) === ".git" ? dirname(gitFolder) : top);
}

function comparedRefsOf(baseRefs, baseName, headRef) {
  const remoteRef = `origin/${baseName}`;
  return headRef === baseName && baseRefs.includes(remoteRef) ? [remoteRef] : baseRefs;
}

async function requestBaseOf(top, baseCommit, run) {
  if (!commitName.test(baseCommit)) {
    return { refs: [], unknown: false };
  }
  return (await isCommitOf(top, baseCommit, run)) ? { refs: [baseCommit], unknown: false } : { refs: [], unknown: true };
}

async function holdsEveryRefOf(top, refs, run) {
  for (const ref of refs) {
    if (!(await isAncestorOf(top, ref, "HEAD", run))) {
      return false;
    }
  }
  return true;
}

async function isCommitOf(top, ref, run) {
  return (await gitOutput(top, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], run)) !== undefined;
}

async function baseRefsOf(top, baseName, run) {
  const found = [];
  for (const ref of [`origin/${baseName}`, baseName]) {
    if (await isCommitOf(top, ref, run)) {
      found.push(ref);
    }
  }
  return found;
}

async function nearestMergeBaseOf(top, baseRefs, run) {
  let nearest;
  for (const ref of baseRefs) {
    const mergeBase = ((await gitOutput(top, ["merge-base", ref, "HEAD"], run)) ?? "").trim();
    if (mergeBase !== "" && (nearest === undefined || (await isAncestorOf(top, nearest, mergeBase, run)))) {
      nearest = mergeBase;
    }
  }
  return nearest;
}

async function isAncestorOf(top, older, newer, run) {
  return (await gitOutput(top, ["merge-base", "--is-ancestor", older, newer], run)) !== undefined;
}

function gitAnswerOf(top, args, run) {
  return run("git", ["--literal-pathspecs", "-c", "core.quotepath=off", ...args], { cwd: top });
}

async function gitOutput(top, args, run) {
  const answer = await gitAnswerOf(top, args, run);
  return answer.ok ? answer.stdout : undefined;
}

async function gitStrictOutput(top, args, run) {
  return strictOutputOf(await gitAnswerOf(top, args, run));
}

function strictOutputOf(answer) {
  if (answer.ok) {
    return { stdout: answer.stdout };
  }
  const detail = answer.stderr.split("\n").find((line) => line.trim() !== "");
  return problemOf("GIT_FAILED", detail === undefined ? "Git could not read the change." : `Git could not read the change: ${detail.trim()}.`);
}

function skipOf(path, reason) {
  return { skip: skippedFileOf(path, reason) };
}

function skippedFileOf(path, reason) {
  return { path: shownPathOf(path), reason };
}

function shownPathOf(path) {
  if (path.length <= limits.pathLength) {
    return path;
  }
  const kept = path.slice(0, limits.pathLength - cutPathEnding.length).replace(/[\uD800-\uDBFF]$/, "");
  return `${kept}${cutPathEnding}`;
}

function nothingToSendText(skipped) {
  const named = skipped
    .slice(0, skippedNamedInAProblem)
    .map(({ path, reason }) => `${path}: ${reason}`)
    .join(", ");
  const more = skipped.length > skippedNamedInAProblem ? `, and ${skipped.length - skippedNamedInAProblem} more` : "";
  const hint = skipped.some(({ reason }) => reason === untrackedReason) ? ` ${untrackedHintText}` : "";
  return `Every changed file was skipped, so nothing was sent: ${named}${more}.${hint}`;
}

function megaBytesOf(bytes) {
  return (Math.ceil(bytes / 100_000) / 10).toFixed(1);
}
