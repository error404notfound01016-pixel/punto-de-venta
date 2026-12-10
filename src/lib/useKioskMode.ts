import { useEffect, useState, type RefObject } from 'react'
import { enterFullscreen, isFullscreenActive, toggleFullscreen } from './fullscreen'

type UseKioskModeOptions = {
  enabled: boolean
  inputRef: RefObject<HTMLInputElement | null>
  blocked: boolean
  onCharge?: () => void
  onClearCart?: () => void
}

export function useKioskMode({
  enabled,
  inputRef,
  blocked,
  onCharge,
  onClearCart,
}: UseKioskModeOptions) {
  const [fullscreen, setFullscreen] = useState(() =>
    typeof document === 'undefined' ? false : isFullscreenActive(),
  )

  useEffect(() => {
    const sync = () => setFullscreen(isFullscreenActive())
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  useEffect(() => {
    if (!enabled) return

    const focusScan = () => {
      if (blocked) return
      const input = inputRef.current
      if (!input) return
      if (document.activeElement === input) return
      input.focus({ preventScroll: true })
    }

    const onPointerDown = (event: PointerEvent) => {
      if (blocked) return
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-kiosk-allow-focus]')) return
      if (target.closest('input, textarea, select, button, a, [role="dialog"]')) return
      window.setTimeout(focusScan, 0)
    }

    const onWindowFocus = () => {
      window.setTimeout(focusScan, 0)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') window.setTimeout(focusScan, 0)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (!enabled) return

      if (event.key === 'F2') {
        event.preventDefault()
        focusScan()
        return
      }

      if (event.key === 'F4') {
        event.preventDefault()
        if (!blocked) onCharge?.()
        return
      }

      if (event.key === 'F9') {
        event.preventDefault()
        if (!blocked) onClearCart?.()
        return
      }

      if (blocked) return

      const target = event.target
      const typingInField =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if (typingInField) return

      // Redirige tecleo del lector al campo de escaneo.
      if (event.key.length === 1 || event.key === 'Enter' || event.key === 'Backspace') {
        focusScan()
      }
    }

    focusScan()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('focus', onWindowFocus)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('focus', onWindowFocus)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [blocked, enabled, inputRef, onCharge, onClearCart])

  const requestFullscreen = async () => enterFullscreen()
  const toggle = async () => {
    const next = await toggleFullscreen()
    setFullscreen(next)
    return next
  }

  return {
    fullscreen,
    requestFullscreen,
    toggleFullscreen: toggle,
  }
}
