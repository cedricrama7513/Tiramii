import Link from "next/link";
import Board from "@/components/Board";
import { OBJECTIF_CLIENTS, dateFr, euros, margeMensuelle, todayParis } from "@/lib/constants";
import { listContacts } from "@/lib/contacts";
import { countARacheter } from "@/lib/stock";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function Home() {
  const [contacts, aRacheter] = await Promise.all([listContacts(), countARacheter()]);
  const today = todayParis();
  const inAWeek = addDays(today, 7);

  const clients = contacts.filter((c) => c.statut === "Client");
  const prospects = contacts.filter((c) => ["À contacter", "Dégustation", "Essai"].includes(c.statut));
  const caTotal = clients.reduce((s, c) => s + (c.ca_mensuel ?? 0), 0);
  const caRenseigne = clients.filter((c) => c.ca_mensuel != null).length;
  const chickenCa = clients.filter((c) => c.enseigne === "Chicken Spot").reduce((s, c) => s + (c.ca_mensuel ?? 0), 0);
  const margeTotal = clients.reduce((s, c) => s + (margeMensuelle(c) ?? 0), 0);
  const margeAnnuelle = margeTotal * 12;
  const relances = contacts
    .filter((c) => c.prochaine_relance && c.prochaine_relance <= inAWeek && c.statut !== "Inactif")
    .sort((a, b) => (a.prochaine_relance! < b.prochaine_relance! ? -1 : 1));
  const dues = relances.filter((c) => c.prochaine_relance! <= today).length;
  const pct = Math.min(100, Math.round((clients.length / OBJECTIF_CLIENTS) * 100));

  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h1>Bonjour 👋</h1>
        <span className="muted small">{new Date(`${today}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</span>
      </div>

      <section className="kpis">
        <div className="kpi">
          <div className="lbl">Clients actifs</div>
          <div className="val">
            {clients.length} / {OBJECTIF_CLIENTS}
          </div>
          <div className="progress"><span style={{ width: `${pct}%` }} /></div>
          <div className="sub">objectif 2027</div>
        </div>
        <div className="kpi">
          <div className="lbl">Prospects en cours</div>
          <div className="val">{prospects.length}</div>
          <div className="sub">à contacter, dégustation ou essai</div>
        </div>
        <div className="kpi">
          <div className="lbl">CA mensuel des clients</div>
          <div className="val">{euros(caTotal)}</div>
          <div className="sub">
            {caRenseigne} / {clients.length} clients renseignés
            {caTotal > 0 && ` · Chicken Spot ${Math.round((chickenCa / caTotal) * 100)} %`}
          </div>
        </div>
        <div className="kpi">
          <div className="lbl">Marge mensuelle</div>
          <div className="val">{euros(margeTotal)}</div>
          <div className="sub">
            {caTotal > 0 ? `${Math.round((margeTotal / caTotal) * 100)} % du CA · ${euros(margeAnnuelle)} / an` : "renseignez le CA des clients"}
          </div>
        </div>
        <div className={`kpi${dues > 0 ? " alert" : ""}`}>
          <div className="lbl">Relances à faire</div>
          <div className="val">{dues}</div>
          <div className="sub">aujourd&apos;hui ou en retard</div>
        </div>
      </section>

      {aRacheter > 0 && (
        <Link href="/stock" className="card alert-card stock-alert">
          🛒 <strong>{aRacheter} ingrédient{aRacheter > 1 ? "s" : ""} à racheter</strong>
          <span className="muted small">voir le stock →</span>
        </Link>
      )}

      <section className="card">
        <div className="section-head">
          <h2>À relancer cette semaine</h2>
        </div>
        {relances.length === 0 ? (
          <p className="muted small">
            Aucune relance prévue. Ajoutez une date de « prochaine relance » sur une fiche ou dans le journal.
          </p>
        ) : (
          <div className="relances">
            {relances.map((c) => {
              const late = c.prochaine_relance! < today;
              const isToday = c.prochaine_relance === today;
              return (
                <Link key={c.id} href={`/contacts/${c.id}`} className={`relance${late ? " late" : isToday ? " today" : ""}`}>
                  <span className="when">{late ? "En retard" : isToday ? "Aujourd'hui" : dateFr(c.prochaine_relance)}</span>
                  <span>
                    <strong>{c.nom}</strong>
                    <span className="muted small"> · {c.statut}{c.ville ? ` · ${c.ville}` : ""}</span>
                  </span>
                  <span className="muted small">{c.telephone}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <Board contacts={contacts} today={today} />
      </section>
    </>
  );
}
