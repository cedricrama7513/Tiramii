import { createContact, parseContactInput } from "@/lib/contacts";
import { readJson, sameSiteOnly } from "@/lib/http";

export async function POST(request: Request) {
  const refused = sameSiteOnly(request);
  if (refused) return refused;
  const parsed = parseContactInput(await readJson(request), true);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const id = await createContact(parsed.values);
  return Response.json({ id }, { status: 201 });
}
