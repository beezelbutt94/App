import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {HelpPage} from "@/components/HelpPage";
export const metadata:Metadata={title:"Help",description:"Answers about your account, menus and recipes, the shopping list, subscriptions and the Android app.",alternates:{canonical:"/en/help",languages:{bg:"/help",en:"/en/help"}}};
export default function Help(){return <SiteShell lang="en" alternate="/help"><HelpPage lang="en"/></SiteShell>;}
