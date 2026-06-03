/** Portal page header: a student avatar (signed-URL photo or initials) beside the title. */
export function PortalHeader(
  { title, subtitle, name, photoUrl }:
  { title: string; subtitle?: string; name: string; photoUrl: string | null },
) {
  return (
    <div className="flex items-center gap-4">
      {photoUrl ? (
        <img src={photoUrl} alt={name} className="size-14 rounded-full object-cover" />
      ) : (
        <div className="flex size-14 items-center justify-center rounded-full bg-muted text-lg font-medium text-muted-foreground">
          {name.slice(0, 1).toUpperCase()}
        </div>
      )}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  )
}
