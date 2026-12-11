import { describe, expect, it } from "vitest";
import { founderReservedActions, operatorRegistry } from "../lib/operatorRegistry";

describe("operator registry", () => {
  it("gives every position a unique identifier and a handoff", () => {
    expect(new Set(operatorRegistry.map(({ id }) => id)).size).toBe(operatorRegistry.length);
    for (const role of operatorRegistry) expect(role.handoff.length).toBeGreaterThan(0);
  });

  it("assigns every operation to exactly one operator and reserves founder operations", () => {
    const owners = new Map<string, string>();
    for (const role of operatorRegistry) {
      for (const action of role.actions) {
        expect(owners.has(action), action).toBe(false);
        owners.set(action, role.id);
      }
    }
    for (const action of founderReservedActions) expect(owners.has(action), action).toBe(false);
  });
});
