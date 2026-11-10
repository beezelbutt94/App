import {redirect} from "next/navigation";
import {sessionClient} from "@/lib/supabase";
import { Landing } from "@/components/Landing";
import { SiteShell } from "@/components/SiteShell";

export default async function Home() {
  const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(user)redirect("/app");
  return <SiteShell lang="bg"><Landing lang="bg" /></SiteShell>;
}

