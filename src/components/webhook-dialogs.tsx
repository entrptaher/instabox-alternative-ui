// The dialogs of the webhook pages: an endpoint's form (new and edit), its
// signing secret (shown once), a new secret, and delete. The list and an
// endpoint's page use the same ones.
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import { CopyButton, Hint, Spinner } from '#/components/kit'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { errorMessage } from '#/instabox/client'
import {
  eventKind,
  eventLabel,
  shortUrl,
  useCreateWebhook,
  useDeleteWebhook,
  useRotateSecret,
  useUpdateWebhook,
} from '#/instabox/webhooks-queries'
import type { FormEvent, MouseEvent } from 'react'
import type { EventType, Webhook } from '#/instabox/webhooks-queries'

/** The secret, once: a well with the value and a copy button, and what to do with it. */
function SecretView({ secret }: { secret: string }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2 rounded-lg border border-input bg-background py-1 pr-1 pl-3">
        <code className="min-w-0 flex-1 font-mono break-all">{secret}</code>
        <CopyButton text={secret} label="Copy the secret" />
      </div>
      <Hint>Your receiver checks the webhook-signature header of each request with it.</Hint>
    </div>
  )
}

/**
 * New endpoint (no `endpoint`) or Edit (`endpoint`): the URL, a description,
 * the events. A new endpoint's secret shows once after it is created.
 */
