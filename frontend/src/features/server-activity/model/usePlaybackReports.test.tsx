import { act } from "react";
import { createRoot } from "react-dom/client";
import { useReportRange } from "./usePlaybackReports";

it("advances calendar reports at UTC midnight and releases its timer on unmount", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T23:59:59.500Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div"),
    root = createRoot(host);
  document.body.append(host);
  function Clock() {
    const range = useReportRange("year");
    return <output>{JSON.stringify(range)}</output>;
  }
  try {
    await act(async () => root.render(<Clock />));
    expect(JSON.parse(host.textContent!).from).toBe(
      Date.UTC(2026, 0, 1) / 1000,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(501);
    });
    expect(JSON.parse(host.textContent!)).toEqual({
      from: Date.UTC(2027, 0, 1) / 1000,
      until: Date.UTC(2027, 0, 2) / 1000,
      timespan: 1,
    });
  } finally {
    await act(async () => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
