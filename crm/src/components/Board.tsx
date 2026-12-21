"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { STATUTS, STATUT_AIDE, dateFr, telUrl, type Contact, type Statut } from "@/lib/constants";

export default function Board({ contacts, today }: { contacts: Contact[]; today: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return contacts;
    return contacts.filter((c) => [c.nom, c.ville, c.cp, c.enseigne, c.contact].join(" ").toLowerCase().includes(needle));
  }, [contacts, q]);

  async function move(c: Contact, statut: Statut) {
    setBusy(c.id);
    setError("");
    const res = await fetch(`/api/contacts/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statut }),
    });
    setBusy(null);
    if (!res.ok) setError((await res.json().catch(() => null))?.error ?? "Erreur, réessayez.");
    router.refresh();
  }

  return (
    <>
      <div className="section-head">
        <h2>Suivi des restaurants</h2>
        <div className="toolbar">
          <input className="search" type="search" placeholder="Rechercher un nom, une ville…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {error && <p className="msg err">{error}</p>}
      <div className="board">
        {STATUTS.map((statut, si) => {
          const items = filtered.filter((c) => c.statut === statut);
          return (
            <div className="col" key={statut}>
              <div className="col-head">
                <strong>{statut}</strong>
                <span className="count">{items.length}</span>
              </div>
              <div className="col-help">{STATUT_AIDE[statut]}</div>
              {items.map((c) => {
                const tel = telUrl(c.telephone);
                const relanceLate = c.prochaine_relance && c.prochaine_relance < today;
                const relanceToday = c.prochaine_relance === today;
                return (
                  <div className="tile" key={c.id}>
                    <Link href={`/contacts/${c.id}`} className="name">
                      {c.nom}
                    </Link>
                    <div className="meta">
                      {c.enseigne && <span className={`pill${c.enseigne === "Chicken Spot" ? " cs" : ""}`}>{c.enseigne}</span>}
                      {c.ville && <span>{c.ville}</span>}
                      {c.prochaine_relance && (
                        <span className={`pill${relanceLate ? " late" : relanceToday ? " soon" : ""}`}>⏰ {dateFr(c.prochaine_relance)}</span>
                      )}
                    </div>
                    <div className="actions">
                      <button className="btn small" disabled={si === 0 || busy === c.id} onClick={() => move(c, STATUTS[si - 1])} aria-label={`Reculer ${c.nom}`}>
                        ←
                      </button>
                      {tel && (
                        <a className="btn small" href={tel}>
                          📞 Appeler
                        </a>
                      )}
                      <button className="btn small" disabled={si === STATUTS.length - 1 || busy === c.id} onClick={() => move(c, STATUTS[si + 1])} aria-label={`Avancer ${c.nom}`}>
                        →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
