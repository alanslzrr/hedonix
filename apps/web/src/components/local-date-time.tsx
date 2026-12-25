"use client";

import { useEffect, useState } from "react";

import { formatDateTime } from "@/lib/format";

/** Show a stored date in the time zone of the browser. The server renders it in UTC. */
export function LocalDateTime({ value }: { value: string }) {
  const [text, setText] = useState(() => formatDateTime(value, "UTC"));

  useEffect(() => setText(formatDateTime(value)), [value]);

  return <time dateTime={value}>{text}</time>;
}
