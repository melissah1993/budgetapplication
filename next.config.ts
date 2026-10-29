import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // No page uses next/image, so the optimizer endpoint stays off: it is the
  // part of Next that decodes images from outside the app.
  images: { unoptimized: true },
  experimental: {
    serverActions: {
      // Statement-first onboarding commits up to 10,000 normalized rows at
      // once (statement-onboarding.md §4). The file itself is never sent.
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
