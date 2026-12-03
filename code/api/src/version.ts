import { readFileSync } from "fs";

/**
 * The release version, read once from package.json — the single place it is set. From src/
 * (tests, tsx) and from dist/ (image) the file is one directory up.
 */
export const APP_VERSION = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;
