"use client";
import Link from "next/link";
import {useEffect} from "react";

/** The founder dashboard's error page: the API was slow or refused, or the session ended. Only the digest is shown. */
export default function AdminError({error,reset}:{error:Error&{digest?:string};reset:()=>void}){
 useEffect(()=>{console.error(error);},[error]);
 return <div className="wrap admin" role="alert">
  <h1>The dashboard could not load.</h1>
  <p>The API did not answer or refused the request, or your session expired. Nothing was changed.</p>
  <p><button type="button" onClick={reset}>Try again</button> · <Link href="/admin">Dashboard</Link> · <Link href="/admin/login">Sign in again</Link></p>
  {error.digest&&<p className="note">Support code: {error.digest}</p>}
 </div>;
}
