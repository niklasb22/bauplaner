import type { OptionsFilter } from "@mantine/core";

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ß", "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Ein vertauschtes, fehlendes, zusätzliches oder falsches Zeichen am Wortanfang. */
function nearPrefix(word: string, term: string) {
  if (word.length < term.length - 1) return false;
  let i = 0;
  while (i < term.length && term[i] === word[i]) i++;
  const rest = term.slice(i + 1);
  return (
    word.startsWith(rest, i) ||
    word.startsWith(rest, i + 1) ||
    word.startsWith(term.slice(i), i + 1) ||
    (word[i] === term[i + 1] && word[i + 1] === term[i] && word.startsWith(term.slice(i + 2), i + 2))
  );
}

const foldUmlauts = (word: string) => word.replace(/([aou])e/g, "$1");

function score(words: string[], term: string): number {
  if (words.includes(term)) return 0;
  if (words.some((w) => w.startsWith(term))) return 1;
  if (words.some((w) => w.includes(term))) return 2;
  // Erst nach wörtlichen Treffern falten, damit z. B. „erw“ in „Mauerwerk“ erhalten bleibt.
  const folded = foldUmlauts(term);
  if (words.some((w) => foldUmlauts(w).includes(folded))) return 2;
  if (folded.length < 3 || /\d/.test(term)) return Infinity;
  if (folded.length >= 4 && words.some((w) => nearPrefix(foldUmlauts(w), folded))) return 3;
  // Kürzel wie „mwrk“ für „Mauerwerk“.
  for (const word of words) {
    let index = 0;
    for (const char of word) {
      if (char === folded[index] && ++index === folded.length) return 4;
    }
  }
  return Infinity;
}

/** Alle Suchwörter müssen vorkommen, dürfen aber in verschiedenen Teilen eines Pfads stehen. */
export function fuzzyItems<T>(items: T[], search: string, label: (item: T) => string, limit = Infinity): T[] {
  const query = normalize(search);
  if (!query) return items.slice(0, limit);
  const terms = query.split(" ");
  const matches: { item: T; rank: number }[] = [];
  for (const item of items) {
    const text = normalize(label(item));
    const words = text.split(" ");
    let rank = text === query ? -1 : 0;
    for (const term of terms) {
      rank += score(words, term);
      if (!Number.isFinite(rank)) break;
    }
    if (Number.isFinite(rank)) matches.push({ item, rank });
  }
  return matches
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((m) => m.item);
}

export const fuzzyOptions: OptionsFilter = ({ options, search, limit }) => {
  if (!options.some((o) => "items" in o)) {
    return fuzzyItems(options, search, (o) => ("label" in o ? o.label : ""), limit);
  }
  // Gruppierte Listen behalten ihre Überschriften.
  const result: typeof options = [];
  for (const option of options) {
    if (limit <= 0) break;
    const items = fuzzyItems("items" in option ? option.items : [option], search, (o) => o.label, limit);
    if (!items.length) continue;
    if ("items" in option) result.push({ ...option, items });
    else result.push(option);
    limit -= items.length;
  }
  return result;
};
