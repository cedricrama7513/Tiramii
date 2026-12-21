import { createIngredient, parseIngredient } from "@/lib/stock";
import { readJson, sameSiteOnly } from "@/lib/http";

export async function POST(request: Request) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const parsed = parseIngredient(await readJson(request), true);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  return Response.json({ id: await createIngredient(parsed.values) });
}
