// What the server render reads from the page's own request.
import { getRequestHeader } from '@tanstack/react-start/server'

/** The `Cookie` header of the page being rendered; '' outside a request. */
export function requestCookies(): string {
  try {
    return getRequestHeader('cookie') ?? ''
  } catch {
    return ''
  }
}
