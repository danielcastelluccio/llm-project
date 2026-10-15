import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Multipart uploads pass through Vinext’s server-action body reader before routing.
  // Allow the 5 MB image limit plus multipart boundaries and headers.
  experimental: {serverActions: {bodySizeLimit: "6mb"}},
};

export default nextConfig;
