import type { NextConfig } from "next";

// A live dashboard: pages are client-rendered from the built-in API (app/api), so no caching features are needed.
const nextConfig: NextConfig = {
  output: "standalone",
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
