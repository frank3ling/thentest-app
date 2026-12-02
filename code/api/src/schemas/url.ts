import { z } from "zod";

function isHttpUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host !== "";
}

/**
 * An http(s) URL (scheme http or https plus host). Agent-writable URLs are later rendered as
 * <a href>; any other scheme (javascript:, data:, file:) would be an XSS-on-click vector.
 * Used for `referenceUrl` (INV-MGMT-007, F-API-099) and `attachments[].url` (INV-PROT-007,
 * PR-133). Lives in its own module so openapi/registry.ts can use it without an import cycle.
 *
 * @param field name prefixed to the message, e.g. "referenceUrl"; omit when the error path
 *              already names the field (attachments.<n>.url).
 */
export function httpUrl(field?: string) {
  const message = field ? `${field} must be an http(s) URL` : "must be an http(s) URL";
  return z.string().url().refine(isHttpUrl, { message });
}
