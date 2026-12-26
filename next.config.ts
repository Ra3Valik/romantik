import type { NextConfig } from 'next'

const config: NextConfig = {
  output: process.env.STANDALONE ? 'standalone' : undefined,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Ссылки на сюрприз и на редактор секретные: не отдаём их в Referer
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}

export default config
