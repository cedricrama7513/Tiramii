import "server-only";
import { sql } from "./db";
import { ENSEIGNES, STATUTS, TYPES_INTERACTION, type Contact, type Interaction } from "./constants";

const SELECT_CONTACT = `
  select c.id, c.nom, c.enseigne, c.statut, c.contact, c.telephone, c.adresse, c.cp, c.ville,
         c.jours_livraison, c.ca_mensuel::float8 as ca_mensuel, c.marge_pct::float8 as marge_pct,
         to_char(c.prochaine_relance, 'YYYY-MM-DD') as prochaine_relance, c.notes,
         (select to_char(max(i.date), 'YYYY-MM-DD') from interactions i where i.contact_id = c.id) as derniere_interaction
  from contacts c`;

export async function listContacts(): Promise<Contact[]> {
  return sql<Contact>(`${SELECT_CONTACT} order by c.nom`);
}

export async function getContact(id: number): Promise<Contact | null> {
  const rows = await sql<Contact>(`${SELECT_CONTACT} where c.id = $1`, [id]);
  return rows[0] ?? null;
}

export async function listInteractions(contactId: number): Promise<Interaction[]> {
  return sql<Interaction>(
    `select id, contact_id, to_char(date, 'YYYY-MM-DD') as date, type, texte
     from interactions where contact_id = $1 order by date desc, id desc`,
    [contactId],
  );
}

const TEXT_FIELDS = ["nom", "enseigne", "contact", "telephone", "adresse", "cp", "ville", "jours_livraison", "notes"] as const;
const MAX_LEN: Record<string, number> = { notes: 5000 };

export type ContactInput = Partial<Record<(typeof TEXT_FIELDS)[number] | "statut" | "ca_mensuel" | "marge_pct" | "prochaine_relance", unknown>>;

/** Returns the validated subset of fields, or an error message. */
export function parseContactInput(body: unknown, requireNom: boolean): { ok: true; values: Record<string, unknown> } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Données invalides." };
  const input = body as ContactInput;
  const values: Record<string, unknown> = {};
  for (const f of TEXT_FIELDS) {
    if (input[f] === undefined) continue;
    if (typeof input[f] !== "string") return { ok: false, error: `Champ ${f} invalide.` };
    values[f] = (input[f] as string).trim().slice(0, MAX_LEN[f] ?? 255);
  }
  if (values.enseigne && !(ENSEIGNES as readonly string[]).includes(values.enseigne as string)) values.enseigne = "Autre resto";
  if (input.statut !== undefined) {
    if (!(STATUTS as readonly unknown[]).includes(input.statut)) return { ok: false, error: "Statut invalide." };
    values.statut = input.statut;
  }
  if (input.ca_mensuel !== undefined) {
    if (input.ca_mensuel === null || input.ca_mensuel === "") values.ca_mensuel = null;
    else {
      const n = Number(String(input.ca_mensuel).replace(",", ".").replace(/\s/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return { ok: false, error: "CA mensuel invalide." };
      values.ca_mensuel = Math.round(n * 100) / 100;
    }
  }
  if (input.marge_pct !== undefined && input.marge_pct !== "" && input.marge_pct !== null) {
    const n = Number(String(input.marge_pct).replace(",", ".").replace(/[\s%]/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: "Marge invalide (entre 0 et 100 %)." };
    values.marge_pct = Math.round(n * 100) / 100;
  }
  if (input.prochaine_relance !== undefined) {
    if (input.prochaine_relance === null || input.prochaine_relance === "") values.prochaine_relance = null;
    else if (typeof input.prochaine_relance === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.prochaine_relance)) values.prochaine_relance = input.prochaine_relance;
    else return { ok: false, error: "Date de relance invalide." };
  }
  if ((requireNom || "nom" in values) && !values.nom) return { ok: false, error: "Le nom est obligatoire." };
  return { ok: true, values };
}

export async function createContact(values: Record<string, unknown>): Promise<number> {
  const cols = Object.keys(values);
  const rows = await sql<{ id: number }>(
    `insert into contacts (${cols.map((c) => `"${c}"`).join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
    cols.map((c) => values[c]),
  );
  return rows[0].id;
}

export async function updateContact(id: number, values: Record<string, unknown>): Promise<boolean> {
  const cols = Object.keys(values);
  if (cols.length === 0) return true;
  const rows = await sql<{ id: number }>(
    `update contacts set ${cols.map((c, i) => `"${c}" = $${i + 2}`).join(", ")}, updated_at = now() where id = $1 returning id`,
    [id, ...cols.map((c) => values[c])],
  );
  return rows.length > 0;
}

export async function deleteContact(id: number): Promise<boolean> {
  return (await sql(`delete from contacts where id = $1 returning id`, [id])).length > 0;
}

export function parseInteraction(body: unknown): { ok: true; type: string; texte: string; date: string; relance: string | null | undefined } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Données invalides." };
  const b = body as Record<string, unknown>;
  if (!(TYPES_INTERACTION as readonly unknown[]).includes(b.type)) return { ok: false, error: "Type invalide." };
  if (typeof b.texte !== "string") return { ok: false, error: "Texte invalide." };
  if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return { ok: false, error: "Date invalide." };
  let relance: string | null | undefined;
  if (b.relance === null || b.relance === "") relance = null;
  else if (typeof b.relance === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.relance)) relance = b.relance;
  else if (b.relance !== undefined) return { ok: false, error: "Date de relance invalide." };
  return { ok: true, type: b.type as string, texte: b.texte.trim().slice(0, 5000), date: b.date, relance };
}

export async function addInteraction(contactId: number, type: string, texte: string, date: string): Promise<void> {
  await sql(`insert into interactions (contact_id, type, texte, date) values ($1, $2, $3, $4)`, [contactId, type, texte, date]);
}

export async function deleteInteraction(id: number): Promise<boolean> {
  return (await sql(`delete from interactions where id = $1 returning id`, [id])).length > 0;
}

export type Activite = Interaction & { nom: string };

export async function listRecentInteractions(limit: number): Promise<Activite[]> {
  return sql<Activite>(
    `select i.id, i.contact_id, to_char(i.date, 'YYYY-MM-DD') as date, i.type, i.texte, c.nom
     from interactions i join contacts c on c.id = i.contact_id
     order by i.date desc, i.id desc limit $1`,
    [limit],
  );
}