export function EndpointDialog({
  orgId,
  eventTypes,
  endpoint,
  open,
  onOpenChange,
}: {
  orgId: string
  eventTypes: Array<string>
  endpoint?: Webhook | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-xl">
        {/* The form unmounts when the dialog closes, so a secret goes with it. */}
        {open && (
          <EndpointForm
            orgId={orgId}
            eventTypes={eventTypes}
            endpoint={endpoint ?? undefined}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function EndpointForm({
  orgId,
  eventTypes,
  endpoint,
  onDone,
}: {
  orgId: string
  eventTypes: Array<string>
  endpoint?: Webhook
  onDone: () => void
}) {
  const create = useCreateWebhook()
  const update = useUpdateWebhook()
  const navigate = useNavigate()
  const [url, setUrl] = useState(endpoint?.url ?? '')
  const [description, setDescription] = useState(endpoint?.description ?? '')
  const [events, setEvents] = useState<Set<string>>(
    () => new Set(endpoint ? endpoint.events : eventTypes),
  )
  const [created, setCreated] = useState<Webhook | null>(null)
  const pending = create.isPending || update.isPending
  const error = create.error ?? update.error

  const trimmed = url.trim()
  const https = /^https:\/\/[^\s/]+/i.test(trimmed)
  const valid = https && events.size > 0

  // The kinds of events, in the order the API lists them.
  const kinds = [...new Set(eventTypes.map(eventKind))]
  const all = events.size === eventTypes.length
  const toggle = (type: string, on: boolean) =>
    setEvents((prev) => {
      const next = new Set(prev)
      if (on) next.add(type)
      else next.delete(type)
      return next
    })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid || pending) return
    const chosen = eventTypes.filter((t) => events.has(t)) as Array<EventType>
    if (endpoint)
      update.mutate(
        {
          orgId,
          webhookId: endpoint.id,
          body: { url: trimmed, description: description.trim(), events: chosen },
        },
        {
          onSuccess: () => onDone(),
        },
      )
    else
      create.mutate(
        { orgId, body: { url: trimmed, description: description.trim() || undefined, events: chosen } },
        { onSuccess: (w) => setCreated(w) },
      )
  }

  if (created)
    return (
      <>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{shortUrl(created.url)}</DialogTitle>
          <DialogDescription>The signing secret. Copy it now: it is not shown again.</DialogDescription>
        </DialogHeader>
        {created.secret && <SecretView secret={created.secret} />}
        <DialogFooter className="pt-2">
          <Button
            variant="outline"
            onClick={() => {
              onDone()
              void navigate({ to: '/webhooks/$id', params: { id: created.id } })
            }}
          >
            Open endpoint
          </Button>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )

  return (
    <>
      <DialogHeader>
        <DialogTitle>{endpoint ? 'Edit endpoint' : 'New endpoint'}</DialogTitle>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-5">
        <div className="grid gap-2">
          <Label htmlFor="hook-url">URL</Label>
          <Input
            id="hook-url"
            type="url"
            inputMode="url"
            placeholder="https://example.com/hooks/instabox"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={trimmed !== '' && !https}
            aria-describedby="hook-url-hint"
            required
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
          <Hint id="hook-url-hint">A public https address. Deliveries do not follow redirects.</Hint>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="hook-description">Description</Label>
          <Input
            id="hook-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            autoComplete="off"
          />
        </div>
        <fieldset className="grid gap-3">
          <div className="flex items-center justify-between gap-3">
            <legend className="text-sm font-medium">Events</legend>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox
                checked={all ? true : events.size === 0 ? false : 'indeterminate'}
                onCheckedChange={(on) => setEvents(new Set(on === true ? eventTypes : []))}
              />
              All events
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {kinds.map((kind) => (
              <div key={kind} className="grid content-start gap-2">
                <p className="text-xs font-medium text-muted-foreground">{kind}</p>
                {eventTypes
                  .filter((t) => eventKind(t) === kind)
                  .map((t) => (
                    <label key={t} className="flex min-w-0 items-center gap-2" title={t}>
                      <Checkbox checked={events.has(t)} onCheckedChange={(on) => toggle(t, on === true)} />
                      <span className="truncate">{eventLabel(t).replace(`${kind} `, '')}</span>
                      <span className="truncate font-mono text-xs text-subtle-foreground">{t}</span>
                    </label>
                  ))}
              </div>
            ))}
          </div>
          {events.size === 0 && <Hint>Choose at least one event.</Hint>}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive-text">
            {errorMessage(error)}
          </p>
        )}
        <DialogFooter className="pt-1">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || pending} aria-busy={pending}>
            {pending && <Spinner />}
            {endpoint ? 'Save endpoint' : 'Create endpoint'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

/** A new signing secret: confirm, then the secret once. The old one signs for 24 more hours. */
export function RotateDialog({
  orgId,
  endpoint,
  onClose,
}: {
  orgId: string
  endpoint: Webhook | null
  onClose: () => void
}) {
  const rotate = useRotateSecret()
  const [shown, setShown] = useState<Webhook | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  if (endpoint && endpoint !== shown) {
    setShown(endpoint)
    setSecret(null)
  }

  const confirm = (e: MouseEvent) => {
    e.preventDefault()
    if (!shown) return
    rotate.mutate(
      { orgId, webhookId: shown.id },
      {
        onSuccess: (w) => setSecret(w.secret ?? null),
        onError: (error) => {
          toast.error(`Could not make a new secret for ${shortUrl(shown.url)}`, {
            description: errorMessage(error),
          })
          onClose()
        },
      },
    )
  }

  return (
    <AlertDialog open={!!endpoint} onOpenChange={(next) => !next && !rotate.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            {secret ? 'The new signing secret' : `New signing secret for ${shown ? shortUrl(shown.url) : ''}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {secret
              ? 'Copy it now: it is not shown again. The old secret also signs requests for 24 hours.'
              : 'The old secret also signs requests for 24 hours, so your receiver can change to the new one without a missed event.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {secret && <SecretView secret={secret} />}
        <AlertDialogFooter>
          {secret ? (
            <AlertDialogAction onClick={onClose}>Done</AlertDialogAction>
          ) : (
            <>
              <AlertDialogCancel disabled={rotate.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={rotate.isPending} aria-busy={rotate.isPending} onClick={confirm}>
                {rotate.isPending && <Spinner />}
                Make a new secret
              </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function DeleteEndpointDialog({
  orgId,
  endpoint,
  onClose,
  onDeleted,
}: {
  orgId: string
  endpoint: Webhook | null
  onClose: () => void
  onDeleted?: () => void
}) {
  const remove = useDeleteWebhook()
  const [shown, setShown] = useState<Webhook | null>(null)
  if (endpoint && endpoint !== shown) setShown(endpoint)

  const confirm = async (e: MouseEvent) => {
    e.preventDefault()
    if (!shown) return
    try {
      await remove.mutateAsync({ orgId, webhookId: shown.id })
      onDeleted?.()
    } catch (error) {
      toast.error(`Could not delete ${shortUrl(shown.url)}`, { description: errorMessage(error) })
    }
    onClose()
  }

  return (
    <AlertDialog open={!!endpoint} onOpenChange={(next) => !next && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete {shown ? shortUrl(shown.url) : ''}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Its pending deliveries and its delivery log are deleted with it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            aria-busy={remove.isPending}
            onClick={confirm}
          >
            {remove.isPending && <Spinner />}
            Delete endpoint
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
