/** Python-compatible character classes and word boundaries (JS \w and \b are ASCII-only). */
export const isAlnum = (c: string | undefined) => !!c && /^[\p{L}\p{N}]$/u.test(c);
export const isDigit = (c: string | undefined) => !!c && /^\p{Nd}$/u.test(c);
/** Python's str.isspace() for one character (JS \s differs: it includes U+FEFF, misses U+001C-U+001F and U+0085). */
export const WS_CHARS = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
/** Python's regex \s and \S, as regex source (use with the "u" flag). */
export const WS = `[${WS_CHARS}]`;
export const NOT_WS = `[^${WS_CHARS}]`;
/** Replace \s and \S in a regex source with Python's definitions. Not for use inside [...] classes. */
export const pyRe = (src: string) => src.replace(/\\s/g, WS).replace(/\\S/g, NOT_WS);
const PY_SPACE = new RegExp(`^${WS}$`, "u");
export const isSpace = (c: string) => PY_SPACE.test(c);
/** Python's str.strip() with no arguments. */
export function pyStrip(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && isSpace(s[a])) a++;
  while (b > a && isSpace(s[b - 1])) b--;
  return s.slice(a, b);
}
/** Length in characters (code points), like Python's len(); an emoji counts once. */
export function cpLen(s: string): number {
  let n = s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { n--; i++; }
    }
  }
  return n;
}
/** Python's s[:n]. */
export const cpSlice = (s: string, n: number) => (cpLen(s) <= n ? s : [...s].slice(0, n).join(""));
/** Python's \w (Unicode letters, digits, underscore). */
export const W = "[\\p{L}\\p{N}_]";
/** Python's \b, for use in a regex built with the "u" flag. */
export const B_START = `(?<!${W})(?=${W})`;
export const B_END = `(?<=${W})(?!${W})`;
export const B = `(?:${B_START}|${B_END})`;
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
