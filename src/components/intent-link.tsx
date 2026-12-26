"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

// Long lists can put dozens of destinations in the viewport at once. Keep
// Next's normal navigation, but only warm the destination the user targets.
export default function IntentLink({
  onPointerEnter, onFocus, prefetch, ...props
}: ComponentProps<typeof Link>) {
  const [targeted, setTargeted] = useState(false);
  return (
    <Link
      {...props}
      prefetch={prefetch ?? (targeted ? null : false)}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (!event.defaultPrevented && event.pointerType !== "touch") setTargeted(true);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        if (!event.defaultPrevented) setTargeted(true);
      }}
    />
  );
}
