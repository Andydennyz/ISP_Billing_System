export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/** Reads `Authorization: Bearer <token>` from a request, or null if absent. */
export function getBearerToken(req: Request): string | null {
  const header = req.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Reads the credential from either `Bearer <token>` or HTTP Basic (token as the
 * password). Basic is what FreeRADIUS rlm_rest sends natively.
 */
export function getAuthToken(req: Request): string | null {
  const bearer = getBearerToken(req);
  if (bearer) return bearer;
  const header = req.headers.get("Authorization");
  const match = header ? /^Basic\s+(.+)$/i.exec(header.trim()) : null;
  if (!match) return null;
  try {
    const decoded = atob(match[1]);
    const separator = decoded.indexOf(":");
    return separator === -1 ? null : decoded.slice(separator + 1);
  } catch {
    return null;
  }
}

/** Parses a JSON object body, returning null for invalid or non-object JSON. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    return Object.fromEntries(Object.entries(parsed));
  } catch {
    return null;
  }
}

function redactSensitiveValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitiveValues);
  if (typeof value !== "object" || value === null) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      /password|secret/i.test(key) ? "[REDACTED]" : redactSensitiveValues(child),
    ]),
  );
}

export function redactSensitiveJson(value: unknown): string {
  return JSON.stringify(redactSensitiveValues(value)) ?? "[REDACTED]";
}

export function redactStoredSensitiveJson(value: string): string {
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null) return "[REDACTED]";
    return redactSensitiveJson(parsed);
  } catch {
    return "[REDACTED]";
  }
}
