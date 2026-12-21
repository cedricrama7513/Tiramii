import Link from "next/link";
import ContactForm from "@/components/ContactForm";

export default function NewContactPage() {
  return (
    <>
      <Link href="/restaurants" className="muted small">
        ← Restaurants
      </Link>
      <div style={{ maxWidth: 760 }}>
        <ContactForm />
      </div>
    </>
  );
}
