// The first control of a page that a list opened: back to the list as it was.
import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { useBackToList } from '#/lib/back-to-list'
import type { ReactNode } from 'react'
import type { List } from '#/lib/back-to-list'

export function BackLink({ to, children }: { to: List; children: ReactNode }) {
  const { link } = useBackToList(to)
  return (
    <Button variant="ghost" asChild className="-ml-3 text-muted-foreground hover:text-foreground">
      <Link {...link}>
        <ArrowLeft aria-hidden />
        {children}
      </Link>
    </Button>
  )
}
