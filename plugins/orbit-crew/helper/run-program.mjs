import { execFile } from "node:child_process";

const tenMegaBytes = 10 * 1024 * 1024;
const oneMinuteMs = 60_000;
const quietSettings = { GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_PAGER: "cat", PAGER: "cat", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" };
const hiddenNames = ["SAHER_TOKEN", "CLAUDE_PLUGIN_OPTION_SAHER_ACCESS_TOKEN"];
const outputTooBigCode = "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";

export function runProgram(program, args, { cwd } = {}) {
  return new Promise((resolve) => {
    execFile(
      program,
      args,
      { cwd, env: childEnvironment(), maxBuffer: tenMegaBytes, timeout: oneMinuteMs, windowsHide: true },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ ok: true, stdout, stderr });
          return;
        }
        resolve({
          ok: false,
          missing: error.code === "ENOENT",
          tooBig: error.code === outputTooBigCode,
          stdout: stdout ?? "",
          stderr: stderr ?? "",
        });
      },
    );
  });
}

export function openInBrowser(url, platform = process.platform, run = runProgram) {
  const [program, args] = openerOf(platform, url);
  return run(program, args).then(({ ok }) => ok);
}

function openerOf(platform, url) {
  if (platform === "darwin") {
    return ["open", [url]];
  }
  if (platform === "win32") {
    return ["rundll32", ["url.dll,FileProtocolHandler", url]];
  }
  return ["xdg-open", [url]];
}

function childEnvironment() {
  const environment = { ...process.env, ...quietSettings };
  for (const name of hiddenNames) {
    delete environment[name];
  }
  return environment;
}
