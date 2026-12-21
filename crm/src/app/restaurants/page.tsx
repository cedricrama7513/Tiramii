import Link from "next/link";
import Board from "@/components/Board";
import { OBJECTIF_CLIENTS, todayParis } from "@/lib/constants";
import { listContacts } from "@/lib/contacts";

export const metadata = { title: "Restaurants · CRM Casa Dessert" };

export default async function Restaurants() {
  const contacts = await listContacts();
  const clients = contacts.filter((c) => c.statut === "Client").length;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Restaurants</h1>
          <p className="muted small">
            {contacts.length} fiches · {clients} clients sur {OBJECTIF_CLIENTS}
          </p>
        </div>
        <Link href="/contacts/nouveau" className="btn gold">
          + Nouveau restaurant
        </Link>
      </div>
      <section className="card">
        <Board contacts={contacts} today={todayParis()} />
      </section>
    </>
  );
}
