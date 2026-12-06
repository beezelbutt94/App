import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ effects: [] as Array<() => void | (() => void)>, setters: [] as Array<ReturnType<typeof vi.fn>>, fetch: vi.fn(), refresh: vi.fn() }));
vi.mock("react", async original => ({ ...await original<typeof import("react")>(),
  useState: (value: unknown) => { const setter = vi.fn(); m.setters.push(setter); return [value, setter]; },
  useEffect: (effect: () => void | (() => void)) => { m.effects.push(effect); },
  useRef: (value: unknown) => ({ current: value }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
import GenerateMenu from "../components/GenerateMenu";
beforeEach(() => {
  vi.useFakeTimers(); m.effects.length = 0; m.setters.length = 0; m.fetch.mockReset(); m.refresh.mockReset();
  vi.stubGlobal("fetch", m.fetch);
  vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
    const controller = new AbortController(); setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms); return controller.signal;
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });
function mount() { GenerateMenu({ userId: "own", pendingId: "pending-menu" }); return m.effects[1]!() as () => void; }
const stalled = (_url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
  options.signal!.addEventListener("abort", () => reject(options.signal!.reason), { once: true });
});
describe("bounded menu polling", () => {
  it("retries a stalled status request instead of holding the in-flight flag forever", async () => {
    m.fetch.mockImplementationOnce(stalled).mockResolvedValue(Response.json({ status: "generating" }));
    const unmount = mount(); await vi.advanceTimersByTimeAsync(21000);
    expect(m.fetch.mock.calls.length).toBeGreaterThan(1);
    unmount();
  });
  it("ends waiting at a fixed wall-clock deadline even if transport ignores cancellation", async () => {
    m.fetch.mockImplementation(() => new Promise(() => undefined));
    const unmount = mount(); await vi.advanceTimersByTimeAsync(300001);
    expect(m.setters[2]).toHaveBeenCalledWith(expect.stringContaining("историята"));
    const signal = m.fetch.mock.calls[0]![1].signal as AbortSignal;
    expect(signal.aborted).toBe(true);
    const calls = m.fetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60000); expect(m.fetch).toHaveBeenCalledTimes(calls);
    unmount();
  });
  it("cancels outstanding work on navigation and does not refresh after leaving", async () => {
    m.fetch.mockImplementation(stalled);
    const unmount = mount(); await vi.advanceTimersByTimeAsync(3000); unmount();
    await vi.advanceTimersByTimeAsync(300001);
    expect(m.fetch.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(m.refresh).not.toHaveBeenCalled();
  });
});
