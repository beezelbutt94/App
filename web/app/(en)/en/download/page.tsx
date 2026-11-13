import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {DownloadPage} from "@/components/DownloadPage";
export const metadata:Metadata={title:"Download the Android app",description:"Download KoShiYam for Android: your weekly menu, shopping list and recipes in your pocket, even offline.",alternates:{canonical:"/en/download",languages:{bg:"/download",en:"/en/download"}}};
export default function Download(){return <SiteShell lang="en" alternate="/download"><DownloadPage lang="en"/></SiteShell>;}
