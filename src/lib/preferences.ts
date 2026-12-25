// Optional settings must not prevent navigation when localStorage is full.
export function rememberPreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Keep using the current in-memory setting for this session.
  }
}
