import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PlaceSearch from "./PlaceSearch";
import * as placeSearch from "../services/placeSearch";

const colosseum = {
  name: "קולוסיאום",
  address: "קולוסיאום, רומא",
  mapName: "קולוסיאום, רומא, איטליה",
  coords: { lat: 41.89, lng: 12.49 },
};

describe("PlaceSearch", () => {
  afterEach(() => vi.restoreAllMocks());

  const search = () => fireEvent.click(screen.getByRole("button", { name: "חיפוש" }));

  it("searches the activity's name by default and hands over the picked place", async () => {
    const searchPlaces = vi.spyOn(placeSearch, "searchPlaces").mockResolvedValue([colosseum]);
    const onPick = vi.fn();
    render(<PlaceSearch defaultQuery="קולוסיאום" onPick={onPick} />);

    search();
    fireEvent.click(await screen.findByRole("button", { name: /קולוסיאום, רומא/ }));

    expect(searchPlaces).toHaveBeenCalledWith("קולוסיאום", "he");
    expect(onPick).toHaveBeenCalledWith(colosseum);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("never searches while the user is typing", () => {
    const searchPlaces = vi.spyOn(placeSearch, "searchPlaces");
    render(<PlaceSearch defaultQuery="" onPick={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "רומא" } });
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it.each([
    ["nothing is found", () => Promise.resolve([]), /לא נמצא מקום/],
    ["the search fails", () => Promise.reject(new Error("down")), /החיפוש לא זמין/],
  ])("says so when %s", async (_name, answer, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(placeSearch, "searchPlaces").mockImplementation(answer);
    render(<PlaceSearch defaultQuery="xyz" onPick={vi.fn()} />);
    search();
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
