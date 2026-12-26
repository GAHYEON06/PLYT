import { validClip, type RangeMs } from "./media.ts";

// Backend contract draft. Never retry a POST with a new requestId automatically.
export function clipRequest(
  editId: string,
  requestId: string,
  range: RangeMs,
  bounds: RangeMs,
  gaps: RangeMs[] = [],
) {
  if (!editId || !requestId || !validClip(range, bounds, gaps))
    throw Error("클립 구간을 확인하세요");
  return { editId, requestId, startMs: range.startMs, endMs: range.endMs };
}

export async function submitClip(
  base: string,
  body: ReturnType<typeof clipRequest>,
  signal?: AbortSignal,
) {
  const res = await fetch(base.replace(/\/$/, "") + "/clips", {
    method: "POST",
    credentials: "include",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Error(data?.error?.code ?? "HTTP " + res.status);
  if (typeof data?.jobId !== "string" || typeof data.status !== "string")
    throw Error("잘못된 클립 응답");
  return { jobId: data.jobId as string, status: data.status as string };
}
