"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { euros } from "@/lib/constants";
import { lireMontant, moisLabel } from "@/lib/renta-fields";

export type LigneSaisie = { id: number; nom: string; enseigne: string; montant: number | null; precedent: number | null };

const enTexte = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

export default function CaSaisie({ mois, moisPrecedent, lignes }: { mois: string; moisPrecedent: string; lignes: LigneSaisie[] }) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<number, string>>(() => Object.fromEntries(lignes.map((l) => [l.id, enTexte(l.montant)])));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const total = lignes.reduce((s, l) => s + (lireMontant(vals[l.id]) ?? 0), 0);
  const totalPrec = lignes.reduce((s, l) => s + (l.precedent ?? 0), 0);
  const aPrecedent = lignes.some((l) => l.precedent != null);
  const nomPrec = moisLabel(moisPrecedent).split(" ")[0].toLowerCase();
  const set = (id: number, v: string) => {
    setVals((s) => ({ ...s, [id]: v }));
    setMsg(null);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch(`/api/ca/${mois}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ montants: vals }),
    });
    const data = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) return setMsg({ ok: false, text: data?.error ?? "Erreur à l'enregistrement." });
    setMsg({ ok: true, text: "Enregistré ✓" });
    router.refresh();
  }

  if (lignes.length === 0) {
    return (
      <p className="empty">
        Aucun client pour l&apos;instant. Passez un restaurant à l&apos;étape « Client » dans <Link href="/restaurants">Restaurants</Link>.
      </p>
    );
  }

  return (
    <form onSubmit={save}>
      <div className="saisie-head">
        <span className="muted small">
          {lignes.length} restaurants · en euros, vide = pas de commande
        </span>
        {aPrecedent && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setVals(Object.fromEntries(lignes.map((l) => [l.id, enTexte(l.precedent)])));
              setMsg(null);
            }}
          >
            ↺ Copier {nomPrec}
          </button>
        )}
      </div>
      <div className="saisie">
        {lignes.map((l) => {
          const v = lireMontant(vals[l.id]);
          const diff = v != null && vals[l.id] !== "" && l.precedent != null ? v - l.precedent : null;
          return (
            <label key={l.id} className="saisie-row">
              <span className="saisie-nom">
                <strong>{l.nom}</strong>
                <span className="muted small">
                  {nomPrec} : {l.precedent != null ? euros(l.precedent) : "—"}
                  {diff != null && diff !== 0 && <span className={diff > 0 ? "up" : "down"}> {diff > 0 ? "▲" : "▼"} {euros(Math.abs(diff))}</span>}
                </span>
              </span>
              <span className="num-cell has-suffix">
                <input value={vals[l.id] ?? ""} onChange={(e) => set(l.id, e.target.value)} inputMode="decimal" placeholder="0" aria-label={`CA ${l.nom}`} />
                <span className="suffix">€</span>
              </span>
            </label>
          );
        })}
      </div>
      <div className="saisie-total">
        <span>
          Total {moisLabel(mois).split(" ")[0].toLowerCase()}
          {totalPrec > 0 && (
            <span className={`small ${total >= totalPrec ? "up" : "down"}`}>
              {" "}
              {total >= totalPrec ? "▲" : "▼"} {Math.round((Math.abs(total - totalPrec) / totalPrec) * 100)} % vs {nomPrec}
            </span>
          )}
        </span>
        <strong>{euros(total)}</strong>
      </div>
      <div className="form-actions">
        <span className={`msg${msg ? (msg.ok ? " ok" : " err") : ""}`}>{msg?.text}</span>
        <button className="btn primary" disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer le mois"}
        </button>
      </div>
    </form>
  );
}
