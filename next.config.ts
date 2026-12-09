import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
    unoptimized: true, // Serve images as-is (no Vercel Image Optimization)
  },
  productionBrowserSourceMaps: false,
  // L'assistant lit son contexte avec `fs` : le fichier doit suivre la route.
  outputFileTracingIncludes: {
    "/api/chat": ["./content/assistant.md"],
  },
};

export default nextConfig;
