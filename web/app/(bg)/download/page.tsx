import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {DownloadPage} from "@/components/DownloadPage";
export const metadata:Metadata={title:"Изтегли приложението за Android",description:"Изтегли КоШиЯм за Android: седмично меню, списък за пазаруване и рецепти в джоба ти, и офлайн.",alternates:{canonical:"/download",languages:{bg:"/download",en:"/en/download"}}};
export default function Download(){return <SiteShell lang="bg" alternate="/en/download"><DownloadPage lang="bg"/></SiteShell>;}
