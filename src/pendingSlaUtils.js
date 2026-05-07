const UK_MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }

const dueMsFromUK = (s) => {
  if (!s) return NaN
  const [d, m, y] = String(s).split(' ')
  return new Date(parseInt(y, 10), UK_MONTHS[m] ?? 0, parseInt(d, 10)).getTime()
}

/**
 * Days until SLA deadline (same basis as inbox should use). Overdue → 0.
 * Prefers dueDate + current time; falls back to daysRemaining when no dueDate.
 * Returns null only when neither dueDate nor daysRemaining is usable.
 */
export function liveDaysRemainingForPendingCase(c, nowMs = Date.now()) {
  if (!c) return null
  if (c.dueDate) {
    const due = dueMsFromUK(c.dueDate)
    if (Number.isFinite(due)) return Math.max(0, Math.round((due - nowMs) / 86_400_000))
  }
  if (typeof c.daysRemaining === 'number' && Number.isFinite(c.daysRemaining)) {
    return Math.max(0, Math.round(c.daysRemaining))
  }
  return null
}
