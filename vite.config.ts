import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite'
import { counter } from './scripts/counter.mjs'

function installCounter(server: ViteDevServer | PreviewServer) {
  if (server.config.mode === 'videos') return
  if (server.httpServer) server.middlewares.use(counter(server.httpServer))
}

export default defineConfig({
  base: './',
  plugins: [{name:'kittykit-count',configureServer:installCounter,configurePreviewServer:installCounter}],
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/core'] },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  worker: { format: 'es' },
})
