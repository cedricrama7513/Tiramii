import Link from "next/link";
import ContactForm from "@/components/ContactForm";

export default function NewContactPage() {
  return (
    <>
      <Link href="/" className="muted small">
        ← Retour au tableau
      </Link>
      <div style={{ maxWidth: 760 }}>
        <ContactForm />
      </div>
    </>
  );
}
