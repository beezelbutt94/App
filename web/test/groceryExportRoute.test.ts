import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const m = vi.hoisted(() => ({ user: vi.fn(), menu: vi.fn(), lines: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sessionClient: async () => ({ auth: { getUser: m.user }, from: m.from }) }));
import { GET } from "../app/(bg)/app/menus/[id]/export/route";
const id = "f96cb398-9527-4f90-a90b-c170492f5701";
const row = { ingredient_id: "tomatoes", product_id: null, display_name: "Домати; червени", quantity_needed: 0.5, unit: "kg", packs: 1, cost_eur: 2.5,
  checked: false, price_source: "baseline" };
const request = (query = "") => GET(new NextRequest(`https://qa.example.test/app/menus/${id}/export${query}`), {
  params: Promise.resolve({ id }),
});
beforeEach(() => {
  vi.clearAllMocks();
  m.user.mockResolvedValue({ data: { user: { id: "owner" } }, error: null });
  m.menu.mockResolvedValue({ data: { id }, error: null });
  m.lines.mockResolvedValue({ data: [row], error: null, count: 1 });
  m.from.mockImplementation((table: string) => {
    if (table === "menus") return { select: () => ({ eq: () => ({ maybeSingle: m.menu }) }) };
    if (table === "grocery_items") return { select: () => ({ eq: () => ({ order: () => ({ range: m.lines }) }) }) };
    throw Error("Unexpected data source");
  });
});
describe("private grocery downloads", () => {
  it("downloads an actual XLSX ZIP by default with private response headers", async () => {
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(response.headers.get("content-disposition")).toContain(`${id}.xlsx`);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect([...new Uint8Array(await response.arrayBuffer()).slice(0, 2)]).toEqual([0x50, 0x4b]);
  });
  it.each(["?format=xlsx", "?format=csv", "?format=csv&delimiter=semicolon"])("refuses mismatched saved products in %s", async query => {
    m.lines.mockResolvedValue({ data: [row, { ...row, ingredient_id: "carrots", display_name: "ПЮРЕ БЕБЕЛАН ЯБЪЛКИ КАЙСИИ МОРКОВИ И ВИТ С 4М 190ГР" }], error: null, count: 2 });
    const response = await request(query);
    expect(response.status).toBe(422);
    expect(response.headers.has("content-disposition")).toBe(false);
    expect(await response.text()).toContain("Не ги купувай");
  });
  it("retains explicit UTF-8 CSV with its BOM and safe quoted Bulgarian text", async () => {
    const response = await request("?format=csv");
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toContain(`${id}.csv`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain('"Домати; червени","0.5","kg"');
  });
  it("supports semicolon-separated CSV for regional spreadsheet settings", async () => {
    const response = await request("?format=csv&delimiter=semicolon");
    expect(await response.text()).toContain('"Домати; червени";"0.5";"kg"');
  });
  it.each(["?format=exe", "?format=csv&delimiter=tab"])("rejects unsupported format options before reading records: %s", async query => {
    expect((await request(query)).status).toBe(400);
    expect(m.from).not.toHaveBeenCalled();
  });
  it("requires a verified user before reading records", async () => {
    m.user.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    const response = await request();
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(m.from).not.toHaveBeenCalled();
  });
  it("does not load another account's rows when menu RLS denies visibility", async () => {
    m.menu.mockResolvedValue({ data: null, error: null });
    expect((await request()).status).toBe(404);
    expect(m.lines).not.toHaveBeenCalled();
  });
  it.each(["?format=xlsx", "?format=csv"])("refuses a partial list instead of exporting truncated data: %s", async query => {
    m.lines.mockResolvedValue({ data: [row], error: null, count: 502 });
    expect((await request(query)).status).toBe(422);
  });
  it("fails closed when the row count or database read is unavailable", async () => {
    m.lines.mockResolvedValue({ data: [row], error: null, count: null });
    expect((await request()).status).toBe(503);
    m.lines.mockResolvedValue({ data: null, error: { message: "private connection details" }, count: null });
    const response = await request();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private connection");
  });
  it.each(["?format=xlsx", "?format=csv"])("does not export corrupt saved numeric values: %s", async query => {
    m.lines.mockResolvedValue({ data: [{ ...row, cost_eur: null }], error: null, count: 1 });
    expect((await request(query)).status).toBe(503);
  });
});
