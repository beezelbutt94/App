import AdminMfaForm from "@/components/AdminMfaForm";
import { requireStaffMember } from "@/lib/staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "MFA · KoShiYam staff" };

/** Membership check before enrolling MFA; the enrollment page itself must work at aal1. */
export default async function StaffMfaPage() {
  await requireStaffMember();
  return <main className="wrap admin" style={{ paddingTop: 48, paddingBottom: 96 }}>
    <h1>Двуфакторно удостоверяване</h1>
    <p className="note">Административните действия са защитени с допълнителен фактор.</p>
    <AdminMfaForm />
  </main>;
}
