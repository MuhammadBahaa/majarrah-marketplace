import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createHelperTools } from "./helper-tools.mjs";
import { replyTo } from "./stdio-server.mjs";

const manifest = JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8"));
const tools = createHelperTools();
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });

async function answer(line) {
  try {
    const reply = await replyTo(line, tools, { version: manifest.version });
    if (reply !== undefined) {
      process.stdout.write(`${reply}\n`);
    }
  } catch {
    process.stderr.write("The helper could not handle one message.\n");
  }
}

lines.on("line", (line) => {
  if (line.trim() === "") {
    return;
  }
  void answer(line);
});
