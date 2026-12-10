export function isFullscreenActive(): boolean {
  return Boolean(document.fullscreenElement)
}

export async function enterFullscreen(element: HTMLElement = document.documentElement): Promise<boolean> {
  if (isFullscreenActive()) return true
  if (!element.requestFullscreen) return false
  try {
    await element.requestFullscreen()
    return true
  } catch {
    return false
  }
}

export async function exitFullscreen(): Promise<void> {
  if (!isFullscreenActive() || !document.exitFullscreen) return
  try {
    await document.exitFullscreen()
  } catch {
    // El usuario puede haber salido con Esc.
  }
}

export async function toggleFullscreen(element: HTMLElement = document.documentElement): Promise<boolean> {
  if (isFullscreenActive()) {
    await exitFullscreen()
    return false
  }
  return enterFullscreen(element)
}
