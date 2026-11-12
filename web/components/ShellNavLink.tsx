"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import type {ReactNode} from "react";
/** A shell link that marks itself as the current page, so the lime "selected" style and screen readers agree. */
export default function ShellNavLink({href,children}:{href:string;children:ReactNode}) {
 const path=usePathname();
 const current=path!==null&&(href==="/app"?path==="/app":path===href||path.startsWith(href+"/"));
 return <Link href={href} aria-current={current?"page":undefined}>{children}</Link>;
}
