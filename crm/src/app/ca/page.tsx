import Link from "next/link";
import CaSaisie, { type LigneSaisie } from "@/components/CaSaisie";
import { euros, todayParis } from "@/lib/constants";
import { getCaPeriode } from "@/lib/ca";
import { listContacts } from "@/lib/contacts";
import { MOIS_NOMS, isMois, moisDecale, moisLabel } from "@/lib/renta-fields";

export const metadata = { title: "CA par restaurant · CRM Casa Dessert" };

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export default async function CaParRestaurant({ searchParams }: PageProps<"/ca">) {
  const { mois: brut } = await searchParams;
  const mois = isMois(brut) ? brut : todayParis().slice(0, 7);
  const moisPrec = moisDecale(mois, -1);
  const annee = mois.slice(0, 4);
  const [contacts, lignes] = await Promise.all([listContacts(), getCaPeriode(moisDecale(`${annee}-01`, -1), `${annee}-12`)]);

  const montant = (id: number, m: string) => lignes.find((l) => l.contact_id === id && l.mois === m)?.montant ?? null;
  const moisAnnee = MOIS_NOMS.map((nom, i) => ({ nom, ym: `${annee}-${String(i + 1).padStart(2, "0")}` }));
  const dansAnnee = lignes.filter((l) => l.mois.startsWith(annee));

  const saisie: LigneSaisie[] = contacts
    .filter((c) => c.statut === "Client" || montant(c.id, mois) != null)
    .map((c) => ({ id: c.id, nom: c.nom, enseigne: c.enseigne, montant: montant(c.id, mois), precedent: montant(c.id, moisPrec) }));

  const totalMois = saisie.reduce((s, l) => s + (l.montant ?? 0), 0);
  const totalPrec = lignes.filter((l) => l.mois === moisPrec).reduce((s, l) => s + l.montant, 0);
  const factures = saisie.filter((l) => (l.montant ?? 0) > 0).length;
  const clientsActifs = contacts.filter((c) => c.statut === "Client").length;
  const totalAnnee = dansAnnee.reduce((s, l) => s + l.montant, 0);

  const parResto = contacts
    .map((c) => {
      const lignesC = dansAnnee.filter((l) => l.contact_id === c.id);
      const total = lignesC.reduce((s, l) => s + l.montant, 0);
      return { c, total, nbMois: lignesC.length, parMois: moisAnnee.map((m) => montant(c.id, m.ym)) };
    })
    .filter((r) => r.nbMois > 0 || r.c.statut === "Client")
    .sort((a, b) => b.total - a.total);
  const maxResto = Math.max(1, ...parResto.map((r) => r.total));
  const chicken = parResto.filter((r) => r.c.enseigne === "Chicken Spot").reduce((s, r) => s + r.total, 0);
  const totauxMois = moisAnnee.map((m) => dansAnnee.filter((l) => l.mois === m.ym).reduce((s, l) => s + l.montant, 0));
  const evol = totalPrec > 0 ? Math.round(((totalMois - totalPrec) / totalPrec) * 100) : null;
  const nomMois = moisLabel(mois).split(" ")[0].toLowerCase();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>CA par restaurant</h1>
          <p className="muted small">ce que chaque client te rapporte, mois par mois</p>
        </div>
        <div className="month-nav">
          <Link className="btn small" href={`/ca?mois=${moisPrec}`} aria-label="Mois précédent">
            ‹
          </Link>
          <strong>{moisLabel(mois)}</strong>
          <Link className="btn small" href={`/ca?mois=${moisDecale(mois, 1)}`} aria-label="Mois suivant">
            ›
          </Link>
        </div>
      </div>

      <section className="dash-kpis">
        <div className="stat">
          <span className="stat-lbl">CA restos de {nomMois}</span>
          <span className="stat-val">{euros(totalMois)}</span>
          <span className="stat-sub">
            {evol != null ? (
              <span className={evol >= 0 ? "up" : "down"}>
                {evol >= 0 ? "▲" : "▼"} {Math.abs(evol)} % <span className="muted">vs mois dernier</span>
              </span>
            ) : (
              <span className="muted">pas de mois précédent saisi</span>
            )}
          </span>
        </div>
        <div className="stat">
          <span className="stat-lbl">Restos facturés</span>
          <span className="stat-val">
            {factures}
            <small> / {clientsActifs}</small>
          </span>
          <span className="stat-sub muted">{factures ? `${euros(totalMois / factures)} en moyenne par resto` : "aucun montant saisi"}</span>
        </div>
        <div className="stat">
          <span className="stat-lbl">CA restos {annee}</span>
          <span className="stat-val">{euros(totalAnnee)}</span>
          <span className="stat-sub muted">{parResto.filter((r) => r.total > 0).length} restaurants ont commandé</span>
        </div>
        <div className={`stat${pct(chicken, totalAnnee) >= 50 ? " warn" : ""}`}>
          <span className="stat-lbl">Part Chicken Spot</span>
          <span className="stat-val">{pct(chicken, totalAnnee)} %</span>
          <span className="stat-sub muted">du CA restos {annee} · {euros(chicken)}</span>
        </div>
      </section>

      <div className="ca-grid">
        <section className="card">
          <div className="section-head">
            <h2>Saisie de {nomMois}</h2>
          </div>
          <CaSaisie key={mois} mois={mois} moisPrecedent={moisPrec} lignes={saisie} />
        </section>

        <section className="card">
          <div className="section-head">
            <div>
              <h2>Classement {annee}</h2>
              <p className="muted small">total de l&apos;année par restaurant</p>
            </div>
          </div>
          {totalAnnee === 0 ? (
            <p className="empty">Le classement apparaît dès le premier mois saisi.</p>
          ) : (
            <ol className="top">
              {parResto
                .filter((r) => r.total > 0)
                .map((r, i) => (
                  <li key={r.c.id}>
                    <Link href={`/contacts/${r.c.id}`}>
                      <span className="rank">{i + 1}</span>
                      <span className="top-main">
                        <span className="top-head">
                          <span>
                            {r.c.nom}
                            {r.c.enseigne === "Chicken Spot" && <span className="pill cs">CS</span>}
                          </span>
                          <strong>{euros(r.total)}</strong>
                        </span>
                        <span className="progress">
                          <span style={{ width: `${(r.total / maxResto) * 100}%` }} />
                        </span>
                        <span className="muted small">
                          {pct(r.total, totalAnnee)} % du CA · {euros(r.total / r.nbMois)} / mois en moyenne
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
            </ol>
          )}
        </section>
      </div>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Tableau {annee}</h2>
            <p className="muted small">restaurants × mois · cliquez un mois pour le saisir</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="renta-table grid-table">
            <thead>
              <tr>
                <th>Restaurant</th>
                {moisAnnee.map((m) => (
                  <th key={m.ym} className={m.ym === mois ? "current" : undefined}>
                    <Link href={`/ca?mois=${m.ym}`}>{m.nom.slice(0, 3)}</Link>
                  </th>
                ))}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {parResto.map((r) => (
                <tr key={r.c.id}>
                  <td>
                    <Link href={`/contacts/${r.c.id}`}>{r.c.nom}</Link>
                  </td>
                  {r.parMois.map((v, i) => (
                    <td key={i} className={moisAnnee[i].ym === mois ? "current" : undefined}>
                      {v != null ? Math.round(v).toLocaleString("fr-FR") : <span className="muted">·</span>}
                    </td>
                  ))}
                  <td>
                    <strong>{euros(r.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {totauxMois.map((t, i) => (
                  <td key={i} className={moisAnnee[i].ym === mois ? "current" : undefined}>
                    {t ? Math.round(t).toLocaleString("fr-FR") : "·"}
                  </td>
                ))}
                <td>{euros(totalAnnee)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
