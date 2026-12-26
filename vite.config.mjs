import { loadEnv } from 'vite'
import { api } from './server/api.mjs'

export default ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'AI_')
  function diary(server) {
    server.middlewares.use('/.private', (_req, res) => {
      res.statusCode = 403
      res.end()
    })
    server.middlewares.use('/api', api(env))
  }
  return {
    server: {
      cors: false,
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem}',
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
