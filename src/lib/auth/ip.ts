/**
 * Where Better Auth reads the client IP for per-IP rate limits and session records.
 *
 * On Vercel, `x-forwarded-for` holds the client's public IP, and Vercel overwrites
 * any value the client sent ("This restriction is in place to prevent IP spoofing",
 * vercel.com/docs/headers/request-headers). Vercel documents no such overwrite for
 * `x-real-ip` or `x-vercel-forwarded-for`, so those are not trusted: a header the
 * client can set would let anyone pick their own rate-limit bucket.
 *
 * Better Auth trusts a header only when it carries exactly one address. If none
 * resolves, every such request shares one bucket, so a change here must keep the
 * per-IP test in tests/auth.test.ts passing.
 *
 * IPv6 clients are keyed by their /64 network, since one host commonly holds a whole
 * /64 and could otherwise rotate addresses to dodge the limit.
 */
export const AUTH_IP_ADDRESS = {
  ipAddressHeaders: ["x-forwarded-for"],
  ipv6Subnet: 64,
} as const;
