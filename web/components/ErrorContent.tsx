"use client";
import Link from "next/link";
import {useEffect} from "react";

const COPY={
 bg:{title:"Нещо се обърка.",lead:"Страницата не успя да се зареди. Данните ти са наред — опитай отново след малко.",retry:"Опитай отново",home:"Към началото",homeHref:"/",ref:"Код за поддръжка"},
 en:{title:"Something went wrong.",lead:"This page could not load. Your data is safe; please try again in a moment.",retry:"Try again",home:"Go home",homeHref:"/en",ref:"Support code"},
} as const;

/** Shown when a page fails while rendering. Only the error digest (no message or stack) reaches the visitor. */
export function ErrorContent({lang,error,reset}:{lang:"bg"|"en";error:Error&{digest?:string};reset:()=>void}){
 const t=COPY[lang];
 useEffect(()=>{console.error(error);},[error]);
 return <section className="ks-status-page" role="alert"><div className="ks-content-width">
  <span className="ks-status-code" aria-hidden="true">!</span>
  <h1>{t.title}</h1><p>{t.lead}</p>
  <div className="ks-status-links"><button type="button" onClick={reset}>{t.retry}</button><Link href={t.homeHref}>{t.home}</Link></div>
  {error.digest&&<p className="note">{t.ref}: {error.digest}</p>}
 </div></section>;
}
