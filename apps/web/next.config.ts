import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

const workspaceRoot = path.resolve(__dirname, '../..');
const localEnvFile = path.join(workspaceRoot, '.env');

if (existsSync(localEnvFile)) {
  for (const line of readFileSync(localEnvFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(
      /^\s*(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|NEXT_PUBLIC_SUPABASE_ANON_KEY|NEXT_PUBLIC_SITE_URL|NEXT_PUBLIC_APP_URL|GROQ_API_KEY|GROQ_MODEL|TAVILY_API_KEY|COMMERCE_PUBLIC_SITE_URL|COMMERCE_RESEARCH_PROVIDER|COMMERCE_SEARXNG_URL|COMMERCE_SEARXNG_ENDPOINT|COMMERCE_RESEARCH_WORKER_CONFIGURED|COMMERCE_RESEARCH_WORKER_ENABLED|COMMERCE_SECONDARY_LLM_BASE_URL|COMMERCE_SECONDARY_LLM_API_KEY|COMMERCE_SECONDARY_LLM_MODEL)\s*=\s*(.*)\s*$/,
    );
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

const nextConfig: NextConfig = {
  outputFileTracingRoot: workspaceRoot,
  async redirects() {
    return [
      {
        source: '/commerce',
        destination: '/commerce-intelligence',
        permanent: true,
      },
      {
        source: '/commerce/:path*',
        destination: '/commerce-intelligence/:path*',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
