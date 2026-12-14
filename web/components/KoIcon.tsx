import type { ReactNode } from "react";
export type IconName = "brand" | "calendar" | "basket" | "book" | "search" | "arrow" | "users" | "wallet" | "shield" | "store" | "chef" | "news" | "settings" | "check" | "mobile" | "mail" | "home" | "leaf" | "clock" | "lightbulb" | "menu" | "globe";
const shapes: Record<IconName,ReactNode> = {
 brand:<><path d="M3.5 11h17"/><path d="M5 11c0 5 2.8 8 7 8s7-3 7-8"/><path d="M6 11c.8-2.4 3-3.6 6-3.6s5.2 1.2 6 3.6"/><path d="M11 7.4c0-.9.4-1.4 1-1.4s1 .5 1 1.4"/><path d="M9.5 4.6c-.6-.8.6-1.4 0-2.3M14.5 4.6c-.6-.8.6-1.4 0-2.3"/><path d="M5.1 12.8c-1.6-.1-2.1.7-1.9 1.4.2.7 1 1 2.2.8M18.9 12.8c1.6-.1 2.1.7 1.9 1.4-.2.7-1 1-2.2.8"/></>,
 calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 15h3M14 15h2"/></>,
 basket:<><path d="m4 10 2 11h12l2-11H4ZM8 10l4-7 4 7M3 10h18M9 14v3m6-3v3"/></>,
 book:<><path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1ZM12 6v14"/></>,
 search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
 arrow:<path d="M4 12h16m-6-6 6 6-6 6"/>,
 users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5v1"/></>,
 wallet:<><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18M15 14h3"/></>,
 shield:<><path d="m12 2 8 4v6c0 5-3.3 8.1-8 10-4.7-1.9-8-5-8-10V6Z"/><path d="m9 12 2 2 4-4"/></>,
 store:<><path d="M3 10h18l-2-6H5l-2 6ZM5 10v11h14V10M9 21v-7h6v7"/></>,
 chef:<><path d="M6 14a5 5 0 0 1-1-9 5 5 0 0 1 7-1 5 5 0 0 1 7 1 5 5 0 0 1-1 9v7H6ZM6 17h12"/></>,
 news:<><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h5v5H7zM15 8h3M15 12h3M7 16h11"/></>,
 settings:<><circle cx="12" cy="12" r="3"/><path d="m12 2 2 2 3-.5 1 3 3 2-1 3 1 3-3 2-.5 3-3-.5-2 2-2-2-3 .5-.5-3-3-2 1-3-1-3 3-2 .5-3 3 .5Z"/></>,
 check:<path d="m4 12 5 5L20 6"/>,
 mobile:<><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></>,
 mail:<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 7 9 7 9-7"/></>,
 home:<><path d="m3 11 9-8 9 8v10H3V11ZM9 21v-7h6v7"/></>,
 leaf:<><path d="M20 3c-10 0-16 4-16 12a6 6 0 0 0 6 6c8 0 12-6 10-18ZM5 20 17 8"/></>,
 clock:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
 lightbulb:<><path d="M9 18h6m-5 3h4M8 15a7 7 0 1 1 8 0l-1 3H9Z"/></>,
 menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
 globe:<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-6 5-6 13 0 18 6-5 6-13 0-18"/></>
};
export function KoIcon({name,size=22,className}:{name:IconName;size?:number;className?:string}){
 return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className}>{shapes[name]}</svg>;
}
