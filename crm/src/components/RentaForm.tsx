"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { euros } from "@/lib/constants";
import { CHARGES_FIXES, RENTA_GROUPS, RENTA_KEYS, calculer, lireMontant, moisLabel, type RentaKey, type RentaMois } from "@/lib/renta-fields";

type Props = {
  initial: RentaMois;
  precedent: RentaMois | null;
  estimation: { ca: number; cout: number; renseignes: number };
};

const enTexte = (n: number) => (n ? String(n).replace(".", ",") : "");

export default function RentaForm({ initial, precedent, estimation }: Props) {
  const router = useRouter();
  const [f, setF] = useState<Record<RentaKey, string>>(
    () => Object.fromEntries(RENTA_KEYS.map((k) => [k, enTexte(initial[k])])) as Record<RentaKey, string>,
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const nums = Object.fromEntries(RENTA_KEYS.map((k) => [k, lireMontant(f[k]) ?? 0])) as Record<RentaKey, number>;
  const r = calculer(nums);
  const set = (k: RentaKey, v: string) => {
    setF((s) => ({ ...s, [k]: v }));
    setMsg(null);
  };
  const arrondi = (n: number) => enTexte(Math.round(n));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch(`/api/rentabilite/${initial.mois}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(f),
    });
    const data = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) return setMsg({ ok: false, text: data?.error ?? "Erreur à l'enregistrement." });
    setMsg({ ok: true, text: "Enregistré ✓" });
    router.refresh();
  }

  return (
    <>
      <section className="kpis">
        <div className="kpi">
          <div className="lbl">Chiffre d&apos;affaires</div>
          <div className="val">{euros(r.ca)}</div>
          <div className="sub">restos {euros(nums.ca_restos)} · particuliers {euros(nums.ca_particuliers)}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Marge brute</div>
          <div className="val">{euros(r.margeBrute)}</div>
          <div className="sub">{r.tauxMarge != null ? `${Math.round(r.tauxMarge * 100)} % du CA` : "après ingrédients, pots, livraison"}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Charges fixes</div>
          <div className="val">{euros(r.fixes)}</div>
          <div className="sub">loyer, assurance, salaires…</div>
        </div>
        <div className={`kpi${r.benefice < 0 ? " alert" : r.benefice > 0 ? " good" : ""}`}>
          <div className="lbl">Bénéfice du mois</div>
          <div className="val">{euros(r.benefice)}</div>
          <div className="sub">{r.ca > 0 ? `${Math.round((r.benefice / r.ca) * 100)} % du CA` : "ce qui reste vraiment"}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Seuil de rentabilité</div>
          <div className="val">{r.seuil != null ? euros(r.seuil) : "—"}</div>
          <div className="sub">
            {r.seuil == null
              ? "CA minimum pour ne rien perdre"
              : r.ca >= r.seuil
                ? `✓ dépassé de ${euros(r.ca - r.seuil)}`
                : `il manque ${euros(r.seuil - r.ca)} de CA`}
          </div>
        </div>
      </section>

      <form className="card" onSubmit={save}>
        <div className="section-head">
          <h2>Saisie de {moisLabel(initial.mois).toLowerCase()}</h2>
          <span className="muted small">en euros, laisser vide = 0</span>
        </div>
        <div className="renta-groups">
          {RENTA_GROUPS.map((g) => (
            <fieldset key={g.titre} className="renta-group">
              <legend>{g.titre}</legend>
              {g.titre === "Charges fixes" && precedent && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => CHARGES_FIXES.forEach((k) => set(k, enTexte(precedent[k])))}
                >
                  ↺ Copier les charges de {moisLabel(precedent.mois).split(" ")[0].toLowerCase()}
                </button>
              )}
              {g.champs.map((c) => (
                <div className="field" key={c.key}>
                  <label htmlFor={c.key}>{c.label}</label>
                  <input id={c.key} value={f[c.key]} onChange={(e) => set(c.key, e.target.value)} inputMode="decimal" placeholder="0" />
                  {c.key === "ca_restos" && estimation.ca > 0 && (
                    <button type="button" className="hint" onClick={() => set("ca_restos", arrondi(estimation.ca))}>
                      Reprendre le CA des fiches clients : {euros(estimation.ca)}
                    </button>
                  )}
                  {c.key === "cout_matieres" && estimation.cout > 0 && (
                    <button type="button" className="hint" onClick={() => set("cout_matieres", arrondi(estimation.cout))}>
                      Estimer avec la marge des fiches : {euros(estimation.cout)} (tiras restos)
                    </button>
                  )}
                </div>
              ))}
            </fieldset>
          ))}
        </div>
        <div className="form-actions">
          <span className={`msg${msg ? (msg.ok ? " ok" : " err") : ""}`}>{msg?.text}</span>
          <button className="btn primary" disabled={saving}>
            {saving ? "Enregistrement…" : "Enregistrer le mois"}
          </button>
        </div>
      </form>
    </>
  );
}
