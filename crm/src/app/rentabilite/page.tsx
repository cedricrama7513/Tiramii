import Link from "next/link";
import RentaForm from "@/components/RentaForm";
import { euros, todayParis } from "@/lib/constants";
import { estimationClients, getAnnee, getMois, moisVide } from "@/lib/rentabilite";
import { MOIS_NOMS, calculer, isMois, moisDecale, moisLabel } from "@/lib/renta-fields";

export const metadata = { title: "Rentabilité · CRM Casa Dessert" };

export default async function Rentabilite({ searchParams }: PageProps<"/rentabilite">) {
  const { mois: brut } = await searchParams;
  const mois = isMois(brut) ? brut : todayParis().slice(0, 7);
  const annee = Number(mois.slice(0, 4));
  const [lignes, precedent, estimation] = await Promise.all([getAnnee(annee), getMois(moisDecale(mois, -1)), estimationClients()]);
  const courant = lignes.find((l) => l.mois === mois) ?? moisVide(mois);

  const parMois = MOIS_NOMS.map((nom, i) => {
    const ym = `${annee}-${String(i + 1).padStart(2, "0")}`;
    const ligne = lignes.find((l) => l.mois === ym);
    return { ym, nom, r: ligne ? calculer(ligne) : null };
  });
  const remplis = parMois.filter((m) => m.r);
  const total = remplis.reduce(
    (t, m) => ({ ca: t.ca + m.r!.ca, couts: t.couts + m.r!.couts, fixes: t.fixes + m.r!.fixes, benefice: t.benefice + m.r!.benefice }),
    { ca: 0, couts: 0, fixes: 0, benefice: 0 },
  );

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h1>Rentabilité</h1>
        <div className="month-nav">
          <Link className="btn small" href={`/rentabilite?mois=${moisDecale(mois, -1)}`} aria-label="Mois précédent">
            ‹
          </Link>
          <strong>{moisLabel(mois)}</strong>
          <Link className="btn small" href={`/rentabilite?mois=${moisDecale(mois, 1)}`} aria-label="Mois suivant">
            ›
          </Link>
        </div>
      </div>

      <RentaForm key={mois} initial={courant} precedent={precedent} estimation={estimation} />

      <section className="card">
        <div className="section-head">
          <h2>Année {annee}</h2>
          <span className="muted small">
            {remplis.length} mois saisi{remplis.length > 1 ? "s" : ""}
            {remplis.length > 0 && ` · bénéfice moyen ${euros(total.benefice / remplis.length)} / mois`}
          </span>
        </div>
        <div className="table-scroll">
          <table className="renta-table">
            <thead>
              <tr>
                <th>Mois</th>
                <th>CA</th>
                <th>Coûts tiras</th>
                <th>Charges fixes</th>
                <th>Bénéfice</th>
              </tr>
            </thead>
            <tbody>
              {parMois.map((m) => (
                <tr key={m.ym} className={m.ym === mois ? "current" : undefined}>
                  <td>
                    <Link href={`/rentabilite?mois=${m.ym}`}>{m.nom}</Link>
                  </td>
                  <td>{m.r ? euros(m.r.ca) : "—"}</td>
                  <td>{m.r ? euros(m.r.couts) : "—"}</td>
                  <td>{m.r ? euros(m.r.fixes) : "—"}</td>
                  <td className={m.r ? (m.r.benefice < 0 ? "neg" : "pos") : undefined}>{m.r ? euros(m.r.benefice) : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{euros(total.ca)}</td>
                <td>{euros(total.couts)}</td>
                <td>{euros(total.fixes)}</td>
                <td className={total.benefice < 0 ? "neg" : "pos"}>{euros(total.benefice)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
