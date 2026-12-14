export function problemOf(code, message) {
  return { ok: false, problem: { code, message } };
}
