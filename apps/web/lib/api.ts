import type { ApiErrorPayload } from "@/types/api";

function resolveApiUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  const pointsToLocalhost = configured && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configured);
  if (process.env.NODE_ENV === "production" && (!configured || pointsToLocalhost)) return "/api/v1";
  return configured ?? "http://localhost:8000/api/v1";
}

const API_URL = resolveApiUrl();

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = "ApiError";
    this.status = status;
    this.code = payload.code;
    this.details = payload.details;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(503, {
      code: "API_UNAVAILABLE",
      message: "AthleteOS could not reach the API. Please try again in a moment.",
    });
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, payload ?? { code: "REQUEST_FAILED", message: "The request could not be completed." });
  }
  return payload as T;
}

export function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatNumber(value: number | null | undefined, maximumFractionDigits = 1) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits }).format(value);
}

/** `62.5 kg`, or `Bodyweight` when there is nothing on the bar. */
export function formatLoad(kg: number | null | undefined) {
  if (kg == null) return "—";
  if (kg === 0) return "Bodyweight";
  return `${formatNumber(kg)} kg`;
}

/**
 * Focus areas arrive as lowercase keys (`upper_body`). Join them into one
 * readable line — `Chest, shoulders and triceps` — rather than the `a · b · c`
 * chain the screens used to print.
 */
export function formatFocus(focus: string[] | null | undefined) {
  const parts = (focus ?? []).map((item) => item.replaceAll("_", " ").trim()).filter(Boolean);
  if (!parts.length) return "Full body";
  const [first, ...rest] = parts;
  const sentence = [`${first[0].toUpperCase()}${first.slice(1)}`, ...rest].join(", ");
  const lastComma = sentence.lastIndexOf(", ");
  return lastComma === -1 ? sentence : `${sentence.slice(0, lastComma)} and ${sentence.slice(lastComma + 2)}`;
}

/**
 * "Reps in reserve" is coaching jargon, and the app used to print it as a bare
 * `RIR 2` — including as a required input during a live session. Say it the way
 * a coach says it out loud. `null` means the plan set no target.
 */
export function formatSpareReps(rir: number | null | undefined) {
  if (rir == null) return null;
  if (rir === 0) return "go to your limit";
  return `leave ${rir} rep${rir === 1 ? "" : "s"} spare`;
}

/**
 * A `YYYY-MM-DD` day as an athlete would say it. Parsed from the parts rather
 * than handed to `new Date(iso)`, which reads a bare date as UTC midnight and so
 * lands on the previous day for anyone west of Greenwich.
 */
export function formatDay(iso: string | null | undefined) {
  if (!iso) return "No date set";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  const date = new Date(year, month - 1, day);
  const todayParts = todayIso().split("-").map(Number);
  const diffDays = Math.round((date.getTime() - new Date(todayParts[0], todayParts[1] - 1, todayParts[2]).getTime()) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
