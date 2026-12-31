import type { PGlite } from "@electric-sql/pglite";

/** Protocol messages that a client sends one after the other for one query, before the Sync that ends it. */
const PARTS = new Set([..."PBDECH"].map((c) => c.charCodeAt(0)));

/**
 * PGlite is a single session, and its socket server hands it the messages of all connections in the order they arrive.
 * Two queries at once then get each other's answers. During a transaction the server stays with one connection, so this
 * makes the database look as if it were in one until the query that has begun is complete.
 */
export function oneAtATime(client: PGlite): PGlite {
  let unfinished = false;
  return new Proxy(client, {
    get(target, name) {
      if (name === "isInTransaction") return () => unfinished || target.isInTransaction();
      if (name === "execProtocolRawStream") {
        return (message: Uint8Array, options: Parameters<PGlite["execProtocolRawStream"]>[1]) => {
          unfinished = PARTS.has(message[0]!);
          return target.execProtocolRawStream(message, options);
        };
      }
      // The server calls this only to clean up after a connection that broke off.
      if (name === "exec") {
        return (...args: Parameters<PGlite["exec"]>) => {
          unfinished = false;
          return target.exec(...args);
        };
      }
      const value = Reflect.get(target, name, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
