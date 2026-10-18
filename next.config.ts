import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Multipart uploads pass through Vinext’s server-action body reader before routing.
  // Allow two 5 MB work-check photos plus multipart boundaries and text.
  experimental: {serverActions: {bodySizeLimit: "12mb"}},
};

export default nextConfig;
