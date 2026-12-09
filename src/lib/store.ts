// Small values kept in this browser (menu state, drafts). Private browsing or a full disk can refuse:
// then HQ simply doesn't remember, which is fine for these.
export function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage refused: nothing remembered
  }
}
export function store(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage refused: the value just isn't remembered
  }
}
export function readJson<T>(key: string, fallback: T): T {
  const v = read(key);
  if (v == null) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback; // an old or broken value: start fresh
  }
}
