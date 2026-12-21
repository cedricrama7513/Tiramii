import "server-only";
import { sql } from "./db";
import { lireMontant } from "./renta-fields";

export type CaLigne = { contact_id: number; mois: string; montant: number };

export async function getCaPeriode(debut: string, fin: string): Promise<CaLigne[]> {
  return sql<CaLigne>(
    `select contact_id, mois, montant::float8 as montant from ca_clients where mois between $1 and $2 order by mois`,
    [debut, fin],
  );
}

export async function getCaContact(contactId: number, limit: number): Promise<CaLigne[]> {
  return sql<CaLigne>(
    `select contact_id, mois, montant::float8 as montant from ca_clients where contact_id = $1 order by mois desc limit $2`,
    [contactId, limit],
  );
}

/** Parses `{ montants: { "<contactId>": "1 234,50" | "" } }`; an empty value removes that month's entry. */
export function parseCaMois(body: unknown): { ok: true; set: [number, number][]; clear: number[] } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Données invalides." };
  const montants = (body as { montants?: unknown }).montants;
  if (typeof montants !== "object" || montants === null) return { ok: false, error: "Données invalides." };
  const entries = Object.entries(montants as Record<string, unknown>);
  if (entries.length > 500) return { ok: false, error: "Trop de lignes." };
  const set: [number, number][] = [];
  const clear: number[] = [];
  for (const [key, raw] of entries) {
    if (!/^\d{1,9}$/.test(key)) return { ok: false, error: "Restaurant invalide." };
    const id = Number(key);
    if (raw === "" || raw === null || raw === undefined) {
      clear.push(id);
      continue;
    }
    const n = lireMontant(raw);
    if (n === null) return { ok: false, error: "Un montant est invalide." };
    set.push([id, n]);
  }
  return { ok: true, set, clear };
}

export async function saveCaMois(mois: string, set: [number, number][], clear: number[]): Promise<void> {
  if (set.length > 0) {
    await sql(
      `insert into ca_clients (contact_id, mois, montant)
       select x.id, $1, x.montant from unnest($2::int[], $3::numeric[]) as x(id, montant)
       where exists (select 1 from contacts c where c.id = x.id)
       on conflict (contact_id, mois) do update set montant = excluded.montant, updated_at = now()`,
      [mois, set.map((s) => s[0]), set.map((s) => s[1])],
    );
  }
  if (clear.length > 0) {
    await sql(`delete from ca_clients where mois = $1 and contact_id = any($2::int[])`, [mois, clear]);
  }
  const touched = [...set.map((s) => s[0]), ...clear];
  if (touched.length > 0) {
    await sql(
      `update contacts c set ca_mensuel = (
         select montant from ca_clients x where x.contact_id = c.id order by x.mois desc limit 1
       ), updated_at = now()
       where c.id = any($1::int[]) and exists (select 1 from ca_clients x where x.contact_id = c.id)`,
      [touched],
    );
  }
}
