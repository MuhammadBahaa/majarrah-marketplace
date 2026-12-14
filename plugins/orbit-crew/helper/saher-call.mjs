import { setTimeout as timerOf } from "node:timers/promises";
import { problemOf } from "./problem.mjs";

const protocolVersion = "2025-06-18";
const ninetySecondsMs = 90_000;
const fiveSecondsMs = 5_000;
const gatewayNoAnswerStatuses = new Set([502, 504]);
const pause = async (ms) => {
  await timerOf(ms);
};
const unreadable = problemOf("SERVER_ERROR", "Saher gave an answer that the plugin cannot read. Try again later.");
const notReachable = problemOf("SERVER_NOT_REACHABLE", "The Saher server is not reachable. Try again later.");

export function createSaherCall({
  url,
  token,
  requestUrl,
  fetchImpl = fetch,
  timeoutMs = ninetySecondsMs,
  retryAfterMs = fiveSecondsMs,
  sleep = pause,
}) {
  let lastId = 0;
  return async function callTool(name, args) {
    lastId += 1;
    const id = lastId;
    const request = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
        "MCP-Protocol-Version": protocolVersion,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
      redirect: "error",
    };
    const sendOnce = () => replyOf(fetchImpl, url, request, timeoutMs);
    let reply = await sendOnce();
    if (gotNoAnswer(reply)) {
      await sleep(retryAfterMs);
      reply = await sendOnce();
    }
    if (reply === undefined) {
      return notReachable;
    }
    const { status, body } = reply;
    if (status < 200 || status >= 300) {
      return problemOfStatus(status, requestUrl);
    }
    return answerOf(messageOf(body, id));
  };
}

async function replyOf(fetchImpl, url, request, timeoutMs) {
  try {
    const response = await fetchImpl(url, { ...request, signal: AbortSignal.timeout(timeoutMs) });
    return { status: response.status, body: await response.text() };
  } catch {
    return undefined;
  }
}

function gotNoAnswer(reply) {
  return reply === undefined || gatewayNoAnswerStatuses.has(reply.status);
}

function problemOfStatus(status, requestUrl) {
  if (status === 401) {
    return problemOf("TOKEN_REFUSED", `Your Saher token is missing, ended, or revoked. Request a new one at ${requestUrl}.`);
  }
  if (status === 503) {
    return problemOf("SAHER_STARTING", "Saher is starting. Try again in a minute.");
  }
  if (status === 413) {
    return problemOf("CHANGE_TOO_BIG", "The change is too big for Saher. Review a smaller part, or give a nearer base.");
  }
  return problemOf("SERVER_ERROR", `Saher answered with status ${status}. Try again later.`);
}

function answerOf(message) {
  if (message === undefined) {
    return unreadable;
  }
  if (isObject(message.error)) {
    return problemOf("SERVER_ERROR", `Saher refused the call: ${String(message.error.message ?? "no reason")}`);
  }
  const answer = parsedJson(message.result?.content?.[0]?.text);
  return isObject(answer) ? { ok: true, answer } : unreadable;
}

function messageOf(body, id) {
  const messages = body.trimStart().startsWith("{") ? [parsedJson(body)] : eventMessagesOf(body);
  return messages.find((message) => isObject(message) && message.id === id);
}

function eventMessagesOf(body) {
  return body
    .split(/\r?\n\r?\n/)
    .map((event) =>
      event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).trimStart())
        .join("\n"),
    )
    .filter((data) => data !== "")
    .map(parsedJson);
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
