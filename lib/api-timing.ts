/** Adds low-risk timing evidence to data APIs without logging request or user data. */
export function instrumentApiResponse(response: Response, route: string, startedAt: number): Response {
  const durationMs = performance.now() - startedAt;
  response.headers.set('Server-Timing', `app;dur=${durationMs.toFixed(1)}`);
  if (durationMs >= 750) {
    console.warn(`[slow-api] route=${route} status=${response.status} duration_ms=${Math.round(durationMs)}`);
  }
  return response;
}
