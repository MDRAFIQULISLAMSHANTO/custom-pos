type Tree = { [key: string]: string | Tree };

export function deepMerge<T extends Tree>(base: T, override: Tree): T {
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const current = out[key];
    out[key] =
      typeof value === "object" && typeof current === "object" ? deepMerge(current, value) : value;
  }
  return out as T;
}
