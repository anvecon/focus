/** Daily focus totals, keyed by local date (YYYY-MM-DD). Stored only on this computer. */
export interface DayStats {
  sessions: number
  minutes: number
}

export type Stats = Record<string, DayStats>

const KEEP_DAYS = 400

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Return new stats with one finished focus session added; old days are dropped. */
export function recordFocus(stats: Stats, when: Date, minutes: number): Stats {
  const key = dayKey(when)
  const day = stats[key] ?? { sessions: 0, minutes: 0 }
  const next: Stats = { ...stats, [key]: { sessions: day.sessions + 1, minutes: day.minutes + minutes } }
  const cutoff = new Date(when)
  cutoff.setDate(cutoff.getDate() - KEEP_DAYS)
  const oldest = dayKey(cutoff)
  for (const k of Object.keys(next)) if (k < oldest) delete next[k]
  return next
}

export function today(stats: Stats, now: Date): DayStats {
  return stats[dayKey(now)] ?? { sessions: 0, minutes: 0 }
}
