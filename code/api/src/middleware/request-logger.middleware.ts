import { logger } from "hono/logger";

// Path segments that carry a one-time token: /invite/<token> and /reset/<token>, both under
// /api/v1/auth/ and as SPA routes. A token is everything up to the next "/", "?", "#" or space.
const TOKEN_SEGMENT = /\/(invite|reset)\/[^/?#\s]+/g;

/** Replaces invite and reset token values in a log line with `[redacted]` (INV-AUTH-018). */
export function redactTokenPaths(line: string): string {
  return line.replace(TOKEN_SEGMENT, "/$1/[redacted]");
}

/**
 * Hono's request logger, with invite and reset tokens masked (REQ-AUTH-024, PR-133). The sink is
 * looked up per line so a replaced stdout (tests, log shippers) still receives the output.
 */
export function requestLogger() {
  return logger((line: string) => {
    process.stdout.write(`${redactTokenPaths(line)}\n`);
  });
}
