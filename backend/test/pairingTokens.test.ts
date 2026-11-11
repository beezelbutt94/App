import {describe,it,expect} from "vitest";
import {hashPairSecret,newPairSecret,pairingCode,validPairSecret} from "../src/pairingTokens.js";
describe("QR binding capabilities",()=>{
 it("uses independent 256-bit challenge and device proofs",()=>{const a=newPairSecret(),b=newPairSecret();expect(validPairSecret(a)).toBe(true);expect(a).not.toBe(b);expect(hashPairSecret(a)).toHaveLength(64);expect(hashPairSecret(a)).not.toContain(a);});
 it("rejects permanent identifiers and short tokens",()=>{for(const x of ["user-id","123456","",null,"x".repeat(100)])expect(validPairSecret(x)).toBe(false)});
 it("shows the same six-digit verification code for one claim",()=>{const h=hashPairSecret(newPairSecret());expect(pairingCode(h)).toMatch(/^\d{6}$/);expect(pairingCode(h)).toBe(pairingCode(h))});
});
