export function Placeholder({ title, phase }: { title: string; phase: string }) {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">Coming in phase {phase}.</p>
      </div>
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        This section isn’t built yet.
      </div>
    </section>
  )
}
