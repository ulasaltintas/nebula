import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { claudeProxy } from './server/claude-proxy.ts'

export default defineConfig(({ mode }) => ({
  // '' prefix loads every .env var on the Node side only; nothing without VITE_ reaches the bundle
  plugins: [react(), tailwindcss(), claudeProxy(loadEnv(mode, process.cwd(), ''))],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  server: { port: 5199 },
}))
