import "server-only";
import { sql } from "./db";
import { lireMontant } from "./renta-fields";

export type Ingredient = {
  id: number;
  nom: string;
  unite: string;
  quantite: number;
  seuil: number;
  prix_unitaire: number | null;
};

export async function listIngredients(): Promise<Ingredient[]> {
  return sql<Ingredient>(
    `select id, nom, unite, quantite::float8 as quantite, seuil::float8 as seuil, prix_unitaire::float8 as prix_unitaire
     from ingredients order by nom`,
  );
}

export function parseIngredient(body: unknown, requireNom: boolean): { ok: true; values: Record<string, unknown> } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Données invalides." };
  const b = body as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  for (const f of ["nom", "unite"] as const) {
    if (b[f] === undefined) continue;
    if (typeof b[f] !== "string") return { ok: false, error: `Champ ${f} invalide.` };
    values[f] = (b[f] as string).trim().slice(0, 100);
  }
  if ("unite" in values && !values.unite) values.unite = "unité";
  for (const f of ["quantite", "seuil"] as const) {
    if (b[f] === undefined) continue;
    const n = lireMontant(b[f], 100_000);
    if (n === null) return { ok: false, error: f === "quantite" ? "Quantité invalide." : "Seuil invalide." };
    values[f] = n;
  }
  if (b.prix_unitaire !== undefined) {
    if (b.prix_unitaire === null || b.prix_unitaire === "") values.prix_unitaire = null;
    else {
      const n = lireMontant(b.prix_unitaire, 100_000);
      if (n === null) return { ok: false, error: "Prix invalide." };
      values.prix_unitaire = n;
    }
  }
  if ((requireNom || "nom" in values) && !values.nom) return { ok: false, error: "Le nom est obligatoire." };
  return { ok: true, values };
}

export async function createIngredient(values: Record<string, unknown>): Promise<number> {
  const cols = Object.keys(values);
  const rows = await sql<{ id: number }>(
    `insert into ingredients (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
    cols.map((c) => values[c]),
  );
  return rows[0].id;
}

export async function updateIngredient(id: number, values: Record<string, unknown>): Promise<boolean> {
  const cols = Object.keys(values);
  if (cols.length === 0) return true;
  const rows = await sql(
    `update ingredients set ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now() where id = $1 returning id`,
    [id, ...cols.map((c) => values[c])],
  );
  return rows.length > 0;
}

export async function deleteIngredient(id: number): Promise<boolean> {
  return (await sql(`delete from ingredients where id = $1 returning id`, [id])).length > 0;
}

export async function listARacheter(): Promise<Ingredient[]> {
  return sql<Ingredient>(
    `select id, nom, unite, quantite::float8 as quantite, seuil::float8 as seuil, prix_unitaire::float8 as prix_unitaire
     from ingredients where seuil > 0 and quantite <= seuil order by quantite / nullif(seuil, 0), nom`,
  );
}
