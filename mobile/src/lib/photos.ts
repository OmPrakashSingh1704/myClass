import { Filesystem, Directory } from '@capacitor/filesystem'

/** Downscale to a max edge and re-encode as JPEG; return the base64 (no data: prefix). */
async function downscaleToJpegBase64(file: File, maxEdge = 600, quality = 0.85): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas context')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', quality).split(',')[1]
}

/** Save a student's photo to on-device storage; returns the stored relative path. */
export async function savePhoto(studentId: string, file: File): Promise<string> {
  const data = await downscaleToJpegBase64(file)
  const path = `photos/${studentId}.jpg`
  await Filesystem.writeFile({ path, data, directory: Directory.Data, recursive: true })
  return path
}

/** Read a stored photo back as a data: URL for an <img src>. */
export async function loadPhotoSrc(path: string): Promise<string | null> {
  try {
    const res = await Filesystem.readFile({ path, directory: Directory.Data })
    const b64 = typeof res.data === 'string' ? res.data : ''
    return b64 ? `data:image/jpeg;base64,${b64}` : null
  } catch {
    return null
  }
}

export async function deletePhoto(path: string): Promise<void> {
  try {
    await Filesystem.deleteFile({ path, directory: Directory.Data })
  } catch {
    /* already gone — ignore */
  }
}
