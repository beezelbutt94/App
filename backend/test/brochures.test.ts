import { describe, expect, it } from "vitest";
import { chainOfUrl, parseValidity, pickBrochures, weeklyBrochurePage } from "../src/brochures.js";

describe("brochure validity", () => {
  it("reads the common Bulgarian date formats", () => {
    expect(parseValidity("Брошура 13.11 - 19.11.2026", "2026-11-13")).toEqual({ validFrom: "2026-11-13", validTo: "2026-11-19" });
    expect(parseValidity("валидна от 13.11. до 19.11.", "2026-11-13")).toEqual({ validFrom: "2026-11-13", validTo: "2026-11-19" });
    expect(parseValidity("13.11.2026 – 19.11.2026", "2026-11-13")).toEqual({ validFrom: "2026-11-13", validTo: "2026-11-19" });
    expect(parseValidity("29.12 - 04.01.2027", "2026-12-29")).toEqual({ validFrom: "2026-12-29", validTo: "2027-01-04" });
  });
  it("dates a window without a year the way it reads on the day, across New Year", () => {
    // Read in late December, a window into January is this December to next January (not last year's, expired).
    expect(parseValidity("29.12 - 04.01", "2026-12-30")).toEqual({ validFrom: "2026-12-29", validTo: "2027-01-04" });
    // Read in early January, the same window began last December.
    expect(parseValidity("29.12 - 04.01", "2027-01-02")).toEqual({ validFrom: "2026-12-29", validTo: "2027-01-04" });
    // A December window read on 2 January is last December's (expired), not next December's.
    expect(parseValidity("22.12 - 28.12", "2027-01-02")).toEqual({ validFrom: "2026-12-22", validTo: "2026-12-28" });
    // A start year without an end year carries into January.
    expect(parseValidity("29.12.2026 - 04.01", "2026-12-28")).toEqual({ validFrom: "2026-12-29", validTo: "2027-01-04" });
    const hits = [{ url: "https://www.lidl.bg/c/broshura/s10008123", title: "Брошура 29.12 - 04.01", snippet: "" }];
    expect(pickBrochures(hits, "lidl", "2026-12-30")).toHaveLength(1);
  });

  it("rejects impossible or season-long windows and text without dates", () => {
    expect(parseValidity("31.02 - 05.03.2026", "2026-02-20")).toBeNull();
    expect(parseValidity("01.09 - 31.12.2026", "2026-11-13")).toBeNull();
    expect(parseValidity("Нова брошура всяка седмица", "2026-11-13")).toBeNull();
  });
});

describe("picking brochures", () => {
  it("keeps only current brochure pages on the chain's own site", () => {
    const hits = [
      { url: "https://www.lidl.bg/c/broshura/s10020060", title: "Брошура 13.11 - 19.11.2026", snippet: "" },
      { url: "https://www.lidl.bg/c/broshura/old", title: "Брошура 30.10 - 05.11.2026", snippet: "" },
      { url: "https://www.broshura.bg/lidl", title: "Lidl брошура 13.11 - 19.11.2026", snippet: "" },
      { url: "https://www.lidl.bg/p/kafe", title: "Кафе 13.11 - 19.11.2026", snippet: "" },
    ];
    const picked = pickBrochures(hits, "lidl", "2026-11-13");
    expect(picked.map((b) => b.url)).toEqual(["https://www.lidl.bg/c/broshura/s10020060"]);
    expect(picked[0]!.title).toBe("Брошура Lidl: 13.11 – 19.11");
  });
  it("maps official hosts and refuses lookalikes", () => {
    expect(chainOfUrl("https://www.kaufland.bg/broshuri.html")).toBe("kaufland");
    expect(chainOfUrl("https://kaufland.bg.evil.example/x")).toBeNull();
    expect(chainOfUrl("http://www.lidl.bg/x")).toBeNull();
  });
});

describe("weekly fallback", () => {
  it("lists the chain's evergreen brochure page for Monday to Sunday", async () => {
    const { currentWeek, weeklyBrochurePage } = await import("../src/brochures.js");
    expect(currentWeek("2026-11-13")).toEqual({ validFrom: "2026-11-09", validTo: "2026-11-15" });
    expect(currentWeek("2026-11-16")).toEqual({ validFrom: "2026-11-16", validTo: "2026-11-22" });
    const page = weeklyBrochurePage([{ url: "https://www.kaufland.bg/broshuri.html", title: "Брошури | Каталози", snippet: "" }], "kaufland", "2026-11-13");
    expect(page).toMatchObject({ url: "https://www.kaufland.bg/broshuri.html", validFrom: "2026-11-09", validTo: "2026-11-15" });
    expect(weeklyBrochurePage([{ url: "https://www.kaufland.bg/recepti.html", title: "Рецепти", snippet: "" }], "kaufland", "2026-11-13")).toBeNull();
  });
});

describe("brochure hits found in the field (13 Nov 2026)", () => {
  it("reads BILLA's window from a home-page snippet and treats Fantastico's special-offers page as its brochure page", () => {
    const billa = pickBrochures([{ url: "https://billa.bg", title: "BILLA | ВИНАГИ ДО ВАС",
      snippet: "брошури и оферти Предколедно вдъхновение Валидно от 12.11.2026 г. до 18.11.2026 г." }], "billa", "2026-11-13");
    expect(billa).toEqual([expect.objectContaining({ validFrom: "2026-11-12", validTo: "2026-11-18" })]);
    const fantastico = weeklyBrochurePage([{ url: "https://www.fantastico.bg/special-offers", title: "Специални предложения",
      snippet: "Всеки четвъртък търси новата ни брошура!" }], "fantastico", "2026-11-13");
    expect(fantastico?.url).toBe("https://www.fantastico.bg/special-offers");
  });
});
