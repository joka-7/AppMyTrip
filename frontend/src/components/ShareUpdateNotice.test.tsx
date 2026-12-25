import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isShareOutdated, SharedTripEditedError, updateShare } from "../services/tripsStore";
import ShareUpdateNotice from "./ShareUpdateNotice";

vi.mock("../services/tripsStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../services/tripsStore")>()),
  isShareOutdated: vi.fn(),
  subscribeToShares: () => () => {},
  updateShare: vi.fn(),
}));

const clickUpdate = () => fireEvent.click(screen.getByRole("button", { name: "עדכון הקישור" }));

describe("ShareUpdateNotice", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(isShareOutdated).mockReturnValue(true);
  });

  it("stays out of the way while the link is up to date", () => {
    vi.mocked(isShareOutdated).mockReturnValue(false);
    const { container } = render(<ShareUpdateNotice tripId="t1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("asks before replacing changes made through the edit link", async () => {
    vi.mocked(updateShare).mockRejectedValueOnce(new SharedTripEditedError("https://x.test/s"));
    render(<ShareUpdateNotice tripId="t1" />);
    clickUpdate();
    fireEvent.click(await screen.findByRole("button", { name: "החלפה בגרסה שלי" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(vi.mocked(updateShare).mock.calls).toEqual([
      ["t1", undefined],
      ["t1", { replaceEdits: true }],
    ]);
  });

  it("says so when the update failed, and can be tried again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(updateShare).mockRejectedValueOnce(new Error("offline"));
    render(<ShareUpdateNotice tripId="t1" />);
    clickUpdate();
    expect(await screen.findByText("הקישור לא עודכן. נסו שוב.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "עדכון הקישור" })).toBeEnabled();
  });
});
