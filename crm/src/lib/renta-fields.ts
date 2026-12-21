export const RENTA_GROUPS = [
  {
    titre: "Chiffre d'affaires",
    champs: [
      { key: "ca_restos", label: "Restaurants (pro)" },
      { key: "ca_particuliers", label: "Particuliers (site)" },
      { key: "ca_autre", label: "Autre (événements…)" },
    ],
  },
  {
    titre: "Coûts des tiramisus",
    champs: [
      { key: "cout_matieres", label: "Ingrédients" },
      { key: "cout_emballages", label: "Pots, couvercles, étiquettes" },
      { key: "cout_livraison", label: "Livraison / essence" },
    ],
  },
  {
    titre: "Charges fixes",
    champs: [
      { key: "loyer", label: "Loyer / labo" },
      { key: "energie", label: "Électricité, eau" },
      { key: "assurance", label: "Assurance" },
      { key: "compta", label: "Comptable, banque" },
      { key: "salaires", label: "Salaires" },
      { key: "vehicule", label: "Véhicule" },
      { key: "autres", label: "Autres" },
    ],
  },
] as const;

export type RentaKey = (typeof RENTA_GROUPS)[number]["champs"][number]["key"];
export const RENTA_KEYS = RENTA_GROUPS.flatMap((g) => g.champs.map((c) => c.key)) as RentaKey[];
export const CHARGES_FIXES: RentaKey[] = ["loyer", "energie", "assurance", "compta", "salaires", "vehicule", "autres"];

export type RentaMois = { mois: string } & Record<RentaKey, number>;

export type RentaCalcul = {
  ca: number;
  couts: number;
  margeBrute: number;
  tauxMarge: number | null;
  fixes: number;
  benefice: number;
  seuil: number | null;
};

export function calculer(m: Record<RentaKey, number>): RentaCalcul {
  const ca = m.ca_restos + m.ca_particuliers + m.ca_autre;
  const couts = m.cout_matieres + m.cout_emballages + m.cout_livraison;
  const fixes = CHARGES_FIXES.reduce((s, k) => s + m[k], 0);
  const margeBrute = ca - couts;
  const tauxMarge = ca > 0 ? margeBrute / ca : null;
  return {
    ca,
    couts,
    margeBrute,
    tauxMarge,
    fixes,
    benefice: margeBrute - fixes,
    seuil: tauxMarge && tauxMarge > 0 ? fixes / tauxMarge : null,
  };
}

export const MOIS_NOMS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

export function moisLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MOIS_NOMS[m - 1]} ${y}`;
}

export function moisDecale(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function isMois(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

/** Accepts "1 234,50", "1234.5", numbers; empty means 0. */
export function lireMontant(v: unknown, max = 1_000_000): number | null {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", ".").replace(/[\s€]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}
