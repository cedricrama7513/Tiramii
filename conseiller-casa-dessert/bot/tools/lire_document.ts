import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { DOCUMENTS, readDataFile } from "../lib/data.js";

export default defineTool({
  description:
    "Lit un document interne de Casa Dessert : plan_action (plan d'action CA sur 90 jours, KPI, objectifs), catalogue (produits, prix particuliers, conditions de livraison et promos), suivi_factures_pro (compte prépayé 500 €, relances des restaurants clients).",
  inputSchema: z.object({
    document: z.enum(["plan_action", "catalogue", "suivi_factures_pro"]),
  }),
  effect: "read",
  async execute({ document }) {
    return { document, contenu: await readDataFile(DOCUMENTS[document]) };
  },
});
