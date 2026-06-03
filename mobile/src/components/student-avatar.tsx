import { useEffect, useState } from 'react'
import { loadPhotoSrc } from '@/lib/photos'

/** Shows a student's stored photo (loaded async from device storage) or an initials fallback. */
export function StudentAvatar({ path, name, size = 40 }: { path: string | null; name: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (path) {
      loadPhotoSrc(path).then((s) => {
        if (active) setSrc(s)
      })
    } else {
      setSrc(null)
    }
    return () => {
      active = false
    }
  }, [path])

  const dim = { width: `${size}px`, height: `${size}px` }
  if (src) {
    return <img src={src} alt={name} style={dim} className="rounded-full object-cover" />
  }
  return (
    <div
      style={dim}
      className="flex items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground"
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  )
}
