import type { NextConfig } from "next";

const config: NextConfig = { reactStrictMode: true, devIndicators: false,
  // Pages hold no records, only layout, so a page fetched once can be reused for an hour.
  experimental: { staleTimes: { static: 3600 } },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ] }];
  },
};
export default config;
