import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'

/** Wire the Android hardware back button to in-app history: go back if possible, else exit. */
export function BackButtonHandler() {
  const navigate = useNavigate()
  useEffect(() => {
    if (Capacitor.getPlatform() === 'web') return
    let handle: PluginListenerHandle | undefined
    void App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) navigate(-1)
      else void App.exitApp()
    }).then((h) => {
      handle = h
    })
    return () => {
      void handle?.remove()
    }
  }, [navigate])
  return null
}
