import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {DownloadPage} from "@/components/DownloadPage";
export const metadata:Metadata={title:"Добави КоШиЯм на началния екран",description:"Виж как да отваряш менюто и списъка си за покупки в браузъра на телефона или компютъра.",alternates:{canonical:"/download",languages:{bg:"/download",en:"/en/download"}}};
export default function Download(){return <SiteShell lang="bg" alternate="/en/download"><DownloadPage lang="bg"/></SiteShell>;}
