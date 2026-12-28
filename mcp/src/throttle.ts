// A small backstop for bursts of tool calls. Cloudflare sets CF-Connecting-IP.
// Counters live only in this Worker instance. They are never exported or logged.
// A shared client gateway can serve many people, so keep the allowance generous.
const interval = 10_000
const capacity = 2048

export function burstGuard() {
  const counts = new Map<string, number>()
  let reset = 0
  return (address:string | null, now:number) => {
    if (!address) return 0
    if (now >= reset) {
      counts.clear()
      reset = now + interval
    }
    const previous = counts.get(address) ?? 0
    if (previous >= 120) return Math.max(1, Math.ceil((reset - now) / 1000))
    if (previous || counts.size < capacity) counts.set(address, previous + 1)
    return 0
  }
}
