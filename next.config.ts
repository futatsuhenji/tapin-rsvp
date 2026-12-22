import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    output: 'standalone',
    typescript: {
        ignoreBuildErrors: true,
    },
    experimental: {
        authInterrupts: true,
    },
};

export default nextConfig;
