import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

export default async function startPreview(config) {
  const url = new URL(config.projects[0].use.baseURL)
  const server = await preview({
    root: fileURLToPath(new URL('..', import.meta.url)),
    preview: {
      host: url.hostname,
      port: Number(url.port),
      strictPort: true,
    },
  })
  return () => server.close()
}
