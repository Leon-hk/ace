import { useEffect, useState } from 'react';

const clockKey = 'ace.sandbox.clock';
const clockEvent = 'ace-sandbox-clock-change';
let clockOffset = 0;

export function isDevSandbox() {
  return import.meta.env.DEV && typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('dev') === '1';
}

if (isDevSandbox()) {
  try {
    clockOffset = Number(sessionStorage.getItem(clockKey) ?? 0) || 0;
  } catch {
    // The clock remains usable for the current session.
  }
}

export function studyNow() {
  return Date.now() + (isDevSandbox() ? clockOffset : 0);
}

export function setSandboxTime(timestamp: number | null) {
  if (!isDevSandbox()) return;
  clockOffset = timestamp === null ? 0 : timestamp - Date.now();
  try {
    sessionStorage.setItem(clockKey, String(clockOffset));
  } catch {
    // The clock remains usable for the current session.
  }
  window.dispatchEvent(new Event(clockEvent));
}

export function useStudyClock(interval: number) {
  const [now, setNow] = useState(studyNow);

  useEffect(() => {
    const update = () => setNow(studyNow());
    const timer = window.setInterval(update, interval);
    if (isDevSandbox()) window.addEventListener(clockEvent, update);
    return () => {
      window.clearInterval(timer);
      if (isDevSandbox()) window.removeEventListener(clockEvent, update);
    };
  }, [interval]);

  return [now, setNow] as const;
}
