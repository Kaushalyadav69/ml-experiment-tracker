export interface Run { id: string; name: string; status: string; params: Record<string, unknown>; metrics: Record<string, number[]>; notes: string }
export interface Ranked { rank: number | null; name: string; params: Record<string, unknown>; final: Record<string, number> }
export interface Experiment {
  id: string; name: string; updated: number; runs: Run[]; metrics: string[];
  result: { metric: string; goal: 'min' | 'max'; best: string | null; ranking: Ranked[] } | null;
  explanation: string | null; explained_by: string | null; explanation_old: boolean;
}
export interface Listed { id: string; name: string; updated: number; summary: { runs: number; best?: string; metric?: string; value?: number } }
export interface Key { id: string; name: string; hint: string; scopes: string[]; created: number; expires: number; last_used: number | null; key?: string }
export interface User { name: string; email: string }
export type NewRun = { name: string; params?: Record<string, unknown>; metrics: Record<string, number | number[]>; notes?: string };

export class ApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function api<T = unknown>(method: string, route: string, data?: unknown, geminiKey?: string): Promise<T> {
  let reply: Response, body;
  try {
    reply = await fetch('/api/v1/' + route, {
      method, body: data === undefined ? undefined : JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', ...(geminiKey && { 'X-Gemini-Key': geminiKey }) },
    });
    body = await reply.json();
  } catch {
    throw new ApiError('offline', 'Could not reach the server. Check your connection and try again.');
  }
  if (!reply.ok) throw new ApiError(body.error?.code ?? 'unknown', body.error?.message ?? 'Something went wrong. Try again.');
  return body;
}
