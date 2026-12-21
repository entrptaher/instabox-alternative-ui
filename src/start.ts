import { createStart } from '@tanstack/react-start'
import { apiErrorAdapter } from './instabox/client'

export const startInstance = createStart(() => ({
  // The server renders each page with its data (read in process, see
  // src/instabox/client.ts) and the user's preferences (src/lib/prefs.ts).
  defaultSsr: true,
  // An API error crosses to the browser as its status and body only.
  serializationAdapters: [apiErrorAdapter],
}))
