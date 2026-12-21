"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ENSEIGNES, JOURS, MARGE_DEFAUT, STATUTS, euros, type Contact } from "@/lib/constants";

type FormState = {
  nom: string;
  enseigne: string;
  statut: string;
  contact: string;
  telephone: string;
  adresse: string;
  cp: string;
  ville: string;
  jours_livraison: string;
  ca_mensuel: string;
  marge_pct: string;
  prochaine_relance: string;
  notes: string;
};

function toForm(c?: Contact): FormState {
  return {
    nom: c?.nom ?? "",
    enseigne: c?.enseigne || "Autre resto",
    statut: c?.statut ?? "À contacter",
    contact: c?.contact ?? "",
    telephone: c?.telephone ?? "",
    adresse: c?.adresse ?? "",
    cp: c?.cp ?? "",
    ville: c?.ville ?? "",
    jours_livraison: c?.jours_livraison ?? "",
    ca_mensuel: c?.ca_mensuel != null ? String(c.ca_mensuel).replace(".", ",") : "",
    marge_pct: String(c?.marge_pct ?? MARGE_DEFAUT).replace(".", ","),
    prochaine_relance: c?.prochaine_relance ?? "",
    notes: c?.notes ?? "",
  };
}

export default function ContactForm({ contact }: { contact?: Contact }) {
  const router = useRouter();
  const [f, setF] = useState<FormState>(() => toForm(contact));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));
  const caNum = Number(f.ca_mensuel.replace(",", ".").replace(/\s/g, ""));
  const pctNum = Number(f.marge_pct.replace(",", ".").replace(/[\s%]/g, ""));
  const margePreview = f.ca_mensuel && Number.isFinite(caNum) && Number.isFinite(pctNum) ? (caNum * pctNum) / 100 : null;
  const jours = f.jours_livraison ? f.jours_livraison.split(",") : [];
  const toggleJour = (j: string) =>
    setF((s) => ({ ...s, jours_livraison: JOURS.filter((x) => (x === j ? !jours.includes(j) : jours.includes(x))).join(",") }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const res = await fetch(contact ? `/api/contacts/${contact.id}` : "/api/contacts", {
      method: contact ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(f),
    });
    const data = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) return setMsg({ ok: false, text: data?.error ?? "Erreur, réessayez." });
    if (contact) {
      setMsg({ ok: true, text: "Enregistré ✓" });
      router.refresh();
    } else {
      router.push(`/contacts/${data.id}`);
    }
  }

  async function remove() {
    if (!contact || !confirm(`Supprimer ${contact.nom} et tout son journal ?`)) return;
    const res = await fetch(`/api/contacts/${contact.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/restaurants");
      router.refresh();
    } else setMsg({ ok: false, text: "Suppression impossible." });
  }

  return (
    <form onSubmit={save} className="card">
      <div className="section-head">
        <h2>{contact ? "Fiche" : "Nouveau contact"}</h2>
      </div>
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="nom">Nom du restaurant</label>
          <input id="nom" value={f.nom} onChange={set("nom")} required maxLength={255} placeholder="Ex. Pizzeria Da Marco" />
        </div>
        <div className="field">
          <label htmlFor="statut">Étape</label>
          <select id="statut" value={f.statut} onChange={set("statut")}>
            {STATUTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="enseigne">Type</label>
          <select id="enseigne" value={f.enseigne} onChange={set("enseigne")}>
            {ENSEIGNES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="contact">Personne à contacter</label>
          <input id="contact" value={f.contact} onChange={set("contact")} maxLength={255} placeholder="Prénom, rôle" />
        </div>
        <div className="field">
          <label htmlFor="telephone">Téléphone</label>
          <input id="telephone" type="tel" value={f.telephone} onChange={set("telephone")} maxLength={255} />
        </div>
        <div className="field full">
          <label htmlFor="adresse">Adresse</label>
          <input id="adresse" value={f.adresse} onChange={set("adresse")} maxLength={255} />
        </div>
        <div className="field">
          <label htmlFor="cp">Code postal</label>
          <input id="cp" value={f.cp} onChange={set("cp")} maxLength={10} inputMode="numeric" />
        </div>
        <div className="field">
          <label htmlFor="ville">Ville</label>
          <input id="ville" value={f.ville} onChange={set("ville")} maxLength={255} />
        </div>
        <div className="field">
          <label htmlFor="ca_mensuel">CA mensuel (€)</label>
          <input id="ca_mensuel" value={f.ca_mensuel} onChange={set("ca_mensuel")} inputMode="decimal" placeholder="Ex. 250" />
        </div>
        <div className="field">
          <label htmlFor="marge_pct">Marge (%)</label>
          <input id="marge_pct" value={f.marge_pct} onChange={set("marge_pct")} inputMode="decimal" placeholder={String(MARGE_DEFAUT)} />
          {margePreview != null && <span className="muted small">≈ {euros(margePreview)} de marge par mois</span>}
        </div>
        <div className="field">
          <label htmlFor="prochaine_relance">Prochaine relance</label>
          <input id="prochaine_relance" type="date" value={f.prochaine_relance} onChange={set("prochaine_relance")} />
        </div>
        <div className="field full">
          <label>Jours de livraison</label>
          <div className="chips">
            {JOURS.map((j) => (
              <button type="button" key={j} className={`chip${jours.includes(j) ? " on" : ""}`} onClick={() => toggleJour(j)}>
                {j}
              </button>
            ))}
          </div>
        </div>
        <div className="field full">
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" rows={4} value={f.notes} onChange={set("notes")} maxLength={5000} placeholder="Parfums préférés, quantités, infos utiles…" />
        </div>
      </div>
      <div className="form-actions">
        <div className="toolbar">
          <button className="btn primary" disabled={saving}>
            {saving ? "Enregistrement…" : contact ? "Enregistrer" : "Créer le contact"}
          </button>
          {msg && <span className={`msg ${msg.ok ? "ok" : "err"}`}>{msg.text}</span>}
        </div>
        {contact && (
          <button type="button" className="btn danger" onClick={remove}>
            Supprimer
          </button>
        )}
      </div>
    </form>
  );
}
