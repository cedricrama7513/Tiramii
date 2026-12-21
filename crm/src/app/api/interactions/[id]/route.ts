import { deleteInteraction } from "@/lib/contacts";
import { parseId, sameSiteOnly } from "@/lib/http";

export async function DELETE(request: Request, ctx: RouteContext<"/api/interactions/[id]">) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const id = parseId((await ctx.params).id);
  if (id === null || !(await deleteInteraction(id))) return Response.json({ error: "Entrée introuvable." }, { status: 404 });
  return Response.json({ ok: true });
}
