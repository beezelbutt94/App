import { redirect } from "next/navigation";
export default function SignupPage() { redirect("/app/login?mode=register"); }
