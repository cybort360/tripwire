"use client";
import { useEffect, useState } from "react";
export function useMarketClock() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const first = setTimeout(update, 0);
    const timer = setInterval(update, 1000);
    window.addEventListener("focus", update);
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  return now;
}
