import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTripLink } from "./useTripLink";

afterEach(() => window.history.replaceState(null, "", "/"));

describe("useTripLink", () => {
  it("reports the message once and clears it from the address", () => {
    window.history.replaceState({ appStep: 1 }, "", "/#trip=1&text=London");
    const onText = vi.fn();
    const { rerender } = renderHook(() => useTripLink(onText));
    rerender();
    expect(onText).toHaveBeenCalledExactlyOnceWith("London");
    expect(window.location.hash).toBe("");
    expect(window.history.state).toEqual({ appStep: 1 });
  });

  it("hears a link opened while the app is running", () => {
    const onText = vi.fn();
    renderHook(() => useTripLink(onText));
    act(() => {
      window.history.replaceState(null, "", "/#trip=1&text=Rome");
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(onText).toHaveBeenCalledExactlyOnceWith("Rome");
  });
});
