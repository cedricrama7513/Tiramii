import Link from "next/link";
import { OBJECTIF_CLIENTS, euros, margeMensuelle, todayParis } from "@/lib/constants";
import { listContacts } from "@/lib/contacts";
import { getAnnee } from "@/lib/rentabilite";
import { MOIS_NOMS, calculer } from "@/lib/renta-fields";

export const metadata = { title: "Chiffre d'affaires · CRM Casa Dessert" };

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export default async function ChiffreAffaires({ searchParams }: PageProps<"/ca">) {
  const { annee: brut } = await searchParams;
  const anneeCourante = Number(todayParis().slice(0, 4));
  const annee = typeof brut === "string" && /^\d{4}$/.test(brut) ? Number(brut) : anneeCourante;
  const [lignes, contacts] = await Promise.all([getAnnee(annee), listContacts()]);

  const mois = MOIS_NOMS.map((nom, i) => {
    const ym = `${annee}-${String(i + 1).padStart(2, "0")}`;
    const l = lignes.find((x) => x.mois === ym);
    return { ym, nom, l, ca: l ? calculer(l).ca : 0, benefice: l ? calculer(l).benefice : 0 };
  });
  const saisis = mois.filter((m) => m.l);
  const caAnnee = saisis.reduce((s, m) => s + m.ca, 0);
  const beneficeAnnee = saisis.reduce((s, m) => s + m.benefice, 0);
  const moyenne = saisis.length ? caAnnee / saisis.length : 0;
  const meilleur = saisis.reduce<(typeof mois)[number] | null>((b, m) => (!b || m.ca > b.ca ? m : b), null);
  const maxMois = Math.max(1, ...mois.map((m) => m.ca));

  const canaux = [
    { key: "restos", label: "Restaurants", total: saisis.reduce((s, m) => s + m.l!.ca_restos, 0), cls: "c1" },
    { key: "particuliers", label: "Particuliers (site)", total: saisis.reduce((s, m) => s + m.l!.ca_particuliers, 0), cls: "c2" },
    { key: "autre", label: "Autre", total: saisis.reduce((s, m) => s + m.l!.ca_autre, 0), cls: "c3" },
  ];

  const clients = contacts.filter((c) => c.statut === "Client").sort((a, b) => (b.ca_mensuel ?? -1) - (a.ca_mensuel ?? -1));
  const caClients = clients.reduce((s, c) => s + (c.ca_mensuel ?? 0), 0);
  const renseignes = clients.filter((c) => c.ca_mensuel != null);
  const moyenneClient = renseignes.length ? caClients / renseignes.length : 0;
  const chicken = clients.filter((c) => c.enseigne === "Chicken Spot").reduce((s, c) => s + (c.ca_mensuel ?? 0), 0);
  const maxClient = Math.max(1, ...clients.map((c) => c.ca_mensuel ?? 0));

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h1>Chiffre d&apos;affaires</h1>
        <div className="month-nav">
          <Link className="btn small" href={`/ca?annee=${annee - 1}`} aria-label="Année précédente">
            ‹
          </Link>
          <strong>{annee}</strong>
          <Link className="btn small" href={`/ca?annee=${annee + 1}`} aria-label="Année suivante">
            ›
          </Link>
        </div>
      </div>

      <section className="kpis">
        <div className="kpi">
          <div className="lbl">CA {annee}</div>
          <div className="val">{euros(caAnnee)}</div>
          <div className="sub">
            {saisis.length} mois saisi{saisis.length > 1 ? "s" : ""} · bénéfice {euros(beneficeAnnee)}
          </div>
        </div>
        <div className="kpi">
          <div className="lbl">CA moyen / mois</div>
          <div className="val">{euros(moyenne)}</div>
          <div className="sub">{meilleur ? `meilleur mois : ${meilleur.nom.toLowerCase()} (${euros(meilleur.ca)})` : "aucun mois saisi"}</div>
        </div>
        <div className="kpi">
          <div className="lbl">CA restos actuel</div>
          <div className="val">{euros(caClients)} / mois</div>
          <div className="sub">
            soit {euros(caClients * 12)} / an · {renseignes.length} / {clients.length} fiches renseignées
          </div>
        </div>
        <div className={`kpi${pct(chicken, caClients) >= 50 ? " alert" : ""}`}>
          <div className="lbl">Dépendance Chicken Spot</div>
          <div className="val">{pct(chicken, caClients)} %</div>
          <div className="sub">du CA restos · {euros(chicken)} / mois</div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <h2>CA par mois</h2>
          <div className="legend">
            {canaux.map((c) => (
              <span key={c.key}>
                <i className={c.cls} /> {c.label}
              </span>
            ))}
          </div>
        </div>
        {saisis.length === 0 ? (
          <p className="muted small">
            Aucun mois saisi pour {annee}. Le CA se remplit depuis la page <Link href="/rentabilite">Rentabilité</Link>.
          </p>
        ) : (
          <div className="bars">
            {mois.map((m) => (
              <Link key={m.ym} href={`/rentabilite?mois=${m.ym}`} className="bar" title={`${m.nom} : ${euros(m.ca)}`}>
                <span className="bar-val">{m.ca ? euros(m.ca) : ""}</span>
                <span className="bar-stack" style={{ height: `${(m.ca / maxMois) * 100}%` }}>
                  {m.l && (
                    <>
                      <i className="c3" style={{ flexGrow: m.l.ca_autre }} />
                      <i className="c2" style={{ flexGrow: m.l.ca_particuliers }} />
                      <i className="c1" style={{ flexGrow: m.l.ca_restos }} />
                    </>
                  )}
                </span>
                <span className="bar-lbl">{m.nom.slice(0, 3)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="ca-grid">
        <section className="card">
          <div className="section-head">
            <h2>Répartition {annee}</h2>
          </div>
          <div className="split">
            {canaux.map((c) => (
              <div key={c.key} className="split-row">
                <div className="split-head">
                  <span>
                    <i className={c.cls} /> {c.label}
                  </span>
                  <strong>
                    {euros(c.total)} <span className="muted small">· {pct(c.total, caAnnee)} %</span>
                  </strong>
                </div>
                <div className="progress">
                  <span className={c.cls} style={{ width: `${pct(c.total, caAnnee)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="objectif">
            <h3>Objectif {OBJECTIF_CLIENTS} restaurants</h3>
            {moyenneClient > 0 ? (
              <p className="small">
                Avec {euros(moyenneClient)} par client et par mois, {OBJECTIF_CLIENTS} restos ={" "}
                <strong>{euros(moyenneClient * OBJECTIF_CLIENTS)} / mois</strong>, soit {euros(moyenneClient * OBJECTIF_CLIENTS * 12)} / an.
                Il manque {Math.max(0, OBJECTIF_CLIENTS - clients.length)} clients.
              </p>
            ) : (
              <p className="muted small">Renseignez le CA mensuel sur les fiches clients pour voir la projection.</p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="section-head">
            <h2>CA par client</h2>
            <span className="muted small">d&apos;après les fiches, par mois</span>
          </div>
          <div className="split">
            {clients.map((c) => (
              <Link key={c.id} href={`/contacts/${c.id}`} className="split-row client-row">
                <div className="split-head">
                  <span>
                    {c.nom}
                    {c.enseigne === "Chicken Spot" && <span className="pill cs">CS</span>}
                  </span>
                  <strong>
                    {c.ca_mensuel != null ? euros(c.ca_mensuel) : <span className="muted small">à renseigner</span>}
                    {c.ca_mensuel != null && <span className="muted small"> · marge {euros(margeMensuelle(c))}</span>}
                  </strong>
                </div>
                <div className="progress">
                  <span style={{ width: `${((c.ca_mensuel ?? 0) / maxClient) * 100}%` }} />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
