import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The official CPDP public address is https://cpdp.bg/; www.cpdp.bg is obsolete.\ndescribe("privacy policy regulator links", () => {
  for (const locale of ["bg", "en"] as const) {
    it(`uses the official HTTPS CPDP URL in ${locale}`, () => {
      const policy = readFileSync(
        resolve(process.cwd(), "content", "legal", locale, "privacy-policy.md"),
        "utf8",
      );
      expect(policy).toContain("[cpdp.bg](https://cpdp.bg/)");
      expect(policy).not.toMatch(/(?:https?:\/\/)?www\.cpdp\.bg/i);
    });
  }
});
