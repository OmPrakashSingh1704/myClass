/** Normalise a stored phone to a wa.me number. Prepends the country code only to bare local
 *  numbers (≤10 digits that don't already start with it); leaves full international numbers alone. */
export function normalizePhone(raw: string, countryCode: string): string {
  let digits = (raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  const cc = (countryCode ?? '').replace(/\D/g, '')
  if (cc && digits.length <= 10 && !digits.startsWith(cc)) digits = cc + digits
  return digits
}

/** Build a wa.me deep link that opens WhatsApp with a pre-filled message to a number. */
export function whatsappUrl(raw: string, text: string, countryCode: string): string {
  return `https://wa.me/${normalizePhone(raw, countryCode)}?text=${encodeURIComponent(text)}`
}
