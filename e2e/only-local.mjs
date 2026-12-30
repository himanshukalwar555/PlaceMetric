/**
 * Loaded into the app server before anything else (NODE_OPTIONS, set by server.ts). Requests to Groq and Resend go to
 * the stand-ins on this computer, and a request to any other address fails. So the browser tests cannot spend a quota
 * or send an email, even if a real key were set.
 */
const STAND_IN = process.env.E2E_STAND_IN;
const REPLACED = ["api.groq.com", "api.resend.com"];
const LOCAL = ["127.0.0.1", "localhost"];
const real = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (LOCAL.includes(url.hostname)) return real(input, init);
  if (!STAND_IN || !REPLACED.includes(url.hostname)) throw new Error(`The browser tests do not allow a request to ${url.hostname}`);
  const target = `${STAND_IN}/${url.hostname}${url.pathname}${url.search}`;
  return real(input instanceof Request ? new Request(target, input) : target, init);
};
