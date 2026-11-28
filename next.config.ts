import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false, // the round dev badge covered the reader controls
  // The offline service worker must always be revalidated so kiosks pick up new deployments.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
  // pdfjs-dist ships an optional `canvas` dependency for Node; we only use it in the browser.
  turbopack: {
    resolveAlias: { canvas: "./src/lib/empty-module.ts" },
  },
};

export default nextConfig;
