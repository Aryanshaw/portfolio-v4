import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the world is about 26 MB of files that rarely change
  headers: async () => [{ source: "/:dir(m|t|sky|land|d|p)/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] }],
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
