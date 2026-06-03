import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const PDF_MIME = 'application/pdf'

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

/**
 * Save/share a generated file. On the web this triggers a normal download; on a device
 * (Capacitor) the WebView has no download handler, so we write to the app cache and open the
 * Android share sheet (save to Files/Drive, send on WhatsApp/email, etc.).
 */
export async function saveFile(filename: string, data: Uint8Array | string, mimeType: string): Promise<void> {
  const base64 = typeof data === 'string' ? data : bytesToBase64(data)

  if (Capacitor.getPlatform() === 'web') {
    const bin = atob(base64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const href = URL.createObjectURL(new Blob([bytes], { type: mimeType }))
    const a = document.createElement('a')
    a.href = href
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(href)
    return
  }

  const res = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache })
  await Share.share({ title: filename, url: res.uri })
}
