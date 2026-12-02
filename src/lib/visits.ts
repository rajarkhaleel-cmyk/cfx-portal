import type { Vehicle } from "@/types/database";

/** 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 4 -> "4th", 11 -> "11th", 21 -> "21st" */
export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** "Visit #2 / 2nd Time" */
export const visitLabel = (n: number): string => `Visit #${n} / ${ordinal(n)} Time`;

/** Highest visit number recorded so far for each (upper-cased) Vehicle No. */
export function visitCounts(vehicles: Vehicle[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const v of vehicles) {
    const k = v.jumper_no.toUpperCase();
    m.set(k, Math.max(m.get(k) ?? 0, v.visit_no ?? 1));
  }
  return m;
}

/**
 * Visit number each new row will get: continues from the register, and counts earlier rows
 * of the same plate inside the same batch / file.
 */
export function nextVisits(plates: string[], counts: Map<string, number>): number[] {
  const running = new Map<string, number>();
  return plates.map((p) => {
    const k = p.trim().replace(/\s+/g, " ").toUpperCase();
    if (!k) return 0;
    const n = (running.get(k) ?? counts.get(k) ?? 0) + 1;
    running.set(k, n);
    return n;
  });
}
