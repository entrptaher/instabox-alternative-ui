import { createFileRoute } from '@tanstack/react-router'
import { proxyInstabox } from '#/server/proxy.server'

// /api/instabox/v1/... is the instabox API's /v1/..., with the CLI's sign-in.
export const Route = createFileRoute('/api/instabox/$')({
  server: {
    handlers: {
      ANY: ({ request }) => proxyInstabox(request),
    },
  },
})
