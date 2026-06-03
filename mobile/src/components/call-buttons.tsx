import { Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Tap-to-call buttons for a student's father/mother numbers (tel: opens the dialer on Android). */
export function CallButtons({ father, mother }: { father: string | null; mother: string | null }) {
  if (!father && !mother) return null
  return (
    <div className="flex gap-1">
      {father && (
        <Button asChild variant="ghost" size="sm" aria-label="Call father">
          <a href={`tel:${father}`}><Phone className="size-4" /> F</a>
        </Button>
      )}
      {mother && (
        <Button asChild variant="ghost" size="sm" aria-label="Call mother">
          <a href={`tel:${mother}`}><Phone className="size-4" /> M</a>
        </Button>
      )}
    </div>
  )
}
