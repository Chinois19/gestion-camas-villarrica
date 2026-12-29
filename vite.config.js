import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function createBuildStamp() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const version = `${now.getUTCFullYear()}.${pad(now.getUTCMonth() + 1)}.${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  return {
    version,
    builtAt: now.toISOString(),
  }
}

function appVersionManifestPlugin(stamp) {
  const payload = JSON.stringify(
    {
      version: stamp.version,
      builtAt: stamp.builtAt,
      app: 'gestion-camas-villarrica',
    },
    null,
    2
  )

  return {
    name: 'app-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
        res.end(payload)
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      })
    },
  }
}

const buildStamp = createBuildStamp()

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), appVersionManifestPlugin(buildStamp)],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(buildStamp.version),
    'import.meta.env.VITE_APP_BUILD_TIME': JSON.stringify(buildStamp.builtAt),
  },
})
