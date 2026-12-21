import "server-only";
import { sql } from "./db";
import { RENTA_KEYS, lireMontant, type RentaKey, type RentaMois } from "./renta-fields";

const SELECT = `select mois, ${RENTA_KEYS.map((k) => `${k}::float8 as ${k}`).join(", ")} from rentabilite_mois`;

export function moisVide(mois: string): RentaMois {
  return { mois, ...(Object.fromEntries(RENTA_KEYS.map((k) => [k, 0])) as Record<RentaKey, number>) };
}

export async function getAnnee(annee: number): Promise<RentaMois[]> {
  return sql<RentaMois>(`${SELECT} where mois like $1 order by mois`, [`${annee}-%`]);
}

export async function getMois(mois: string): Promise<RentaMois | null> {
  return (await sql<RentaMois>(`${SELECT} where mois = $1`, [mois]))[0] ?? null;
}

export function parseRenta(body: unknown): { ok: true; values: Record<RentaKey, number> } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Données invalides." };
  const b = body as Record<string, unknown>;
  const values = {} as Record<RentaKey, number>;
  for (const k of RENTA_KEYS) {
    const n = lireMontant(b[k]);
    if (n === null) return { ok: false, error: "Un montant est invalide." };
    values[k] = n;
  }
  return { ok: true, values };
}

export async function saveMois(mois: string, values: Record<RentaKey, number>): Promise<void> {
  const cols = RENTA_KEYS;
  await sql(
    `insert into rentabilite_mois (mois, ${cols.join(", ")}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")})
     on conflict (mois) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}, updated_at = now()`,
    [mois, ...cols.map((c) => values[c])],
  );
}

/** What the CRM client sheets imply for a month: restaurant revenue and its ingredient cost. */
export async function estimationClients(): Promise<{ ca: number; cout: number; renseignes: number }> {
  const rows = await sql<{ ca: number; cout: number; renseignes: number }>(
    `select coalesce(sum(ca_mensuel), 0)::float8 as ca,
            coalesce(sum(ca_mensuel * (100 - marge_pct) / 100), 0)::float8 as cout,
            count(ca_mensuel)::int as renseignes
     from contacts where statut = 'Client'`,
  );
  return rows[0];
}

export async function getPeriode(debut: string, fin: string): Promise<RentaMois[]> {
  return sql<RentaMois>(`${SELECT} where mois between $1 and $2 order by mois`, [debut, fin]);
}
