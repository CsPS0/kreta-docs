import type { NextConfig } from "next";

// The dev script runs Next on Bun (bun --bun): on Node 27 alpha `next dev` answers 500 to every page,
// because request headers there have no prototype and Next calls headers.hasOwnProperty.
const nextConfig: NextConfig = {
  // Part 2 drops this for the hosted practice server; tests find pages only through test/built.ts.
  output: "export",
  transpilePackages: ["@kreta-docs/server"],
  // Without these two, `next dev` writes an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
