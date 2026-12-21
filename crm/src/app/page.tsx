import Link from "next/link";
import { OBJECTIF_CLIENTS, STATUTS, dateFr, euros, margeMensuelle, todayParis } from "@/lib/constants";
import { listContacts, listRecentInteractions } from "@/lib/contacts";
import { getPeriode } from "@/lib/rentabilite";
import { MOIS_NOMS, calculer, moisDecale, moisLabel } from "@/lib/renta-fields";
import { listARacheter } from "@/lib/stock";

const ICONES: Record<string, string> = { Appel: "📞", Visite: "🚪", Dégustation: "🍰", Commande: "🧾", Message: "💬", Note: "📝" };

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function evolution(actuel: number, avant: number | null) {
  if (avant == null || avant === 0) return null;
  return Math.round(((actuel - avant) / Math.abs(avant)) * 100);
}

function Delta({ v, suffixe }: { v: number | null; suffixe: string }) {
  if (v == null) return <span className="muted">{suffixe}</span>;
  return (
    <span className={v >= 0 ? "up" : "down"}>
      {v >= 0 ? "▲" : "▼"} {Math.abs(v)} % <span className="muted">{suffixe}</span>
    </span>
  );
}

export default async function Dashboard() {
  const today = todayParis();
  const moisCourant = today.slice(0, 7);
  const nomMois = moisLabel(moisCourant).split(" ")[0].toLowerCase();
  const debut = moisDecale(moisCourant, -11);
  const [contacts, activite, stockBas, renta] = await Promise.all([
    listContacts(),
    listRecentInteractions(6),
    listARacheter(),
    getPeriode(debut, moisCourant),
  ]);

  const douzeMois = Array.from({ length: 12 }, (_, i) => {
    const ym = moisDecale(debut, i);
    const ligne = renta.find((r) => r.mois === ym);
    return { ym, nom: MOIS_NOMS[Number(ym.slice(5)) - 1], r: ligne ? calculer(ligne) : null };
  });
  const ceMois = douzeMois[11].r;
  const moisPrec = douzeMois[10].r;
  const maxCa = Math.max(1, ...douzeMois.map((m) => m.r?.ca ?? 0));
  const ca12 = douzeMois.reduce((s, m) => s + (m.r?.ca ?? 0), 0);

  const clients = contacts.filter((c) => c.statut === "Client");
  const caClients = clients.reduce((s, c) => s + (c.ca_mensuel ?? 0), 0);
  const margeClients = clients.reduce((s, c) => s + (margeMensuelle(c) ?? 0), 0);
  const pctObjectif = Math.min(100, Math.round((clients.length / OBJECTIF_CLIENTS) * 100));
  const top = clients
    .filter((c) => c.ca_mensuel != null)
    .sort((a, b) => b.ca_mensuel! - a.ca_mensuel!)
    .slice(0, 5);
  const maxTop = Math.max(1, ...top.map((c) => c.ca_mensuel!));

  const pipeline = STATUTS.filter((s) => s !== "Inactif").map((s) => ({ s, n: contacts.filter((c) => c.statut === s).length }));
  const maxPipe = Math.max(1, ...pipeline.map((p) => p.n));
  const prospects = pipeline.filter((p) => p.s !== "Client").reduce((s, p) => s + p.n, 0);

  const inAWeek = addDays(today, 7);
  const relances = contacts
    .filter((c) => c.prochaine_relance && c.prochaine_relance <= inAWeek && c.statut !== "Inactif")
    .sort((a, b) => (a.prochaine_relance! < b.prochaine_relance! ? -1 : 1));
  const urgentes = relances.filter((c) => c.prochaine_relance! <= today).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tableau de bord</h1>
          <p className="muted small date">
            {new Date(`${today}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <Link href={`/rentabilite?mois=${moisCourant}`} className="btn">
          Saisir {nomMois}
        </Link>
      </div>

      <section className="dash-kpis">
        <Link href={`/rentabilite?mois=${moisCourant}`} className="stat">
          <span className="stat-lbl">CA de {nomMois}</span>
          <span className="stat-val">{ceMois ? euros(ceMois.ca) : "—"}</span>
          <span className="stat-sub">
            {ceMois ? <Delta v={evolution(ceMois.ca, moisPrec?.ca ?? null)} suffixe="vs mois dernier" /> : <span className="muted">mois pas encore saisi</span>}
          </span>
        </Link>
        <Link href={`/rentabilite?mois=${moisCourant}`} className="stat">
          <span className="stat-lbl">Bénéfice de {nomMois}</span>
          <span className={`stat-val${ceMois ? (ceMois.benefice < 0 ? " neg" : " pos") : ""}`}>{ceMois ? euros(ceMois.benefice) : "—"}</span>
          <span className="stat-sub">
            {ceMois ? (
              <Delta v={evolution(ceMois.benefice, moisPrec?.benefice ?? null)} suffixe="vs mois dernier" />
            ) : (
              <span className="muted">après toutes les charges</span>
            )}
          </span>
        </Link>
        <Link href="/restaurants" className="stat stat-ring">
          <span className="ring" style={{ "--p": pctObjectif } as React.CSSProperties}>
            <span>{pctObjectif}%</span>
          </span>
          <span className="stat-col">
            <span className="stat-lbl">Objectif 2027</span>
            <span className="stat-val">
              {clients.length}
              <small> / {OBJECTIF_CLIENTS}</small>
            </span>
            <span className="stat-sub muted">{Math.max(0, OBJECTIF_CLIENTS - clients.length)} restos à signer</span>
          </span>
        </Link>
        <Link href="/ca" className="stat">
          <span className="stat-lbl">CA restos / mois</span>
          <span className="stat-val">{euros(caClients)}</span>
          <span className="stat-sub muted">
            marge {euros(margeClients)} · {euros(caClients * 12)} / an
          </span>
        </Link>
      </section>

      <div className="dash-grid">
        <section className="card span-2">
          <div className="section-head">
            <div>
              <h2>Chiffre d&apos;affaires</h2>
              <p className="muted small">12 derniers mois · {euros(ca12)}</p>
            </div>
            <Link href="/ca" className="link-more">
              Détails →
            </Link>
          </div>
          {ca12 === 0 ? (
            <p className="empty">
              Aucun mois saisi. <Link href={`/rentabilite?mois=${moisCourant}`}>Saisir le CA de {nomMois}</Link>
            </p>
          ) : (
            <div className="bars dash-bars">
              {douzeMois.map((m) => (
                <Link
                  key={m.ym}
                  href={`/rentabilite?mois=${m.ym}`}
                  className={`bar${m.ym === moisCourant ? " now" : ""}`}
                  title={`${moisLabel(m.ym)} : ${euros(m.r?.ca ?? 0)}`}
                >
                  <span className="bar-val">{m.r?.ca ? euros(m.r.ca) : ""}</span>
                  <span className="bar-stack" style={{ height: `${((m.r?.ca ?? 0) / maxCa) * 100}%` }}>
                    <i className="c1" style={{ flexGrow: 1 }} />
                  </span>
                  <span className="bar-lbl">{m.nom.slice(0, 3)}</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="section-head">
            <div>
              <h2>Prospection</h2>
              <p className="muted small">{prospects} prospects en cours</p>
            </div>
            <Link href="/restaurants" className="link-more">
              Voir →
            </Link>
          </div>
          <div className="funnel">
            {pipeline.map((p, i) => (
              <div key={p.s} className="funnel-row">
                <span className="funnel-lbl">{p.s}</span>
                <span className="funnel-bar">
                  <span className={`f${i}`} style={{ width: `${Math.max(3, (p.n / maxPipe) * 100)}%` }} />
                </span>
                <strong>{p.n}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="section-head">
            <div>
              <h2>À faire</h2>
              <p className="muted small">
                {urgentes > 0 ? `${urgentes} relance${urgentes > 1 ? "s" : ""} pour aujourd'hui ou en retard` : "relances de la semaine et courses"}
              </p>
            </div>
          </div>
          {relances.length === 0 && stockBas.length === 0 ? (
            <p className="empty">Rien d&apos;urgent ✓</p>
          ) : (
            <ul className="todo">
              {relances.map((c) => {
                const late = c.prochaine_relance! < today;
                const isToday = c.prochaine_relance === today;
                return (
                  <li key={`r${c.id}`}>
                    <Link href={`/contacts/${c.id}`}>
                      <span className={`dot${late ? " late" : isToday ? " today" : ""}`} />
                      <span className="todo-main">
                        Relancer <strong>{c.nom}</strong>
                      </span>
                      <span className="muted small">{late ? "en retard" : isToday ? "aujourd'hui" : dateFr(c.prochaine_relance)}</span>
                    </Link>
                  </li>
                );
              })}
              {stockBas.map((i) => (
                <li key={`s${i.id}`}>
                  <Link href="/stock">
                    <span className="dot stock" />
                    <span className="todo-main">
                      Racheter <strong>{i.nom}</strong>
                    </span>
                    <span className="muted small">
                      reste {String(i.quantite).replace(".", ",")} {i.unite}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="section-head">
            <div>
              <h2>Meilleurs clients</h2>
              <p className="muted small">CA mensuel des fiches</p>
            </div>
            <Link href="/ca" className="link-more">
              Tous →
            </Link>
          </div>
          {top.length === 0 ? (
            <p className="empty">Renseignez le CA mensuel sur les fiches clients.</p>
          ) : (
            <ol className="top">
              {top.map((c, i) => (
                <li key={c.id}>
                  <Link href={`/contacts/${c.id}`}>
                    <span className="rank">{i + 1}</span>
                    <span className="top-main">
                      <span className="top-head">
                        <span>{c.nom}</span>
                        <strong>{euros(c.ca_mensuel)}</strong>
                      </span>
                      <span className="progress">
                        <span style={{ width: `${(c.ca_mensuel! / maxTop) * 100}%` }} />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="card">
          <div className="section-head">
            <div>
              <h2>Activité récente</h2>
              <p className="muted small">derniers échanges notés</p>
            </div>
          </div>
          {activite.length === 0 ? (
            <p className="empty">Aucun échange noté pour l&apos;instant.</p>
          ) : (
            <ul className="feed">
              {activite.map((a) => (
                <li key={a.id}>
                  <Link href={`/contacts/${a.contact_id}`}>
                    <span className="feed-ico">{ICONES[a.type] ?? "•"}</span>
                    <span className="feed-main">
                      <span>
                        <strong>{a.nom}</strong>{" "}
                        <span className="muted small">
                          · {a.type.toLowerCase()} · {dateFr(a.date)}
                        </span>
                      </span>
                      {a.texte && <span className="feed-txt">{a.texte}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
