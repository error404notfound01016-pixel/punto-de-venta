/** Dispara la impresión del ticket térmico (80 mm) vía el diálogo del navegador. */
export function printReceipt(): void {
  // Esperar un frame para que el DOM del ticket esté estable (p. ej. tras cobrar).
  requestAnimationFrame(() => {
    window.print()
  })
}
