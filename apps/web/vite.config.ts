import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url))
// Two pages: the campus, and the light AR page that a phone can open on its own.
export default defineConfig({ build: { rolldownOptions: { input: { main: page('index.html'), ar: page('ar/index.html') } } } })
