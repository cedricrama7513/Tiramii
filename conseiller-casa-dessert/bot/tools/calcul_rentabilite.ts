import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const round = (n: number) => Math.round(n * 100) / 100;

export default defineTool({
  description:
    "Calcule la rentabilité d'un produit ou d'une offre : marge par unité, taux de marge, bénéfice mensuel, seuil de rentabilité (unités à vendre par mois pour couvrir les charges fixes) et prix conseillé pour atteindre une marge cible. Montants en euros.",
  inputSchema: z.object({
    prix_vente: z.number().positive().describe("Prix de vente d'une unité (€)"),
    cout_unitaire: z
      .number()
      .min(0)
      .describe("Coût variable d'une unité : ingrédients + pot + étiquette (€)"),
    cout_livraison_unitaire: z
      .number()
      .min(0)
      .default(0)
      .describe("Part de livraison ou de commission par unité (€)"),
    unites_par_mois: z.number().min(0).default(0),
    charges_fixes_mensuelles: z
      .number()
      .min(0)
      .default(0)
      .describe("Loyer, assurance, abonnements, salaire fixe… (€ / mois)"),
    marge_cible_pct: z
      .number()
      .min(0)
      .max(95)
      .default(60)
      .describe("Taux de marge souhaité sur le prix de vente (%)"),
  }),
  effect: "read",
  async execute(input) {
    const coutVariable = input.cout_unitaire + input.cout_livraison_unitaire;
    const margeUnitaire = input.prix_vente - coutVariable;
    const ca = input.prix_vente * input.unites_par_mois;
    const margeTotale = margeUnitaire * input.unites_par_mois;
    const benefice = margeTotale - input.charges_fixes_mensuelles;
    const seuil =
      margeUnitaire > 0
        ? Math.ceil(input.charges_fixes_mensuelles / margeUnitaire)
        : null;
    return {
      cout_variable_unitaire: round(coutVariable),
      marge_unitaire: round(margeUnitaire),
      taux_marge_pct: round((margeUnitaire / input.prix_vente) * 100),
      chiffre_affaires_mensuel: round(ca),
      benefice_mensuel: round(benefice),
      seuil_rentabilite_unites_par_mois: seuil,
      prix_conseille_pour_marge_cible: round(
        coutVariable / (1 - input.marge_cible_pct / 100),
      ),
      alerte:
        margeUnitaire <= 0
          ? "Chaque unité vendue fait perdre de l'argent : le prix ne couvre pas les coûts."
          : null,
    };
  },
});
