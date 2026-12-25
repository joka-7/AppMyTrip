import { afterEach, describe, it, expect, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { createRef, useState } from "react";
import AppFrame from "./AppFrame";
import type { TripData } from "../api";
import { useTripEditing } from "../hooks/useTripEditing";
import { DEFAULT_APP_DESIGN } from "../services/appDesign";
import { setLang } from "../i18n/store";

vi.mock("./MapTab", () => ({
  default: () => <div data-testid="map-view">Map</div>,
}));

const trip: TripData = {
  title: "Frame Trip",
  dates: "Mon - Tue",
  days: [
    {
      dayNum: 1,
      activities: [
        {
          id: "a1",
          time: "10:00",
          title: "Museum",
          desc: "A stop",
          type: "attraction",
          price: 12,
        },
      ],
    },
  ],
};

describe("AppFrame", () => {
  it("renders the trip header and switches between itinerary and price tabs", () => {
    render(
      <AppFrame
        tripData={trip}
        appDesign={DEFAULT_APP_DESIGN}
        agentMessages={[]}
        chatInput=""
        onChangeChatInput={vi.fn()}
        onSendMessage={vi.fn()}
        chatEndRef={createRef()}
        onUpdateActivity={vi.fn()}
        onUpdateTrip={vi.fn()}
      />,
    );

    expect(screen.getByText("Frame Trip")).toBeInTheDocument();
    expect(screen.getByText("Museum")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "כסף" }));
    expect(screen.getByText(/סה"כ לטיול|Total/i)).toBeInTheDocument();
  });

  it("links back to the AppMyTrip homepage when the trip has days", () => {
    render(
      <AppFrame
        tripData={trip}
        appDesign={DEFAULT_APP_DESIGN}
        agentMessages={[]}
        chatInput=""
        onChangeChatInput={vi.fn()}
        onSendMessage={vi.fn()}
        chatEndRef={createRef()}
        onUpdateActivity={vi.fn()}
        onUpdateTrip={vi.fn()}
      />,
    );

    const madeWithLink = screen.getByRole("link", { name: /AppMyTrip/ });
    expect(madeWithLink).toHaveAttribute("href", window.location.origin);
    expect(madeWithLink).toHaveAttribute("target", "_blank");
  });

  it("lets the user add, reorder, and delete days from the manage-days panel", () => {
    const twoDayTrip: TripData = {
      title: "Frame Trip",
      dates: "Mon - Wed",
      days: [
        { dayNum: 1, activities: [] },
        { dayNum: 2, activities: [] },
      ],
    };
    const onAddDay = vi.fn();
    const onDeleteDay = vi.fn();
    const onMoveDay = vi.fn();

    render(
      <AppFrame
        tripData={twoDayTrip}
        appDesign={DEFAULT_APP_DESIGN}
        agentMessages={[]}
        chatInput=""
        onChangeChatInput={vi.fn()}
        onSendMessage={vi.fn()}
        chatEndRef={createRef()}
        onUpdateActivity={vi.fn()}
        onUpdateTrip={vi.fn()}
        onAddDay={onAddDay}
        onDeleteDay={onDeleteDay}
        onMoveDay={onMoveDay}
      />,
    );

    // Panel starts collapsed.
    expect(screen.queryByText("הוספת יום")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ניהול ימים" }));
    expect(screen.getByText("הוספת יום")).toBeInTheDocument();

    fireEvent.click(screen.getByText("הוספת יום"));
    expect(onAddDay).toHaveBeenCalledTimes(1);

    const moveLaterButtons = screen.getAllByRole("button", { name: "העברה מאוחר יותר" });
    fireEvent.click(moveLaterButtons[0]);
    expect(onMoveDay).toHaveBeenCalledWith(0, 1);

    const deleteButtons = screen.getAllByRole("button", { name: "מחיקת יום" });
    fireEvent.click(deleteButtons[1]);
    expect(onDeleteDay).toHaveBeenCalledWith(1);
  });

  it("shows the empty-state copy when the trip has no days", () => {
    render(
      <AppFrame
        tripData={{ title: "", dates: "", days: [] }}
        appDesign={DEFAULT_APP_DESIGN}
        agentMessages={[]}
        chatInput=""
        onChangeChatInput={vi.fn()}
        onSendMessage={vi.fn()}
        chatEndRef={createRef()}
        onUpdateActivity={vi.fn()}
        onUpdateTrip={vi.fn()}
      />,
    );
    expect(screen.getByText(/הזינו את תיאור הטיול/)).toBeInTheDocument();
  });

  it.each([
    ["a trip without dates", [{ dayNum: 1, activities: [] }], false],
    ["no trip yet", [], true],
  ])("shows the 'preview will update' line only when it applies: %s", (_name, days, isShown) => {
    render(
      <AppFrame
        tripData={{ title: "", dates: "", days }}
        appDesign={DEFAULT_APP_DESIGN}
        agentMessages={[]}
        chatInput=""
        onChangeChatInput={vi.fn()}
        onSendMessage={vi.fn()}
        chatEndRef={createRef()}
        onUpdateActivity={vi.fn()}
        onUpdateTrip={vi.fn()}
      />,
    );
    expect(screen.queryAllByText("התצוגה המקדימה תתעדכן לפי הטקסט")).toHaveLength(isShown ? 1 : 0);
  });

  it("offers to undo the last delete", () => {
    const onUndo = vi.fn();
    render(
      <AppFrame
        tripData={{ title: "T", dates: "", days: [{ dayNum: 1, activities: [] }] }}
        appDesign={DEFAULT_APP_DESIGN}
        agentMessages={[]}
        chatInput=""
        onChangeChatInput={vi.fn()}
        onSendMessage={vi.fn()}
        chatEndRef={createRef()}
        onUpdateActivity={vi.fn()}
        onUpdateTrip={vi.fn()}
        undo={{ kind: "activityDeleted", name: "Museum", restore: (trip) => trip }}
        onUndo={onUndo}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("נמחק: Museum");
    fireEvent.click(screen.getByRole("button", { name: "ביטול הפעולה" }));
    expect(onUndo).toHaveBeenCalledOnce();
  });

  describe("day tabs", () => {
    function EditableTrip() {
      const [tripData, setTripData] = useState<TripData>({
        ...trip,
        days: [1, 2, 3].map((dayNum) => ({ dayNum, activities: [] })),
      });
      const editing = useTripEditing(tripData, setTripData, {});
      return (
        <AppFrame
          tripData={tripData}
          appDesign={DEFAULT_APP_DESIGN}
          agentMessages={[]}
          chatInput=""
          onChangeChatInput={vi.fn()}
          onSendMessage={vi.fn()}
          chatEndRef={createRef()}
          onUpdateActivity={vi.fn()}
          onUpdateTrip={vi.fn()}
          onAddDay={editing.handleAddDay}
          onDeleteDay={editing.handleDeleteDay}
          undo={editing.undo}
          onUndo={editing.handleUndo}
        />
      );
    }

    it("stays where the traveller is working when days are added, deleted and restored", () => {
      render(<EditableTrip />);
      const activeDay = () => screen.getByRole("tab", { selected: true }).textContent;
      const deleteDay = (index: number) =>
        fireEvent.click(screen.getAllByRole("button", { name: "מחיקת יום" })[index]);
      fireEvent.click(screen.getByRole("button", { name: "ניהול ימים" }));
      fireEvent.click(screen.getByRole("tab", { name: "יום 3" }));

      deleteDay(0);
      expect(activeDay()).toContain("יום 2");
      fireEvent.click(screen.getByRole("button", { name: "ביטול הפעולה" }));
      expect(activeDay()).toContain("יום 1");
      fireEvent.click(screen.getByRole("button", { name: "הוספת יום" }));
      expect(activeDay()).toContain("יום 4");
    });

    const longTrip: TripData = {
      title: "Long Trip",
      dates: "20/12/2026 - 25/12/2026",
      days: [1, 2, 3, 4, 5, 6].map((dayNum) => ({ dayNum, activities: [] })),
    };
    const renderLongTrip = () =>
      render(
        <AppFrame
          tripData={longTrip}
          appDesign={DEFAULT_APP_DESIGN}
          agentMessages={[]}
          chatInput=""
          onChangeChatInput={vi.fn()}
          onSendMessage={vi.fn()}
          chatEndRef={createRef()}
          onUpdateActivity={vi.fn()}
          onUpdateTrip={vi.fn()}
        />,
      );

    afterEach(() => {
      vi.useRealTimers();
      act(() => setLang("he"));
    });

    it.each([
      ["during the trip", new Date(2026, 11, 24, 8), "יום 5"],
      ["before the trip", new Date(2026, 11, 1, 8), "יום 1"],
      ["after the trip", new Date(2027, 0, 5, 8), "יום 1"],
    ])("opens on the right day %s", (_when, now, expectedDay) => {
      vi.useFakeTimers({ now });
      renderLongTrip();
      expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName(expectedDay);
    });

    it("brings the open day's tab into view", () => {
      vi.useFakeTimers({ now: new Date(2026, 11, 24, 8) });
      const rects = vi
        .spyOn(Element.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: Element) {
          return this.getAttribute("role") === "tab"
            ? new DOMRect(500, 0, 80, 30)
            : new DOMRect(0, 0, 300, 30);
        });

      renderLongTrip();
      rects.mockRestore();

      expect(screen.getByRole("tablist").scrollLeft).toBe(390);
    });

    it.each([
      ["he", "גלילה לימים קודמים", 140],
      ["en", "Scroll to earlier days", -140],
    ] as const)("scrolls towards earlier days in %s", (lang, label, left) => {
      act(() => setLang(lang));
      renderLongTrip();
      const scrollBy = vi.fn();
      screen.getByRole("tablist").scrollBy = scrollBy;

      fireEvent.click(screen.getByRole("button", { name: label }));

      expect(scrollBy).toHaveBeenCalledWith({ left, behavior: "smooth" });
    });
  });

  describe("personal view", () => {
    afterEach(() => localStorage.clear());

    const renderFrame = (isPersonal: boolean) =>
      render(
        <AppFrame
          isPersonal={isPersonal}
          tripData={trip}
          appDesign={DEFAULT_APP_DESIGN}
          agentMessages={[]}
          chatInput=""
          onChangeChatInput={vi.fn()}
          onSendMessage={vi.fn()}
          chatEndRef={createRef()}
          onUpdateActivity={vi.fn()}
          onUpdateTrip={vi.fn()}
        />,
      );

    it("hides a tab without leaving the open one, remembers it, and can be reset", () => {
      const { unmount } = renderFrame(true);
      fireEvent.click(screen.getByRole("button", { name: "מפה" }));
      fireEvent.click(screen.getByRole("button", { name: "התאמת התצוגה שלי" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "כסף" }));
      expect(screen.queryByRole("button", { name: "כסף" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "מפה" })).toHaveAttribute("aria-current", "page");

      unmount();
      renderFrame(true);
      expect(screen.queryByRole("button", { name: "כסף" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "התאמת התצוגה שלי" }));
      fireEvent.click(screen.getByRole("button", { name: "חזרה לתצוגה הרגילה" }));
      expect(screen.getByRole("button", { name: "כסף" })).toBeInTheDocument();
    });

    it("shows the trip's own design where it is being designed", () => {
      localStorage.setItem("appmytrip.viewPreferences", '{"hiddenTabs":["price"]}');
      renderFrame(false);
      expect(screen.getByRole("button", { name: "כסף" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "התאמת התצוגה שלי" })).not.toBeInTheDocument();
    });
  });
});
