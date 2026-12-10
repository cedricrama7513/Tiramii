import { defineEval } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description:
    "Le conseiller calcule la marge d'un tiramisu avec l'outil au lieu de calculer de tête.",
  async test(t) {
    await t.send(
      "Je vends mon tiramisu Oreo 5 €, il me coûte 1,80 € à fabriquer. J'ai envie de baisser le prix à 4 € pour vendre plus. Bonne idée ?",
    );
    t.succeeded();
    t.calledTool("calcul_rentabilite");
  },
});
