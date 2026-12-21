import Link from "next/link";
import { notFound } from "next/navigation";
import ContactForm from "@/components/ContactForm";
import Journal from "@/components/Journal";
import { dateFr, euros, margeMensuelle, pctFr, telUrl, todayParis, wazeUrl } from "@/lib/constants";
import { getContact, listInteractions } from "@/lib/contacts";

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const contact = await getContact(Number(id));
  if (!contact) notFound();
  const entries = await listInteractions(contact.id);
  const tel = telUrl(contact.telephone);
  const waze = wazeUrl(contact);

  return (
    <>
      <Link href="/restaurants" className="muted small">
        ← Restaurants
      </Link>
      <div className="fiche-head">
        <div>
          <h1>{contact.nom}</h1>
          <p className="muted small" style={{ margin: "6px 0 0" }}>
            <span className="pill statut">{contact.statut}</span> {contact.enseigne && `· ${contact.enseigne}`}
            {contact.ville && ` · ${contact.ville}`} · CA mensuel {euros(contact.ca_mensuel)}
            {contact.ca_mensuel != null && ` · marge ${euros(margeMensuelle(contact))} (${pctFr(contact.marge_pct)})`} · dernier échange {dateFr(contact.derniere_interaction)}
          </p>
        </div>
        <div className="quick">
          {tel && (
            <a className="btn primary" href={tel}>
              📞 Appeler
            </a>
          )}
          {waze && (
            <a className="btn" href={waze} target="_blank" rel="noopener noreferrer">
              🚗 Waze
            </a>
          )}
        </div>
      </div>
      <div className="fiche-grid">
        <ContactForm key={`${contact.id}-${contact.statut}-${contact.prochaine_relance}`} contact={contact} />
        <Journal contactId={contact.id} entries={entries} today={todayParis()} />
      </div>
    </>
  );
}
