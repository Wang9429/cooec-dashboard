import type { NextConfig } from "next";

const basePath = process.env.NEXT_BASE_PATH ?? "/cooec-dashboard/v23";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
