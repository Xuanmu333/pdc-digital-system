export function sheetsErrorResponse(error: unknown, fallback: string): { error: string; status: number } {
  const details = error && typeof error === "object" ? error as { code?: unknown; response?: { status?: unknown }; message?: unknown } : {};
  const message = typeof details.message === "string" ? details.message : "";
  if (details.code === 429 || details.response?.status === 429 || /quota exceeded|rate limit|resource_exhausted/i.test(message)) {
    return { error: "Google Sheets 请求过多，请稍后重试", status: 503 };
  }
  return { error: fallback, status: 502 };
}
