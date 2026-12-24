import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { translate } from "../i18n/store";
import SaveStatusBadge from "./SaveStatusBadge";

describe("SaveStatusBadge", () => {
  it.each(["local", "pending", "saving", "saved", "signedOut"] as const)(
    "announces '%s' with nothing to press",
    (status) => {
      render(<SaveStatusBadge status={status} onRetry={vi.fn()} onResolveConflict={vi.fn()} />);
      expect(screen.getByRole("status")).toHaveTextContent(translate(`saving.${status}`));
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    },
  );

  it.each([
    ["failed", "retry"],
    ["conflict", "resolve"],
  ] as const)("offers a way out of '%s'", (status, expected) => {
    const calls: string[] = [];
    render(
      <SaveStatusBadge
        status={status}
        onRetry={() => calls.push("retry")}
        onResolveConflict={() => calls.push("resolve")}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(calls).toEqual([expected]);
  });

  it("shows nothing when there is no trip", () => {
    const { container } = render(
      <SaveStatusBadge status={null} onRetry={vi.fn()} onResolveConflict={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
