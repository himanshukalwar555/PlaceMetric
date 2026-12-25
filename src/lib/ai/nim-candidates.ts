/**
 * NVIDIA NIM models compared by `npm run ai:probe`; the winner becomes NIM_MODEL.
 * Shared with `npm run doctor`, which checks they are listed and proves the key on one.
 *
 * Checked 2026-12-25: Mistral Large on NIM reached end of life on 2026-11-15 (410 Gone)
 * and DeepSeek V3.2 is not served (404). These three are listed and answered for our
 * account; other listed chat models returned 404 for the account or timed out.
 */
export const NIM_CANDIDATES = [
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "qwen/qwen4-35b-a3b",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
] as const;
