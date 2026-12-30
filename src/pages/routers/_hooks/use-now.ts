import { useEffect, useState } from "react";

/** Current time that refreshes on an interval, so "last seen" status stays accurate. */
export default function useNow(intervalMs = 15000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
