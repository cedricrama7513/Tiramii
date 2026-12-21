export const STATUTS = ["À contacter", "Dégustation", "Essai", "Client", "Inactif"] as const;
export type Statut = (typeof STATUTS)[number];

export const STATUT_AIDE: Record<Statut, string> = {
  "À contacter": "Prospect repéré",
  Dégustation: "Tiramisus offerts",
  Essai: "Commande d'essai",
  Client: "Commande régulièrement",
  Inactif: "Ne commande plus",
};

export const ENSEIGNES = ["Chicken Spot", "Autre resto", "Cantine / entreprise"] as const;

export const TYPES_INTERACTION = ["Appel", "Visite", "Dégustation", "Commande", "Message", "Note"] as const;
export type TypeInteraction = (typeof TYPES_INTERACTION)[number];

export const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"] as const;

export const OBJECTIF_CLIENTS = 50;
export const MARGE_DEFAUT = 28;

export type Contact = {
  id: number;
  nom: string;
  enseigne: string;
  statut: Statut;
  contact: string;
  telephone: string;
  adresse: string;
  cp: string;
  ville: string;
  jours_livraison: string;
  ca_mensuel: number | null;
  marge_pct: number;
  prochaine_relance: string | null;
  notes: string;
  derniere_interaction: string | null;
};

export type Interaction = {
  id: number;
  contact_id: number;
  date: string;
  type: TypeInteraction;
  texte: string;
};

export function wazeUrl(c: Pick<Contact, "adresse" | "cp" | "ville">): string | null {
  const q = [c.adresse, c.cp, c.ville].filter(Boolean).join(" ").trim();
  return q ? `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes` : null;
}

export function telUrl(tel: string): string | null {
  const digits = tel.replace(/[^\d+]/g, "");
  return digits.length >= 6 ? `tel:${digits}` : null;
}

export function euros(v: number | null | undefined): string {
  if (v == null) return "—";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
}

export function margeMensuelle(c: Pick<Contact, "ca_mensuel" | "marge_pct">): number | null {
  return c.ca_mensuel == null ? null : (c.ca_mensuel * c.marge_pct) / 100;
}

export function pctFr(v: number): string {
  return `${String(v).replace(".", ",")} %`;
}

export function dateFr(d: string | null): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function todayParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}
