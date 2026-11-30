"use client";

/**
 * Half-star input, 1–5 (1, 1.5, 2 … 5).
 *
 * Built on real radio inputs rather than clickable SVGs: that gives keyboard
 * arrow-key navigation, screen-reader announcement and focus handling from the
 * platform instead of reimplementing them badly.
 *
 * Each star from the second on is two tap targets: its left half picks the
 * half step (e.g. 3.5), its right half the whole star (4). The first star is
 * one target, because the scale starts at 1.
 */

import { RATING_MAX, RATING_MIN } from "@/lib/ratingsTypes";

const STARS = [1, 2, 3, 4, 5] as const;

interface Props {
  name: string;
  /** Visible label, e.g. "Overall". */
  label: string;
  value: number | null;
  onChange: (value: number) => void;
  /** Optional dimensions say so, so nobody invents an opinion to proceed. */
  optional?: boolean;
}

/** How much of `star` is filled for a rating of `value`: 0, 0.5 or 1. */
export function starFill(star: number, value: number | null): 0 | 0.5 | 1 {
  if (value === null) return 0;
  if (value >= star) return 1;
  if (value >= star - 0.5) return 0.5;
  return 0;
}

/** The selectable values a star offers, lowest first. */
export function starSteps(star: number): number[] {
  return star === RATING_MIN ? [star] : [star - 0.5, star];
}

/** "4.5/5", "4/5". */
export function formatStars(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}/${RATING_MAX}`;
}

function StarArt({ fill }: { fill: 0 | 0.5 | 1 }) {
  const path = "M10 1.6l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.2l-4.94 2.6.94-5.5-4-3.9 5.53-.8L10 1.6z";
  return (
    <span className="relative block h-8 w-8" aria-hidden="true">
      <svg viewBox="0 0 20 20" className="absolute inset-0 h-8 w-8 text-ink-200" fill="currentColor">
        <path d={path} />
      </svg>
      {fill > 0 && (
        <span
          className="absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: fill === 1 ? "100%" : "50%" }}
        >
          <svg viewBox="0 0 20 20" className="h-8 w-8 text-amber-500 transition" fill="currentColor">
            <path d={path} />
          </svg>
        </span>
      )}
    </span>
  );
}

export function StarRatingInput({ name, label, value, onChange, optional }: Props) {
  return (
    <fieldset className="border-0 p-0">
      <legend className="flex items-baseline gap-2 text-sm font-medium text-ink-900">
        {label}
        {optional && <span className="text-xs font-normal text-ink-500">Optional</span>}
      </legend>

      <div className="mt-1.5 flex items-center gap-1">
        {STARS.map((star) => (
          // 44px tap target on phones even though the star art is 32px.
          <span key={star} className="relative flex h-11 w-11 items-center justify-center">
            <StarArt fill={starFill(star, value)} />
            <span className="absolute inset-0 flex">
              {starSteps(star).map((step) => {
                const id = `${name}-${String(step).replace(".", "-")}`;
                return (
                  <span key={step} className="relative h-full flex-1">
                    {/* Visually hidden but focusable and announced. */}
                    <input
                      type="radio"
                      id={id}
                      name={name}
                      value={step}
                      checked={value === step}
                      onChange={() => onChange(step)}
                      className="peer absolute h-px w-px overflow-hidden opacity-0"
                    />
                    <label
                      htmlFor={id}
                      className="block h-full w-full cursor-pointer rounded-full peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-600"
                    >
                      <span className="sr-only">{`${label} rating: ${step} out of 5`}</span>
                    </label>
                  </span>
                );
              })}
            </span>
          </span>
        ))}

        {/* Text, not colour alone, communicates the current selection. */}
        <span className="ml-2 text-sm text-ink-600" aria-hidden="true">
          {value === null ? "Not rated" : formatStars(value)}
        </span>
      </div>
    </fieldset>
  );
}
