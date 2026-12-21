// The Integrations tile: what is attached to the machine (workspace Secrets,
// the per-user Vault, machine identities, an app), each with the page that
// manages it where this dashboard has one.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Field, Fields, Skeleton } from '#/components/kit'
import { ShortRow, useReads } from '#/components/machine/parts'
import { ApiError } from '#/instabox/client'
import {
  machineAppQuery,
  machineIdentitiesQuery,
  machineSecretsQuery,
  machineVaultQuery,
} from '#/instabox/machine-overview-queries'
import { timeAgo } from '#/lib/format'
import type { ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineIdentities, MachineSecrets } from '#/instabox/machine-overview-queries'

const TILE_FIELDS = '[--field-label:8.5rem]'

/** "A, B and 2 more". */
function names(list: Array<string>, max = 2) {
  if (list.length <= max) return list.join(', ')
  return `${list.slice(0, max).join(', ')} and ${list.length - max} more`
}

const status = (error: unknown) => (error instanceof ApiError ? error.status : 0)

/** A value while it loads, after it failed, or as it is. */
function Value({
  pending,
  error,
  children,
}: {
  pending: boolean
  error: unknown
  children: ReactNode
}) {
  if (pending) return <Skeleton className="h-3 w-28" />
  if (error)
    return (
      <span className="truncate text-muted-foreground">
        {status(error) === 403 ? 'Only its creator can see it' : 'Could not be read'}
      </span>
    )
  return <>{children}</>
}

const MANAGE = 'ml-auto flex-none rounded-sm text-brand hover:underline'

export function IntegrationsBody({ machine }: { machine: Machine }) {
  const { allowed } = useReads()
  const secrets = useQuery({ ...machineSecretsQuery(machine.id), enabled: allowed })
  // A machine without Vault delivery has nothing written by it: nothing to read.
  const vault = useQuery({ ...machineVaultQuery(machine.id), enabled: allowed && machine.vault })
  const identities = useQuery({ ...machineIdentitiesQuery(machine.id), enabled: allowed })
  const app = useQuery({ ...machineAppQuery(machine.id), enabled: allowed })
  if (!allowed && !secrets.data && !identities.data)
    return <ShortRow>Not read: the machine is not running.</ShortRow>

  // Nothing attached: one row, with the page where Secrets are chosen.
  const nothing =
    secrets.data &&
    secrets.data.secrets !== 'all' &&
    secrets.data.items.length === 0 &&
    (!machine.vault || status(vault.error) === 404 || (vault.data && !vault.data.enabled)) &&
    identities.data?.identities.length === 0 &&
    (app.data === null || status(app.error) === 404)
  if (nothing)
    return (
      <ShortRow
        action={
          <Link to="/secrets" className="rounded-sm text-brand hover:underline">
            Secrets
          </Link>
        }
      >
        Nothing is attached: no Secrets, Vault items, identities or app.
      </ShortRow>
    )

  return (
    <Fields className={TILE_FIELDS}>
      <Field label="Secrets">
        <Value pending={secrets.isPending} error={secrets.error}>
          <SecretsValue secrets={secrets.data} />
        </Value>
        <Link to="/secrets" className={MANAGE}>
          Secrets
        </Link>
      </Field>
      {/* 404: the server has no Vault; the row is left out. */}
      {status(vault.error) !== 404 && (
        <Field label="Vault">
          <Value pending={machine.vault && vault.isPending} error={vault.error}>
            {!machine.vault ? (
              <span className="text-muted-foreground">Off</span>
            ) : (
              vault.data &&
              (!vault.data.enabled ? (
                <span className="text-muted-foreground">Off</span>
              ) : (
                <span className="min-w-0 truncate">
                  {vault.data.items.length} {vault.data.items.length === 1 ? 'item' : 'items'}
                  {vault.data.applied && (
                    <span className="text-muted-foreground">
                      {vault.data.applied.error
                        ? ' · last write failed'
                        : ` · written ${timeAgo(vault.data.applied.at)}`}
                    </span>
                  )}
                </span>
              ))
            )}
          </Value>
        </Field>
      )}
      <Field label="Identities">
        <Value pending={identities.isPending} error={identities.error}>
          <IdentitiesValue identities={identities.data} />
        </Value>
      </Field>
      <Field label="App">
        <Value pending={app.isPending} error={status(app.error) === 404 ? null : app.error}>
          {app.data ? (
            <span className="min-w-0 truncate">
              {app.data.title ?? app.data.name ?? 'An app'}
              {(app.data.state ?? app.data.status) && (
                <span className="text-muted-foreground"> · {app.data.state ?? app.data.status}</span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </Value>
      </Field>
    </Fields>
  )
}

function SecretsValue({ secrets }: { secrets?: MachineSecrets }) {
  if (!secrets) return null
  const all = secrets.secrets === 'all'
  const list = secrets.items.map((s) => s.name)
  if (!all && list.length === 0) return <span className="text-muted-foreground">None</span>
  const proxy = secrets.proxy?.state
  return (
    <span className="min-w-0 truncate" title={list.join(', ')}>
      {all ? 'Every workspace Secret' : names(list)}
      {proxy === 'pending' && <span className="text-muted-foreground"> · applying</span>}
    </span>
  )
}

const IDENTITY_STATE: Record<MachineIdentities['state'], string> = {
  none: '',
  disabled: 'off for the workspace',
  inactive: 'while it runs',
  pending: 'applying',
  unsupported_host: 'its host cannot add them',
  active: 'active',
}

function IdentitiesValue({ identities }: { identities?: MachineIdentities }) {
  if (!identities) return null
  if (identities.identities.length === 0) return <span className="text-muted-foreground">None</span>
  const state = IDENTITY_STATE[identities.state]
  return (
    <span className="min-w-0 truncate" title={identities.identities.join(', ')}>
      {names(identities.identities)}
      {state && <span className="text-muted-foreground"> · {state}</span>}
    </span>
  )
}
