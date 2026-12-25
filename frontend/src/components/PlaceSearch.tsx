import { useState } from "react";
import { Search } from "lucide-react";
import { useI18n } from "../i18n/useI18n";
import { type Place, searchPlaces } from "../services/placeSearch";

type SearchState =
  { status: "idle" | "searching" | "failed" } | { status: "done"; places: Place[] };

/** Search box that turns a place's name into a location. */
export default function PlaceSearch({
  defaultQuery,
  onPick,
}: {
  /** Searched until the user types something else, e.g. the activity's name. */
  defaultQuery: string;
  onPick: (place: Place) => void;
}) {
  const { t, lang } = useI18n();
  const [typedQuery, setTypedQuery] = useState<string | null>(null);
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const query = typedQuery ?? defaultQuery;
  const canSearch = query.trim() !== "" && state.status !== "searching";

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSearch) return;
    setState({ status: "searching" });
    try {
      setState({ status: "done", places: await searchPlaces(query, lang) });
    } catch (err) {
      console.error(err);
      setState({ status: "failed" });
    }
  };

  const handlePick = (place: Place) => {
    setState({ status: "idle" });
    onPick(place);
  };

  return (
    <div className="flex flex-col gap-1">
      <form role="search" onSubmit={handleSearch} className="flex gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setTypedQuery(e.target.value)}
          aria-label={t("placeSearch.label")}
          placeholder={t("placeSearch.label")}
          className="flex-1 min-w-0 border border-outline/40 rounded-lg p-2 text-sm"
        />
        <button
          type="submit"
          disabled={!canSearch}
          className="shrink-0 flex items-center gap-1.5 bg-primary/10 hover:bg-primary/20 disabled:opacity-50 text-primary text-sm font-medium px-3 rounded-lg"
        >
          <Search size={14} />
          {t("placeSearch.search")}
        </button>
      </form>
      <div role="status" className="text-xs text-ink-muted">
        {state.status === "searching" && t("placeSearch.searching")}
        {state.status === "failed" && t("placeSearch.failed")}
        {state.status === "done" && state.places.length === 0 && t("placeSearch.empty")}
      </div>
      {state.status === "done" && state.places.length > 0 && (
        <ul className="border border-outline/40 rounded-lg divide-y divide-outline/20 overflow-hidden">
          {state.places.map((place) => (
            <li key={`${place.coords.lat},${place.coords.lng},${place.address}`}>
              <button
                type="button"
                onClick={() => handlePick(place)}
                className="w-full text-start px-3 py-2 hover:bg-surface-container"
              >
                <span className="block text-sm font-medium text-ink">{place.name}</span>
                <span className="block text-xs text-ink-muted truncate">{place.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
