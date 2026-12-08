import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
    unoptimized: true, // Serve images as-is (no Vercel Image Optimization)
  },
  productionBrowserSourceMaps: false,
};

export default nextConfig;
