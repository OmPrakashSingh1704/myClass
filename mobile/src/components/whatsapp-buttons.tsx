import { MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { whatsappUrl } from '@/lib/whatsapp'

/** Opens WhatsApp with a pre-filled message to the father/mother number(s). */
export function WhatsAppButtons(
  { father, mother, message, countryCode }:
  { father: string | null; mother: string | null; message: string; countryCode: string },
) {
  if (!father && !mother) return null
  return (
    <div className="flex gap-1">
      {father && (
        <Button asChild variant="ghost" size="sm" aria-label="WhatsApp father">
          <a href={whatsappUrl(father, message, countryCode)} target="_blank" rel="noreferrer">
            <MessageCircle className="size-4" /> F
          </a>
        </Button>
      )}
      {mother && (
        <Button asChild variant="ghost" size="sm" aria-label="WhatsApp mother">
          <a href={whatsappUrl(mother, message, countryCode)} target="_blank" rel="noreferrer">
            <MessageCircle className="size-4" /> M
          </a>
        </Button>
      )}
    </div>
  )
}
