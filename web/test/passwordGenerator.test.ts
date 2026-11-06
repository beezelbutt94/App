import { describe, expect, it } from "vitest";
import { generateStrongPassword } from "../lib/passwordGenerator";
import { isStrongPassword } from "../lib/passwordPolicy";

describe("secure local password generation", () => {
  it.each([8, 20, 72])("generates a policy-compliant password of %i characters", length => {
    for (let i = 0; i < 5; i++) {
      const output = generateStrongPassword(length);
      expect(output).toHaveLength(length);
      expect(isStrongPassword(output)).toBe(true);
    }
  });
  it("does not generate identical passwords on consecutive calls", () => {
    expect(generateStrongPassword()).not.toBe(generateStrongPassword());
  });
  it.each([0, 7, 73, 8.2, Number.NaN])("rejects invalid requested lengths (%s)", length => {
    expect(() => generateStrongPassword(length)).toThrow(RangeError);
  });
});
