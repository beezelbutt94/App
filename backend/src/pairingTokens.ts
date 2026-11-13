import {createHash,randomBytes} from "node:crypto";
export const hashPairSecret=(secret:string)=>createHash("sha256").update(`koshiyam-pair-v1:${secret}`).digest("hex");
export const newPairSecret=()=>randomBytes(32).toString("base64url");
export const validPairSecret=(secret:unknown):secret is string=>typeof secret==="string"&&/^[A-Za-z0-9_-]{43}$/.test(secret);
export const pairingCode=(hash:string)=>String(parseInt(hash.slice(0,12),16)%1000000).padStart(6,"0");
