"use client";
import { useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import { assetUrl } from "@/lib/api";

type Props = {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
};

export function FoodImage({ src, alt, className = "h-full w-full object-cover", fallbackText }: Props) {
  const [failed, setFailed] = useState(false);
  const resolved = assetUrl(src);

  if (!resolved || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-brand-50 text-brand">
        {fallbackText ? (
          <span className="text-lg font-bold">{fallbackText.slice(0, 1).toUpperCase()}</span>
        ) : (
          <UtensilsCrossed size={18} className="opacity-70" />
        )}
      </div>
    );
  }

  return <img src={resolved} alt={alt} className={className} onError={() => setFailed(true)} />;
}
