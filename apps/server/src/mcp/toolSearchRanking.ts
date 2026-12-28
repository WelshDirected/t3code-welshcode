/** Ranks tools for a free-text query, and names the closest tools when a call misses. */
export interface RankableTool {
  readonly name: string;
  readonly description: string;
}

const STOP_WORDS: ReadonlySet<string> = new Set(
  "a about all an and any are as at be by can code do does for from get have how i in into is it its me my need of on or please so some t3 that the their them then there this to tool tools up use using want we what when which with you your".split(
    " ",
  ),
);

/** Words people and models use for a tool whose name says something else. */
const SYNONYMS: Readonly<Record<string, ReadonlyArray<string>>> = {
  browser: ["preview"],
  chat: ["thread"],
  conversation: ["thread"],
  cron: ["schedule"],
  credential: ["secret"],
  delete: ["remove", "archive"],
  emulator: ["device"],
  image: ["screenshot"],
  mobile: ["device"],
  daily: ["schedule"],
  every: ["schedule"],
  key: ["secret"],
  new: ["create", "launch"],
  password: ["secret"],
  phone: ["device"],
  recurring: ["schedule"],
  remind: ["schedule"],
  reminder: ["schedule"],
  repo: ["project"],
  repository: ["project"],
  simulator: ["device"],
  spawn: ["delegate", "launch"],
  start: ["launch", "create"],
  stop: ["interrupt", "cancel"],
  subagent: ["delegate"],
  rename: ["update"],
  token: ["secret"],
  webpage: ["preview"],
  website: ["preview"],
};

/** Short forms that stand for several words, so all of them must count together. */
const expandShortForms = (query: string) => query.replace(/\bprs?\b/giu, "pull request");

const NAME_EXACT = 10;
const NAME_PREFIX = 6;
const NAME_SYNONYM = 5;
const NAME_TYPO = 4;
const DESCRIPTION_EXACT = 2;
const DESCRIPTION_PREFIX = 1;
const FULL_NAME = 1_000;

const singular = (word: string) =>
  word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;

const words = (text: string): ReadonlyArray<string> =>
  text
    .replace(/([a-z0-9])([A-Z])/gu, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter(Boolean)
    .map(singular);

/** True when one insert, delete, replace or neighbour swap turns `a` into `b`. */
const isOneEditApart = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const restA = a.slice(start, endA);
  const restB = b.slice(start, endB);
  if (restA.length <= 1 && restB.length <= 1) return true;
  return restA.length === 2 && restB.length === 2 && restA === `${restB[1]}${restB[0]}`;
};

const startsEither = (a: string, b: string) =>
  a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a));

const wordScore = (
  term: string,
  name: ReadonlyArray<string>,
  description: ReadonlySet<string>,
): number => {
  if (name.includes(term)) return NAME_EXACT;
  if (name.some((word) => startsEither(word, term))) return NAME_PREFIX;
  if (SYNONYMS[term]?.some((synonym) => name.includes(synonym))) return NAME_SYNONYM;
  if (term.length >= 5 && name.some((word) => isOneEditApart(word, term))) return NAME_TYPO;
  if (description.has(term)) return DESCRIPTION_EXACT;
  if (term.length >= 4) {
    for (const word of description) if (word.startsWith(term)) return DESCRIPTION_PREFIX;
  }
  return 0;
};

/** Best match first. Tools that share no meaningful word with the query are left out. */
export const rankTools = <T extends RankableTool>(
  tools: ReadonlyArray<T>,
  query: string,
): ReadonlyArray<T> => {
  const text = expandShortForms(query);
  const rawTerms = text
    .toLowerCase()
    .split(/[^a-z0-9_]+/u)
    .filter(Boolean);
  const names = new Set(rawTerms);
  const allTerms = [...new Set(words(text))];
  const meaningful = allTerms.filter((term) => !STOP_WORDS.has(term));
  // A query of filler alone, such as "use", may still be all of a tool's name.
  const terms = meaningful.length > 0 ? meaningful : allTerms;
  const indexed = tools.map((tool) => {
    const name = words(tool.name);
    const description = new Set(words(tool.description));
    return { tool, scores: terms.map((term) => wordScore(term, name, description)) };
  });
  // A word that few tools share says more about which one is meant.
  const weights = terms.map((_, index) => {
    const matching = indexed.filter(({ scores }) => scores[index]! > 0).length;
    return Math.log(1 + tools.length / Math.max(1, matching));
  });
  return indexed
    .map(({ tool, scores }) => {
      const matched = scores.filter((score) => score > 0).length;
      const relevance = scores.reduce((sum, score, index) => sum + score * weights[index]!, 0);
      const name = tool.name.toLowerCase();
      return {
        tool,
        score:
          relevance * (matched / Math.max(1, terms.length)) + (names.has(name) ? FULL_NAME : 0),
        prefixed: rawTerms.some((term) => !STOP_WORDS.has(term) && name.startsWith(term)),
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || Number(b.prefixed) - Number(a.prefixed))
    .map(({ tool }) => tool);
};

const MAX_SUGGESTIONS = 3;

/** Tools a missed call may have meant. */
export const suggestToolNames = (
  tools: ReadonlyArray<{ readonly name: string }>,
  missed: string,
): ReadonlyArray<string> =>
  rankTools(
    tools.map(({ name }) => ({ name, description: "" })),
    missed,
  )
    .slice(0, MAX_SUGGESTIONS)
    .map(({ name }) => name);

/**
 * Harnesses show MCP tools under their own prefix, such as `mcp__t3-code__preview_open`, and
 * models copy it. Returns the registered name behind the prefix, else the name as given.
 */
export const resolveToolName = (name: string, isRegistered: (name: string) => boolean): string => {
  if (isRegistered(name)) return name;
  const bare = /^mcp__.+?__(.+)$/u.exec(name)?.[1];
  return bare !== undefined && isRegistered(bare) ? bare : name;
};
