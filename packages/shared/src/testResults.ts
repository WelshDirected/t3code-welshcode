export interface TestResults {
  readonly passed: number;
  readonly failed: number;
}

/** Runners print their totals last, so only the end of long output is read. */
const TAIL_LENGTH = 6_000;
const ANSI = /\u001B\[[\d;?]*[ -/]*[@-~]/gu;

const count = (text: string, pattern: RegExp) => Number(pattern.exec(text)?.[1] ?? 0);

/** Each reads one runner's totals, or returns null when the text is not that runner's. */
const READERS: ReadonlyArray<(output: string) => TestResults | null> = [
  // Vitest: "Tests  1 failed | 11 passed (12)". Jest: "Tests:  1 failed, 11 passed, 12 total".
  (output) => {
    const line = /^\s*Tests:?\s+(?=.*\b\d+ (?:passed|failed)\b)(.+)$/mu.exec(output)?.[1];
    return line === undefined
      ? null
      : { passed: count(line, /(\d+) passed/u), failed: count(line, /(\d+) failed/u) };
  },
  // Cargo prints one line per test binary.
  (output) => {
    const lines = [...output.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed;/gmu)];
    return lines.length === 0
      ? null
      : {
          passed: lines.reduce((sum, line) => sum + Number(line[1]), 0),
          failed: lines.reduce((sum, line) => sum + Number(line[2]), 0),
        };
  },
  // pytest: "==== 1 failed, 11 passed, 1 error in 0.12s ====", or the same without the rules.
  (output) => {
    const line = /^=*\s*((?:\d+ [a-z]+,? ?)+)in [\d.]+s\b.*$/mu.exec(output)?.[1];
    return line === undefined || !/\b(?:passed|failed|errors?)\b/u.test(line)
      ? null
      : {
          passed: count(line, /(\d+) passed/u),
          failed: count(line, /(\d+) failed/u) + count(line, /(\d+) errors?/u),
        };
  },
  // .NET: "Failed!  - Failed:     1, Passed:    11, Skipped:     0, Total:    12"
  (output) => {
    const lines = [...output.matchAll(/ - Failed:\s+(\d+), Passed:\s+(\d+),/gu)];
    return lines.length === 0
      ? null
      : {
          passed: lines.reduce((sum, line) => sum + Number(line[2]), 0),
          failed: lines.reduce((sum, line) => sum + Number(line[1]), 0),
        };
  },
  // Node's own runner: "# pass 11" and "# fail 1", with an "ℹ" in its spec reporter.
  (output) => {
    const passed = /^[#ℹ] pass (\d+)$/mu.exec(output)?.[1];
    return passed === undefined
      ? null
      : { passed: Number(passed), failed: count(output, /^[#ℹ] fail (\d+)$/mu) };
  },
  // Mocha: "11 passing (20ms)" and "1 failing".
  (output) => {
    const passed = /^\s*(\d+) passing\b/mu.exec(output)?.[1];
    return passed === undefined
      ? null
      : { passed: Number(passed), failed: count(output, /^\s*(\d+) failing\b/mu) };
  },
  // Bun: "11 pass" and "1 fail", each alone on a line.
  (output) => {
    const passed = /^\s*(\d+) pass$/mu.exec(output)?.[1];
    return passed === undefined
      ? null
      : { passed: Number(passed), failed: count(output, /^\s*(\d+) fail$/mu) };
  },
  // Playwright: "1 failed" on its own line, then "11 passed (3.2s)".
  (output) => {
    const passed = /^\s*(\d+) passed \([\d.]+m?s\)$/mu.exec(output)?.[1];
    return passed === undefined
      ? null
      : { passed: Number(passed), failed: count(output, /^\s*(\d+) failed$/mu) };
  },
  // RSpec: "12 examples, 1 failure"
  (output) => {
    const line = /^(\d+) examples?, (\d+) failures?/mu.exec(output);
    return line === null
      ? null
      : { passed: Number(line[1]) - Number(line[2]), failed: Number(line[2]) };
  },
  // Python's unittest: "Ran 12 tests in 0.1s", then "OK" or "FAILED (failures=1, errors=1)".
  (output) => {
    const total = /^Ran (\d+) tests? in /mu.exec(output)?.[1];
    if (total === undefined) return null;
    const failed = count(output, /\bfailures=(\d+)/u) + count(output, /\berrors=(\d+)/u);
    return { passed: Math.max(0, Number(total) - failed), failed };
  },
];

/** The totals a test runner printed, or null when the output is not from one that is known. */
export function parseTestResults(output: string | undefined): TestResults | null {
  if (output === undefined || !/pass|fail|test|example/iu.test(output.slice(-TAIL_LENGTH))) {
    return null;
  }
  const tail = output.slice(-TAIL_LENGTH).replace(ANSI, "").replaceAll("\r\n", "\n");
  for (const read of READERS) {
    const results = read(tail);
    if (results !== null && results.passed + results.failed > 0) return results;
  }
  return null;
}
