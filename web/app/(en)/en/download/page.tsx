import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {DownloadPage} from "@/components/DownloadPage";
export const metadata:Metadata={title:"Add KoShiYam to your home screen",description:"See how to open your menu and shopping list in your phone or desktop browser.",alternates:{canonical:"/en/download",languages:{bg:"/download",en:"/en/download"}}};
export default function Download(){return <SiteShell lang="en" alternate="/download"><DownloadPage lang="en"/></SiteShell>;}
