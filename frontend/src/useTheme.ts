import { useLayoutEffect, useSyncExternalStore } from 'react'

type ThemeMode = 'auto' | 'light' | 'night'
const key = 'ezopy_theme'
const systemScheme = typeof window === 'undefined'
  ? undefined
  : window.matchMedia?.('(prefers-color-scheme: dark)')
let sessionMode: ThemeMode | undefined

export function readStorage(name: string) {
  try {
    return window.localStorage.getItem(name)
  } catch {
    return null
  }
}

function getMode(): ThemeMode {
  if (sessionMode) return sessionMode
  const saved = readStorage(key)
  return saved === 'light' || saved === 'night' ? saved : 'auto'
}

function subscribeMode(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      sessionMode = undefined
      notify()
    }
  }
  window.addEventListener('storage', sync)
  window.addEventListener('ezopy:theme', notify)
  return () => {
    window.removeEventListener('storage', sync)
    window.removeEventListener('ezopy:theme', notify)
  }
}

function setMode(mode: ThemeMode) {
  try {
    localStorage.setItem(key, mode)
    sessionMode = undefined
  } catch {
    sessionMode = mode
  }
  window.dispatchEvent(new Event('ezopy:theme'))
}

function getSystemMode() {
  return systemScheme?.matches ? 'night' : 'light'
}

function subscribeScheme(notify: () => void) {
  systemScheme?.addEventListener('change', notify)
  // Recheck on return from the back/forward cache, where change events may be paused.
  window.addEventListener('pageshow', notify)
  return () => {
    systemScheme?.removeEventListener('change', notify)
    window.removeEventListener('pageshow', notify)
  }
}

export function useTheme() {
  const mode = useSyncExternalStore(subscribeMode, getMode, (): ThemeMode => 'auto')
  const systemMode = useSyncExternalStore(subscribeScheme, getSystemMode, () => 'light')
  const dark = (mode === 'auto' ? systemMode : mode) === 'night'

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', dark)
    root.dataset.theme = dark ? 'dark' : 'light'
    root.style.colorScheme = root.dataset.theme
  }, [dark])

  return { mode, systemMode, setMode }
}
