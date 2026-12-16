/** mm:ss, rounding up so the display reaches 00:00 only at the end. */
export function formatMs(ms: number): string {
  const secs = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`))
}
