/** Lower-cased without accents, so "bich" finds "bịch" on a phone keyboard. */
const fold = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

/** True when every word typed appears somewhere in the given texts, in any order. */
export function matchesSearch(query: string, texts: (string | undefined)[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(texts.filter(Boolean).join(" "));
  return words.every((w) => haystack.includes(w));
}
