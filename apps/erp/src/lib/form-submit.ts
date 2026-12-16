/**
 * Envía un formulario de acción de servidor sin `<form action>`.
 *
 * React 19 reinicia los campos no controlados de un formulario con `action` al completar la acción,
 * aunque el servidor la rechace; el usuario pierde lo escrito. Con `onSubmit` + `startTransition`
 * los valores se conservan si hay error (patrón de `delivery-panel.tsx` y QA-01/H-05 de octubre/diciembre 2026).
 */
export function submitFormInTransition<E extends { preventDefault(): void }>(
  event: E,
  formData: FormData,
  submit: (formData: FormData) => void,
  startTransition: (callback: () => void) => void
): void {
  event.preventDefault();
  startTransition(() => submit(formData));
}
