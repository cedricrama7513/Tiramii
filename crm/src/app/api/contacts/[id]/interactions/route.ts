import { addInteraction, getContact, parseInteraction, updateContact } from "@/lib/contacts";
import { parseId, readJson, sameSiteOnly } from "@/lib/http";

export async function POST(request: Request, ctx: RouteContext<"/api/contacts/[id]/interactions">) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const id = parseId((await ctx.params).id);
  if (id === null || !(await getContact(id))) return Response.json({ error: "Contact introuvable." }, { status: 404 });
  const parsed = parseInteraction(await readJson(request));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  await addInteraction(id, parsed.type, parsed.texte, parsed.date);
  if (parsed.relance !== undefined) await updateContact(id, { prochaine_relance: parsed.relance });
  return Response.json({ ok: true }, { status: 201 });
}
