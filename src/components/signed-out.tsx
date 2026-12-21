import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BrandMark } from '#/components/brand-mark'
import { Spinner } from '#/components/kit'
import { Button } from '#/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'

const COMMAND = 'instabox login'

/** Shown while the instabox CLI has no valid sign-in. `meQuery` polls, so the page continues by itself. */
export function SignedOut() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    await navigator.clipboard.writeText(COMMAND)
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2_000)
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center gap-2 px-4">
        <BrandMark />
        <span className="font-medium tracking-[-0.02em]">instabox</span>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-14">
        <div className="w-full max-w-md">
          <h1 className="text-2xl/8 font-normal tracking-[-0.035em]">
            Sign in with the instabox CLI
          </h1>
          <p className="mt-3 text-muted-foreground">
            This dashboard uses the sign-in of the instabox CLI on this
            computer. Run this command in a terminal:
          </p>
          <div className="mt-6 flex items-center gap-3 rounded-lg bg-card py-1 pr-1 pl-4 font-mono shadow-card">
            <span aria-hidden className="text-subtle-foreground select-none">
              $
            </span>
            <code className="flex-1">{COMMAND}</code>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy the command"
                  onClick={copy}
                >
                  {copied ? <Check /> : <Copy />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{copied ? 'Copied' : 'Copy the command'}</TooltipContent>
            </Tooltip>
          </div>
          <p
            role="status"
            className="mt-6 flex items-center gap-2 text-muted-foreground"
          >
            <Spinner className="size-4 text-subtle-foreground" />
            Waiting for the sign-in.
          </p>
        </div>
      </main>
    </div>
  )
}
