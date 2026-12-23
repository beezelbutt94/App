import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {HelpPage} from "@/components/HelpPage";
export const metadata:Metadata={title:"Помощ",description:"Отговори за профила, менюто и рецептите, списъка за пазаруване, абонамента и приложението за Android.",alternates:{canonical:"/help",languages:{bg:"/help",en:"/en/help"}}};
export default function Help(){return <SiteShell lang="bg" alternate="/en/help"><HelpPage lang="bg"/></SiteShell>;}
