import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {BrochuresPage} from "@/components/BrochuresPage";
export const revalidate=900;
export const metadata:Metadata={title:"Брошури тази седмица",description:"Актуалните брошури на Lidl, Kaufland, BILLA, Фантастико, T Market, CBA и METRO на едно място, обновявани всяка сутрин.",alternates:{canonical:"/broshuri",languages:{bg:"/broshuri",en:"/en/brochures"}}};
export default function Page(){return <SiteShell lang="bg" alternate="/en/brochures"><BrochuresPage lang="bg"/></SiteShell>;}
