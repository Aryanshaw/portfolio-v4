import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import type { NextConfig } from "next";

/** The world's files, each with a mark of what is in it. The mark goes in the address, so a changed file is a new address. */
const DIRS = ["m", "t", "sky", "land", "a", "y"];
const marks = Object.fromEntries(DIRS.flatMap((d) => readdirSync(`public/${d}`).map((f) => [`/${d}/${f}`, createHash("sha1").update(readFileSync(`public/${d}/${f}`)).digest("hex").slice(0, 8)])));

const nextConfig: NextConfig = {
  env: { ASSETS: JSON.stringify(marks) },
  // kept for good, but only under a marked address; without one, or while the files are still being made, always ask again
  headers: async () => process.env.NODE_ENV === "production"
    ? [{ source: `/:dir(${DIRS.join("|")})/:file*`, has: [{ type: "query", key: "v" }], headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }]
    : [],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
