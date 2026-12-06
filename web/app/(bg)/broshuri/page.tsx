import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {BrochuresPage} from "@/components/BrochuresPage";
export const revalidate=900;
export const metadata:Metadata={title:"Брошури и каталози на супермаркетите в България",description:"Официални брошури на Lidl, Kaufland, BILLA, Фантастико, T Market, CBA и METRO. Избери магазин и разгледай неговия каталог.",alternates:{canonical:"/broshuri",languages:{bg:"/broshuri",en:"/en/brochures"}}};
export default function Page(){return <SiteShell lang="bg" alternate="/en/brochures"><BrochuresPage lang="bg"/></SiteShell>;}
