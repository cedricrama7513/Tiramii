import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { loadProspects } from "../lib/data.js";

export default defineTool({
  description:
    "Cherche des restaurants prospects (probablement sans dessert maison) dans les Hauts-de-Seine (92), la Seine-Saint-Denis (93) et le Val-de-Marne (94). Filtre par département, ville ou code postal, et type de cuisine (en anglais, ex. japanese, pizza, indian, chinese, thai, turkish, lebanese, burger). Renvoie le total, la répartition par cuisine et un échantillon.",
  inputSchema: z.object({
    departement: z.enum(["92", "93", "94"]).optional(),
    ville_ou_cp: z
      .string()
      .optional()
      .describe("Nom de ville ou code postal, ex. Montreuil ou 93100"),
    cuisine: z.string().optional().describe("Type de cuisine en anglais"),
    limite: z.number().int().min(1).max(50).default(15),
  }),
  effect: "read",
  async execute({ departement, ville_ou_cp, cuisine, limite }) {
    const all = await loadProspects();
    const lieu = ville_ou_cp?.trim().toLowerCase();
    const cuis = cuisine?.trim().toLowerCase();
    const matches = all.filter(
      (p) =>
        (!departement || p.dept === departement) &&
        (!lieu ||
          p.ville.toLowerCase().includes(lieu) ||
          p.cp.startsWith(lieu) ||
          p.adresse.toLowerCase().includes(lieu)) &&
        (!cuis || p.cuisine.toLowerCase().includes(cuis)),
    );
    const parCuisine: Record<string, number> = {};
    for (const p of matches) {
      const key = p.cuisine || "non précisée";
      parCuisine[key] = (parCuisine[key] ?? 0) + 1;
    }
    const topCuisines = Object.entries(parCuisine)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([nom, nombre]) => ({ cuisine: nom, nombre }));
    const withAddress = [...matches].sort(
      (a, b) => Number(Boolean(b.adresse)) - Number(Boolean(a.adresse)),
    );
    return {
      total: matches.length,
      topCuisines,
      echantillon: withAddress.slice(0, limite),
    };
  },
});
