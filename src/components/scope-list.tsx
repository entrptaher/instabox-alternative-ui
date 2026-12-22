// What a key or an app may do, as a list of choices in words: "New key", and
// the form of an OAuth app.
import { Checkbox } from '#/components/ui/checkbox'
import { ALL_SCOPES, SCOPE_WORDS } from '#/instabox/account-queries'
import type { Schemas } from '#/instabox/client'

export type Scope = Schemas['APIKeyScope']

/** One checkbox for each scope, its raw name quiet at the right. `onChange` gets them in the list's order. */
export function ScopeList({
  value,
  onChange,
}: {
  value: ReadonlyArray<Scope>
  onChange: (scopes: Array<Scope>) => void
}) {
  return (
    <div className="grid gap-2">
      {ALL_SCOPES.map((s) => (
        <label key={s} className="flex items-center gap-2">
          <Checkbox
            checked={value.includes(s)}
            onCheckedChange={(on) =>
              onChange(ALL_SCOPES.filter((x) => (x === s ? on === true : value.includes(x))))
            }
          />
          {SCOPE_WORDS[s]}
          <span className="ml-auto font-mono text-xs text-subtle-foreground">{s}</span>
        </label>
      ))}
    </div>
  )
}
