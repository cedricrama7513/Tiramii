"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { TYPES_INTERACTION, dateFr, type Interaction } from "@/lib/constants";

const ICONS: Record<string, string> = { Appel: "📞", Visite: "🚪", Dégustation: "🍰", Commande: "🧾", Message: "💬", Note: "📝" };

function plusDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function Journal({ contactId, entries, today }: { contactId: number; entries: Interaction[]; today: string }) {
  const router = useRouter();
  const [type, setType] = useState<string>("Appel");
  const [date, setDate] = useState(today);
  const [texte, setTexte] = useState("");
  const [relance, setRelance] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const res = await fetch(`/api/contacts/${contactId}/interactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, date, texte, ...(relance ? { relance } : {}) }),
    });
    setSaving(false);
    if (!res.ok) return setError((await res.json().catch(() => null))?.error ?? "Erreur, réessayez.");
    setTexte("");
    setRelance("");
    router.refresh();
  }

  async function remove(id: number) {
    if (!confirm("Supprimer cette entrée du journal ?")) return;
    await fetch(`/api/interactions/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <section className="card">
      <div className="section-head">
        <h2>Journal</h2>
        <span className="muted small">{entries.length} entrée{entries.length > 1 ? "s" : ""}</span>
      </div>
      <form onSubmit={add} style={{ display: "grid", gap: 10 }}>
        <div className="chips">
          {TYPES_INTERACTION.map((t) => (
            <button type="button" key={t} className={`chip${type === t ? " on" : ""}`} onClick={() => setType(t)}>
              {ICONS[t]} {t}
            </button>
          ))}
        </div>
        <textarea rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ce qui s'est dit, ce qui a été commandé…" maxLength={5000} />
        <div className="form-grid">
          <div className="field">
            <label htmlFor="j-date">Date</label>
            <input id="j-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="j-relance">Prochaine relance</label>
            <input id="j-relance" type="date" value={relance} onChange={(e) => setRelance(e.target.value)} />
          </div>
        </div>
        <div className="chips">
          {[
            ["Dans 3 j", 3],
            ["Dans 1 sem.", 7],
            ["Dans 1 mois", 30],
          ].map(([label, d]) => (
            <button type="button" key={label} className="chip" onClick={() => setRelance(plusDays(today, d as number))}>
              ⏰ {label}
            </button>
          ))}
        </div>
        <div className="toolbar">
          <button className="btn gold" disabled={saving}>
            {saving ? "Ajout…" : "Ajouter au journal"}
          </button>
          {error && <span className="msg err">{error}</span>}
        </div>
      </form>
      {entries.length > 0 && (
        <ul className="timeline">
          {entries.map((e) => (
            <li key={e.id}>
              <div className="head">
                <span>
                  {ICONS[e.type]} <strong>{e.type}</strong> · {dateFr(e.date)}
                </span>
                <button type="button" className="linkbtn" onClick={() => remove(e.id)}>
                  supprimer
                </button>
              </div>
              {e.texte && <div className="txt">{e.texte}</div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
