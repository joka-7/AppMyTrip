import { useState } from "react";
import { PencilLine } from "lucide-react";
import type { TripData } from "../api";
import { useI18n } from "../i18n/useI18n";
import { buildManualTrip, MAX_MANUAL_TRIP_DAYS } from "../services/manualTrip";

const FIELD_CLASS =
  "w-full min-w-0 p-3 border border-outline/40 rounded-xl focus:ring-2 focus:ring-primary/50 outline-none shadow-sm text-ink";

/** Step 1's way in without AI: a name, a start date and a number of days. */
export default function ManualTripForm({
  hasExistingTrip,
  onCreate,
}: {
  hasExistingTrip: boolean;
  onCreate: (trip: TripData) => void;
}) {
  const { t, lang } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dayCount, setDayCount] = useState("3");

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-medium text-primary border border-primary/40 hover:bg-primary/5 transition-colors"
      >
        <PencilLine size={18} />
        {t("manualTrip.open")}
      </button>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreate(buildManualTrip({ title, startDate, dayCount: Number(dayCount), language: lang }));
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-4 border border-outline/30 rounded-xl space-y-4 animate-fade-in"
    >
      <h3 className="font-semibold text-ink">{t("manualTrip.heading")}</h3>
      <label className="block space-y-1 text-sm font-medium text-ink-muted">
        <span>{t("manualTrip.title")}</span>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("manualTrip.titlePlaceholder")}
          className={FIELD_CLASS}
        />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1 text-sm font-medium text-ink-muted">
          <span>{t("manualTrip.startDate")}</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={FIELD_CLASS}
          />
        </label>
        <label className="block space-y-1 text-sm font-medium text-ink-muted">
          <span>{t("manualTrip.dayCount")}</span>
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={MAX_MANUAL_TRIP_DAYS}
            value={dayCount}
            onChange={(e) => setDayCount(e.target.value)}
            className={FIELD_CLASS}
          />
        </label>
      </div>
      <div className="flex gap-3">
        <button
          type="submit"
          className="flex-1 bg-primary hover:bg-primary-dark text-white px-6 py-3 rounded-xl font-medium transition-colors"
        >
          {t(hasExistingTrip ? "manualTrip.createReplacing" : "manualTrip.create")}
        </button>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className="bg-surface-container hover:bg-surface-container-high text-ink-muted px-6 py-3 rounded-xl font-medium"
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
