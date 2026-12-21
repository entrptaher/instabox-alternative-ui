import { createFileRoute } from '@tanstack/react-router'
import { liveMachines, liveStream } from '#/server/live.server'

// /api/live/stream: the event stream of the machines' state (one per visible tab).
// /api/live/machines: the machine list, from the same reader.
export const Route = createFileRoute('/api/live/$')({
  server: {
    handlers: {
      ANY: ({ request }) => {
        const { pathname } = new URL(request.url)
        if (pathname === '/api/live/stream' && request.method === 'GET') return liveStream(request)
        if (pathname === '/api/live/machines') return liveMachines(request)
        return Response.json(
          { error: { code: 'not_found', message: 'no such live route', requestId: '', retryable: false, operationId: null } },
          { status: 404, headers: { 'cache-control': 'no-store' } },
        )
      },
    },
  },
})
