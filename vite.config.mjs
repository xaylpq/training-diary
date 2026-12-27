import { loadEnv } from 'vite'

export default ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'AI_')
  async function diary(server) {
    const { api } = await import('./server/api.mjs')
    server.middlewares.use('/.private', (_req, res) => {
      res.statusCode = 403
      res.end()
    })
    server.middlewares.use('/api', api(env))
  }
  return {
    build: {
      license: { fileName: 'THIRD-PARTY-NOTICES.md' },
      rolldownOptions: {
        onwarn(warning, report) {
          // This client-only app has no React Server Component boundary.
          if (
            warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
            warning.message.includes('"use client"') &&
            warning.message.includes('node_modules/')
          )
            return
          report(warning)
        },
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /[/\\]node_modules[/\\](react|react-dom|scheduler)[/\\]/,
              },
            ],
          },
        },
      },
    },
    server: {
      cors: false,
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key,db}',
          '**/.git/**',
          '**/.private/**',
          '**/*.sqlite*',
          '**/*.xlsx',
        ],
      },
    },
    preview: { cors: false },
    plugins: [
      { name: 'diary', configureServer: diary, configurePreviewServer: diary },
    ],
  }
}
