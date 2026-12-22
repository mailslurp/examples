/** Replace addresses, phone numbers, keys and IDs before anything leaves the private run folder. */
export function mask(text: string, extra: string[] = []): string {
  let out = text;
  for (const value of extra.filter(Boolean).sort((a, b) => b.length - a.length)) out = out.split(value).join("[private]");
  return out
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\+\d{8,15}/g, "[phone]")
    .replace(/\bsk_[A-Za-z0-9_-]{8,}/g, "[key]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/(Bench-[a-z0-9]+-7|Nw-[a-f0-9]+-9)!/g, "[password]");
}
