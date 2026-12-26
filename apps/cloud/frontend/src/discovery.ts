type Room = { roomId: string; startedAt?: string };
export type Prefs = Record<
  string,
  { pin?: boolean; mute?: boolean; visits?: number }
>;
export function ranked<T extends Room>(items: T[], prefs: Prefs) {
  return [...items].sort((a, b) => {
    const x = prefs[a.roomId],
      y = prefs[b.roomId];
    return (
      Number(!!y?.pin) - Number(!!x?.pin) ||
      (y?.visits ?? 0) - (x?.visits ?? 0) ||
      (b.startedAt ?? "").localeCompare(a.startedAt ?? "")
    );
  });
}
export function nickname() {
  const pick = (words: string[]) =>
    words[Math.floor(Math.random() * words.length)];
  return (
    pick(["졸린", "빠른", "든든한", "용감한", "신나는", "수줍은"]) +
    " " +
    pick(["너구리", "다람쥐", "고래", "여우", "토끼", "수달"])
  );
}
export function mergeReads(
  old: Record<string, number>,
  rows: { userId: string; lastReadSeq: number }[],
) {
  const result = { ...old };
  for (const row of rows)
    result[row.userId] = Math.max(result[row.userId] ?? 0, row.lastReadSeq);
  return result;
}
