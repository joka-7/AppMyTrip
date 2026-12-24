import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { TripMoney } from "../api";
import { useI18n } from "../i18n/useI18n";
import { newActivityId } from "../services/id";
import { isTravelerInUse, ratesFor } from "../services/tripMoney";

type MoneyUpdater = (update: (money: TripMoney) => TripMoney) => void;

/** Keeps what's typed as text, so "0." survives on the way to "0.25"; reports only positive numbers. */
export function PositiveNumberInput({
  value,
  onChange,
  ...inputProps
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  "aria-label"?: string;
  id?: string;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  return (
    <input
      {...inputProps}
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const parsed = Number(e.target.value);
        onChange(parsed > 0 && Number.isFinite(parsed) ? parsed : null);
      }}
    />
  );
}

/** Exchange rates for the currencies the expenses were paid in. */
export function RatesEditor({
  money,
  currency,
  foreignCurrencies,
  onUpdate,
}: {
  money: TripMoney;
  currency: string;
  foreignCurrencies: readonly string[];
  onUpdate: MoneyUpdater;
}) {
  const { t } = useI18n();
  const rates = ratesFor(money, currency);

  const setRate = (foreign: string, rate: number | null) =>
    onUpdate((current) => {
      const next = { ...ratesFor(current, currency) };
      if (rate === null) delete next[foreign];
      else next[foreign] = rate;
      return { ...current, ratesCurrency: currency, rates: next };
    });

  return (
    <section className="bg-white p-4 rounded-xl shadow-card border border-outline/20">
      <h4 className="font-bold text-ink text-sm mb-1">{t("money.rates")}</h4>
      <p className="text-xs text-ink-muted mb-3">{t("money.ratesHint")}</p>
      <div className="flex flex-col gap-2">
        {foreignCurrencies.map((foreign) => (
          // Keyed by both: a new trip currency starts the field empty.
          <div
            key={`${foreign}-${currency}`}
            dir="ltr"
            className="flex items-center gap-2 text-sm text-ink"
          >
            <span>1 {foreign} =</span>
            <PositiveNumberInput
              value={rates[foreign] ?? null}
              onChange={(rate) => setRate(foreign, rate)}
              aria-label={t("money.rateAria", { from: foreign, to: currency })}
              className="w-28 border border-outline/40 rounded-lg p-2 text-sm"
            />
            <span>{currency}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The people sharing the trip's costs. */
export function TravelersEditor({ money, onUpdate }: { money: TripMoney; onUpdate: MoneyUpdater }) {
  const { t } = useI18n();
  const [name, setName] = useState("");

  const addTraveler = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const traveler = { id: newActivityId(), name: trimmed };
    onUpdate((current) => ({ ...current, travelers: [...current.travelers, traveler] }));
    setName("");
  };

  const removeTraveler = (id: string) =>
    onUpdate((current) => ({
      ...current,
      travelers: current.travelers.filter((traveler) => traveler.id !== id),
    }));

  return (
    <section className="bg-white p-4 rounded-xl shadow-card border border-outline/20">
      <h4 className="font-bold text-ink text-sm mb-1">{t("money.travelers")}</h4>
      <p className="text-xs text-ink-muted mb-3">{t("money.travelersHint")}</p>
      {money.travelers.length > 0 && (
        <ul className="flex flex-wrap gap-2 mb-3">
          {money.travelers.map((traveler) => (
            <li
              key={traveler.id}
              className="flex items-center gap-1 rounded-full bg-surface-container ps-3 pe-1 py-0.5 text-sm text-ink"
            >
              {traveler.name}
              {isTravelerInUse(money, traveler.id) ? (
                <span className="w-1.5" />
              ) : (
                <button
                  type="button"
                  onClick={() => removeTraveler(traveler.id)}
                  aria-label={t("money.removeTraveler", { name: traveler.name })}
                  className="p-1.5 text-ink-muted hover:text-ink"
                >
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={addTraveler} className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={t("money.travelerName")}
          placeholder={t("money.travelerName")}
          className="flex-1 min-w-0 border border-outline/40 rounded-lg p-2 text-sm"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="flex items-center gap-1 bg-primary/10 hover:bg-primary/20 disabled:opacity-50 text-primary text-sm font-medium px-3 rounded-lg"
        >
          <Plus size={14} />
          {t("common.add")}
        </button>
      </form>
    </section>
  );
}
