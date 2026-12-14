import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Part 2 drops this for the hosted practice server; tests find pages only through test/built.ts.
  output: "export",
  // Without these two, `next dev` writes an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
