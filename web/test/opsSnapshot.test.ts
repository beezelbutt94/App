import { describe, expect, it } from "vitest";
import { sanitizeTestRecords, sanitizeJournal } from "../../ops/sites/snapshot";

const baseline = [{
  id:"UT-01",name:"Проверено име",profile:"1 човек",expected:"Без алергени",
  actual:"",proof:"",next:"Изпълни теста",result:"not_run" as const,
}];

describe("untrusted shared workspace snapshots", () => {
  it("rejects injected PASS with no evidence and preserves the canonical test identity", () => {
    const result=sanitizeTestRecords(baseline,[{
      id:"UT-01",name:{broken:true},profile:{toString:"bad"},expected:"untrusted",
      result:"pass",actual:"всичко е наред",proof:"",next:"запиши"
    }]);
    expect(result[0].name).toBe("Проверено име");
    expect(result[0].profile).toBe("1 човек");
    expect(result[0].expected).toBe("Без алергени");
    expect(result[0].result).toBe("not_run");
  });

  it("rejects injected FAIL without evidence and validly accepts PASS with actual and proof", () => {
    const rejected=sanitizeTestRecords(baseline,[{id:"UT-01",result:"fail",actual:"Грешка",proof:""}]);
    expect(rejected[0].result).toBe("not_run");
    const accepted=sanitizeTestRecords(baseline,[{id:"UT-01",result:"pass",actual:"Проверено",proof:"https://example.org/evidence",next:"Архив"}]);
    expect(accepted[0].result).toBe("pass");
    expect(accepted[0].proof).toContain("example.org");
  });

  it("rejects object-valued journal fields and removes unsafe links", () => {
    const items=sanitizeJournal([
      {id:"EV-1",date:"2026-11-05T00:00:00Z",kind:"PR",title:{unexpected:true},next:"Тест",link:"https://example.org",sha:"abc"},
      {id:"EV-2",date:"2026-11-05T00:00:00Z",kind:"APK",title:"Build",next:"Проверка",link:"javascript:alert(1)",sha:{bad:true}},
      {id:"EV-3",date:"2026-11-05T00:00:00Z",kind:"Тест",title:"Контрол",next:"Следваща проверка",link:"https://example.org/report",sha:"ab12",status:"confirmed"}
    ]);
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe("Build");
    expect(items[0].link).toBe("");
    expect(items[0].sha).toBe("");
    expect(items[1].status).toBe("tentative");
  });
});
