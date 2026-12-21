import { deleteContact, parseContactInput, updateContact } from "@/lib/contacts";
import { parseId, readJson, sameSiteOnly } from "@/lib/http";

export async function PATCH(request: Request, ctx: RouteContext<"/api/contacts/[id]">) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const id = parseId((await ctx.params).id);
  if (id === null) return Response.json({ error: "Contact introuvable." }, { status: 404 });
  const parsed = parseContactInput(await readJson(request), false);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  if (!(await updateContact(id, parsed.values))) return Response.json({ error: "Contact introuvable." }, { status: 404 });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/contacts/[id]">) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const id = parseId((await ctx.params).id);
  if (id === null || !(await deleteContact(id))) return Response.json({ error: "Contact introuvable." }, { status: 404 });
  return Response.json({ ok: true });
}
