"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

interface HisaabLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function HisaabLogo({
  size = 32,
  showWordmark = true,
  className,
}: HisaabLogoProps) {
  const gradientId = useId();

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="64"
            y1="32"
            x2="448"
            y2="480"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#0B6B62" />
            <stop offset="100%" stopColor="#074540" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="112" fill={`url(#${gradientId})`} />
        <rect
          x="12"
          y="12"
          width="488"
          height="488"
          rx="100"
          stroke="#FFFFFF"
          strokeOpacity="0.1"
          strokeWidth="2"
        />
        <rect x="148" y="150" width="44" height="212" rx="22" fill="#F8F7F4" />
        <rect x="320" y="150" width="44" height="212" rx="22" fill="#F8F7F4" />
        <path
          d="M 226 300 L 286 212"
          stroke="#E6C46C"
          strokeWidth="22"
          strokeLinecap="round"
        />
        <circle cx="228" cy="218" r="17" fill="#E6C46C" />
        <circle cx="284" cy="294" r="17" fill="#E6C46C" />
      </svg>
      {showWordmark && (
        <span className="font-display text-xl font-bold tracking-tight text-ink">
          Hisaab
        </span>
      )}
    </span>
  );
}