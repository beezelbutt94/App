import {afterEach, beforeEach, expect, it, vi} from "vitest";
import type {ReactElement, ReactNode} from "react";

const m = vi.hoisted(()=>({
  signUp:vi.fn(), replace:vi.fn(), assign:vi.fn(), fields:[] as string[], set:vi.fn(),
}));
vi.mock("next/navigation",()=>({
  useRouter:()=>({replace:m.replace}), useSearchParams:()=>new URLSearchParams("mode=register"),
}));
vi.mock("@supabase/ssr",()=>({createBrowserClient:()=>({auth:{signUp:m.signUp}})}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(), useEffect:()=>undefined, useRef:()=>({current:null}),
  useState:(initial:unknown)=>[initial===""?m.fields.shift():initial,m.set],
}));
import UserLoginForm from "../components/UserLoginForm";

function tags(node:ReactNode):ReactElement<Record<string,unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(tags);
  if (!node || typeof node!=="object" || !("props" in node)) return [];
  const element=node as ReactElement<Record<string,unknown>>;
  return [element,...tags(element.props.children as ReactNode)];
}
beforeEach(()=>{
  vi.clearAllMocks();
  m.fields=["Test User","TestUser","test@example.invalid","TestOnly9!"];
  vi.stubGlobal("window",{location:{assign:m.assign,origin:"https://example.invalid"}});
});
afterEach(()=>vi.unstubAllGlobals());

async function submit(lang:"bg"|"en"){
  const child=UserLoginForm({lang}).props.children;
  const children=tags(child.type(child.props));
  const form=children.find(e=>e.type==="form")!;
  expect(children.find(e=>e.type==="dialog")?.props["aria-labelledby"]).toBe("registration-confirmation-title");
  await (form.props.onSubmit as (event:unknown)=>Promise<void>)({preventDefault(){}});
  expect(m.signUp).toHaveBeenCalledOnce();
}
it.each(["bg","en"] as const)("redirects sessionless %s signup to confirmation instructions without leaking form details",async lang=>{
  m.signUp.mockResolvedValue({data:{session:null},error:null});
  await submit(lang);
  expect(m.set).toHaveBeenCalledWith("");
  expect(m.replace).toHaveBeenCalledWith((lang==="en"?"/en":"")+"/app/login?registration=accepted");
  expect(m.assign).not.toHaveBeenCalled();
});
it("keeps the confirmation response neutral for duplicate registrations",async ()=>{
  m.signUp.mockResolvedValue({data:{session:null},error:{code:"email_exists",message:"Duplicate"}});
  await submit("bg");
  expect(m.replace).toHaveBeenCalledWith("/app/login?registration=accepted");
});
it("does not show confirmation instructions on provider failure",async ()=>{
  m.signUp.mockResolvedValue({data:{session:null},error:{message:"Failed"}});
  await submit("bg");
  expect(m.replace).not.toHaveBeenCalled();
  expect(m.assign).not.toHaveBeenCalled();
});
it("opens the dashboard only with a session",async ()=>{
  m.signUp.mockResolvedValue({data:{session:{}},error:null});
  await submit("bg");
  expect(m.assign).toHaveBeenCalledWith("/app");
  expect(m.replace).not.toHaveBeenCalled();
});
