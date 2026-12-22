// The Connected services section of a machine's Settings: what is attached to
// it (workspace secrets, the user's Vault, service identities, an app), each
// with the page that manages it where this dashboard has one.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { SettingRow, SettingsCard, Skeleton } from '#/components/kit'
import { LoadRow, ShortRow, useReads } from '#/components/machine/parts'
import { Button } from '#/components/ui/button'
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
        {status(error) === 403 ? 'Only its creator can see it' : 'Could not load it'}
      </span>
    )
  return <>{children}</>
}

const OPEN_SECRETS = (
  <Button variant="outline" size="sm" asChild>
    <Link to="/secrets">Open Secrets</Link>
  </Button>
)

export function ServicesSection({ machine }: { machine: Machine }) {
  const { allowed } = useReads()
  // These alone, on a click here: the rest of the page stays as it is.
  const [asked, setAsked] = useState(false)
  const enabled = allowed || asked
  const secrets = useQuery({ ...machineSecretsQuery(machine.id), enabled })
  // A machine without Vault delivery has nothing written by it: nothing to read.
  const vault = useQuery({ ...machineVaultQuery(machine.id), enabled: enabled && machine.vault })
  const identities = useQuery({ ...machineIdentitiesQuery(machine.id), enabled })
  const app = useQuery({ ...machineAppQuery(machine.id), enabled })

  // Nothing attached: one row, with the page where secrets are chosen.
  const nothing =
    secrets.data &&
    secrets.data.secrets !== 'all' &&
    secrets.data.items.length === 0 &&
    (!machine.vault || status(vault.error) === 404 || (vault.data && !vault.data.enabled)) &&
    identities.data?.identities.length === 0 &&
    (app.data === null || status(app.error) === 404)

  return (
    <SettingsCard title="Connected services">
      {!enabled && !secrets.data && !identities.data ? (
        <LoadRow machine={machine} what="services" onLoad={() => setAsked(true)} />
      ) : nothing ? (
        <ShortRow action={OPEN_SECRETS}>No secrets, Vault items, service identities or app.</ShortRow>
      ) : (
        <>
          <SettingRow label="Secrets" hint="Choose them on the Secrets page.">
            <Value pending={secrets.isPending} error={secrets.error}>
              <SecretsValue secrets={secrets.data} />
            </Value>
            {OPEN_SECRETS}
          </SettingRow>
          {/* 404: the server has no Vault; the row is left out. */}
          {status(vault.error) !== 404 && (
            <SettingRow label="Vault">
              <Value pending={machine.vault && vault.isPending} error={vault.error}>
                {!machine.vault || !vault.data?.enabled ? (
                  <span className="text-muted-foreground">Off</span>
                ) : (
                  <span className="min-w-0 truncate" title={vault.data.applied?.error}>
                    {vault.data.items.length} {vault.data.items.length === 1 ? 'item' : 'items'}
                    {vault.data.applied && (
                      <span className="text-muted-foreground">
                        {vault.data.applied.error
                          ? ' · last update failed'
                          : ` · updated ${timeAgo(vault.data.applied.at)}`}
                      </span>
                    )}
                  </span>
                )}
              </Value>
            </SettingRow>
          )}
          <SettingRow label="Service identities" hint="Lets a service know which machine calls it.">
            <Value pending={identities.isPending} error={identities.error}>
              <IdentitiesValue identities={identities.data} />
            </Value>
          </SettingRow>
          <SettingRow label="App">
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
          </SettingRow>
        </>
      )}
    </SettingsCard>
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
      {all ? 'All workspace secrets' : names(list)}
      {proxy === 'pending' && <span className="text-muted-foreground"> · updating</span>}
    </span>
  )
}

const IDENTITY_STATE: Record<MachineIdentities['state'], string> = {
  none: '',
  disabled: 'off for the workspace',
  inactive: 'active while it runs',
  pending: 'updating',
  unsupported_host: 'not available on its host',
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
