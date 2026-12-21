"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { euros } from "@/lib/constants";
import type { Ingredient } from "@/lib/stock";

const txt = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
const num = (s: string) => Number(s.replace(",", ".").replace(/\s/g, ""));
const fmt = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);

function etat(i: Ingredient): "rupture" | "bas" | "ok" | "libre" {
  if (i.seuil <= 0) return "libre";
  if (i.quantite <= 0) return "rupture";
  return i.quantite <= i.seuil ? "bas" : "ok";
}

const ETAT_LABEL = { rupture: "Rupture", bas: "À racheter", ok: "OK", libre: "" } as const;

async function patch(id: number, body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(`/api/ingredients/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return null;
  return (await res.json().catch(() => null))?.error ?? "Erreur à l'enregistrement.";
}

export default function StockManager({ initial }: { initial: Ingredient[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [nouveau, setNouveau] = useState({ nom: "", unite: "", quantite: "", seuil: "", prix_unitaire: "" });

  const update = async (id: number, values: Partial<Ingredient>) => {
    const before = items;
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...values } : i)));
    const err = await patch(id, values);
    setError(err);
    if (err) setItems(before);
  };

  const aRacheter = items.filter((i) => etat(i) === "bas" || etat(i) === "rupture");
  const valeur = items.reduce((s, i) => s + (i.prix_unitaire ?? 0) * i.quantite, 0);
  const sansPrix = items.filter((i) => i.prix_unitaire == null && i.quantite > 0).length;

  async function copierListe() {
    const lignes = aRacheter.map((i) => `- ${i.nom} (reste ${fmt(i.quantite)} ${i.unite})`);
    await navigator.clipboard?.writeText(`Courses Casa Dessert\n${lignes.join("\n")}`).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function ajouter(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/ingredients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nouveau),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return setError(data?.error ?? "Erreur à l'ajout.");
    setError(null);
    setNouveau({ nom: "", unite: "", quantite: "", seuil: "", prix_unitaire: "" });
    router.refresh();
  }

  async function supprimer(i: Ingredient) {
    if (!confirm(`Supprimer « ${i.nom} » du stock ?`)) return;
    const res = await fetch(`/api/ingredients/${i.id}`, { method: "DELETE" });
    if (!res.ok) return setError("Suppression impossible.");
    router.refresh();
  }

  return (
    <>
      <section className="kpis">
        <div className="kpi">
          <div className="lbl">Ingrédients suivis</div>
          <div className="val">{items.length}</div>
          <div className="sub">{items.filter((i) => i.seuil > 0).length} avec un seuil d&apos;alerte</div>
        </div>
        <div className={`kpi${aRacheter.length > 0 ? " alert" : ""}`}>
          <div className="lbl">À racheter</div>
          <div className="val">{aRacheter.length}</div>
          <div className="sub">sous le seuil ou en rupture</div>
        </div>
        <div className="kpi">
          <div className="lbl">Valeur du stock</div>
          <div className="val">{euros(valeur)}</div>
          <div className="sub">{sansPrix > 0 ? `${sansPrix} ingrédient${sansPrix > 1 ? "s" : ""} sans prix` : "quantité × prix d'achat"}</div>
        </div>
      </section>

      {aRacheter.length > 0 && (
        <section className="card alert-card">
          <div className="section-head">
            <h2>🛒 Liste de courses</h2>
            <button type="button" className="btn small" onClick={copierListe}>
              {copied ? "Copiée ✓" : "Copier la liste"}
            </button>
          </div>
          <div className="chips">
            {aRacheter.map((i) => (
              <span key={i.id} className="pill late">
                {i.nom} · reste {fmt(i.quantite)} {i.unite}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Stock</h2>
          <span className="muted small">± pour ajuster, seuil = quantité qui déclenche l&apos;alerte</span>
        </div>
        {error && <p className="msg err">{error}</p>}
        <div className="stock-list">
          <div className="stock-row stock-head">
            <span>Ingrédient</span>
            <span>Quantité</span>
            <span>Seuil</span>
            <span>Prix / unité</span>
            <span />
          </div>
          {items.map((i) => {
            const e = etat(i);
            return (
              <div key={i.id} className={`stock-row ${e}`}>
                <div className="stock-name">
                  <strong>{i.nom}</strong>
                  <span className="muted small">{i.unite}</span>
                  {ETAT_LABEL[e] && <span className={`pill ${e === "ok" ? "ok" : e === "bas" ? "soon" : "late"}`}>{ETAT_LABEL[e]}</span>}
                </div>
                <div className="stepper">
                  <button type="button" aria-label={`Retirer 1 ${i.nom}`} onClick={() => update(i.id, { quantite: Math.max(0, i.quantite - 1) })}>
                    −
                  </button>
                  <NumberCell value={i.quantite} label={`Quantité ${i.nom}`} onSave={(v) => update(i.id, { quantite: v ?? 0 })} />
                  <button type="button" aria-label={`Ajouter 1 ${i.nom}`} onClick={() => update(i.id, { quantite: i.quantite + 1 })}>
                    +
                  </button>
                </div>
                <NumberCell value={i.seuil} label={`Seuil ${i.nom}`} cap="Seuil d'alerte" onSave={(v) => update(i.id, { seuil: v ?? 0 })} />
                <NumberCell value={i.prix_unitaire} suffix="€" label={`Prix ${i.nom}`} cap="Prix / unité" nullable onSave={(v) => update(i.id, { prix_unitaire: v })} />
                <button type="button" className="linkbtn" onClick={() => supprimer(i)}>
                  supprimer
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <form className="card" onSubmit={ajouter}>
        <h2>Ajouter un ingrédient</h2>
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="field">
            <label htmlFor="ing-nom">Nom</label>
            <input id="ing-nom" value={nouveau.nom} onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })} placeholder="Ex. Pistache" required maxLength={100} />
          </div>
          <div className="field">
            <label htmlFor="ing-unite">Unité</label>
            <input id="ing-unite" value={nouveau.unite} onChange={(e) => setNouveau({ ...nouveau, unite: e.target.value })} placeholder="kg, paquet, pièce…" maxLength={100} />
          </div>
          <div className="field">
            <label htmlFor="ing-qte">Quantité</label>
            <input id="ing-qte" value={nouveau.quantite} onChange={(e) => setNouveau({ ...nouveau, quantite: e.target.value })} inputMode="decimal" placeholder="0" />
          </div>
          <div className="field">
            <label htmlFor="ing-seuil">Seuil d&apos;alerte</label>
            <input id="ing-seuil" value={nouveau.seuil} onChange={(e) => setNouveau({ ...nouveau, seuil: e.target.value })} inputMode="decimal" placeholder="0" />
          </div>
          <div className="field">
            <label htmlFor="ing-prix">Prix / unité (€)</label>
            <input id="ing-prix" value={nouveau.prix_unitaire} onChange={(e) => setNouveau({ ...nouveau, prix_unitaire: e.target.value })} inputMode="decimal" placeholder="facultatif" />
          </div>
        </div>
        <div className="form-actions">
          <span />
          <button className="btn primary">+ Ajouter</button>
        </div>
      </form>
    </>
  );
}

function NumberCell({
  value,
  suffix,
  label,
  cap,
  nullable,
  onSave,
}: {
  value: number | null;
  suffix?: string;
  label: string;
  cap?: string;
  nullable?: boolean;
  onSave: (v: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = draft.trim() === "" ? (nullable ? null : 0) : num(draft);
    setDraft(null);
    if (v !== null && (!Number.isFinite(v) || v < 0)) return;
    if (v !== value) onSave(v);
  };
  return (
    <label className={`num-cell${suffix ? " has-suffix" : ""}`}>
      {cap && <small className="cap">{cap}</small>}
      <input
        aria-label={label}
        value={draft ?? txt(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        inputMode="decimal"
        placeholder={nullable ? "—" : "0"}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </label>
  );
}
