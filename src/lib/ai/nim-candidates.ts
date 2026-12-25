/**
 * NVIDIA NIM models compared by `npm run ai:probe`. The first one won and is the default NIM_MODEL.
 * Shared with `npm run doctor`, which checks they are listed.
 *
 * Checked 2026-12-25: Mistral Large on NIM reached end of life on 2026-11-15 (410 Gone)
 * and DeepSeek V3.2 is not served (404). qwen/qwen4-35b-a3b is listed, but every request to
 * it timed out. Other listed chat models returned 404 for our account or timed out.
 */
export const NIM_CANDIDATES = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
] as const;
