import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    output: 'standalone',
    outputFileTracingIncludes: {
        // Apple ウォレットのパスに含める画像と証明書
        '/api/events/*/*/wallet/apple': ['./src/assets/wallet/*'],
    },
    typescript: {
        ignoreBuildErrors: true,
    },
    experimental: {
        authInterrupts: true,
    },
};

export default nextConfig;
