import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Activity } from "../api";
import NavigationLinks from "./NavigationLinks";

const hotel: Activity = {
  id: "h",
  time: "",
  title: "Hotel",
  desc: "",
  type: "lodging",
  place_name: "Hotel Roma, Rome, Italy",
};
const museum: Activity = { ...hotel, id: "m", title: "Museum", place_name: "Museum, Rome, Italy" };
const param = (name: RegExp, key: string) =>
  new URL(screen.getByRole("link", { name }).getAttribute("href")!).searchParams.get(key);

describe("NavigationLinks", () => {
  it("navigates by name from where you are, and from the previous stop", () => {
    render(<NavigationLinks act={museum} prevAct={hotel} />);
    expect(param(/ניווט ל-Museum ב-Google Maps/, "destination")).toBe("Museum, Rome, Italy");
    expect(param(/ניווט ל-Museum ב-Google Maps/, "origin")).toBeNull();
    expect(param(/מהעצירה הקודמת/, "origin")).toBe("Hotel Roma, Rome, Italy");
  });

  it("offers a day's first stop navigation, but no leg from a previous one", () => {
    render(<NavigationLinks act={hotel} />);
    expect(screen.getByRole("link", { name: /ניווט ל-Hotel ב-Google Maps/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /מהעצירה הקודמת/ })).not.toBeInTheDocument();
  });

  it("shows nothing for a stop with no location", () => {
    const { container } = render(<NavigationLinks act={{ ...hotel, place_name: null }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
