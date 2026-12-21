import "server-only";

/** Refuses writes sent from another site (Sec-Fetch-Site, or Origin when that header is absent). */
export function sameSiteOnly(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) {
    return site === "same-origin" || site === "none" ? null : forbidden();
  }
  const origin = request.headers.get("origin");
  return origin && origin !== "null" ? null : forbidden();
}

function forbidden(): Response {
  return Response.json({ error: "Requête refusée." }, { status: 403 });
}

export function parseId(raw: string): number | null {
  return /^\d{1,9}$/.test(raw) ? Number(raw) : null;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
