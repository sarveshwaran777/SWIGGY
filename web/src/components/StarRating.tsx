"use client";
import { Star } from "lucide-react";

export function StarRating({
  value,
  onChange,
  size = 18,
  readonly = false,
  label,
}: {
  value: number;
  onChange?: (val: number) => void;
  size?: number;
  readonly?: boolean;
  label?: string;
}) {
  return (
    <div className="inline-flex items-center gap-1" aria-label={label || `Rating ${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= value;
        if (readonly) {
          return (
            <Star
              key={n}
              size={size}
              className={filled ? "fill-amber-400 text-amber-400" : "text-gray-200"}
            />
          );
        }
        return (
          <button
            key={n}
            type="button"
            onClick={() => onChange?.(n)}
            className="rounded p-0.5 transition-transform hover:scale-110 focus:outline-none"
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
          >
            <Star
              size={size}
              className={filled ? "fill-amber-400 text-amber-400" : "text-gray-300 hover:text-amber-300"}
            />
          </button>
        );
      })}
    </div>
  );
}
