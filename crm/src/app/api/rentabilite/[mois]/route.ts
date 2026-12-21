import { parseRenta, saveMois } from "@/lib/rentabilite";
import { isMois } from "@/lib/renta-fields";
import { readJson, sameSiteOnly } from "@/lib/http";

export async function PUT(request: Request, ctx: RouteContext<"/api/rentabilite/[mois]">) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const { mois } = await ctx.params;
  if (!isMois(mois)) return Response.json({ error: "Mois invalide." }, { status: 400 });
  const parsed = parseRenta(await readJson(request));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  await saveMois(mois, parsed.values);
  return Response.json({ ok: true });
}
