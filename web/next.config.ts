import type { NextConfig } from "next";

// A live dashboard: everything is client-rendered from the API, so no caching features are needed.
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
