// oxlint-disable effecttsgo/node-builtin-import -- synchronous lookups shared by spawn sites that have no Effect context
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/**
 * Claude Desktop for Windows downloads its own Claude Code into a folder named after the version
 * (and, in newer releases, a build hash below it), and removes old versions as it updates:
 * `%LOCALAPPDATA%\Claude-Data\<package>\claude-code\<version>\<hash>\claude.exe`, before that
 * `%APPDATA%\Claude\claude-code\<version>\claude.exe`.
 */
const DESKTOP_EXECUTABLE =
  /^(.+\\(?:Claude-Data\\[^\\]+|Claude)\\claude-code)\\[^\\]+\\(?:[^\\]+\\)?claude\.exe$/iu;

const subdirectories = (directory: string): ReadonlyArray<string> => {
  try {
    return NodeFS.readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => NodePath.win32.join(directory, entry.name));
  } catch {
    return [];
  }
};

const modifiedAt = (file: string): number | null => {
  try {
    const stat = NodeFS.statSync(file);
    return stat.isFile() ? stat.mtimeMs : null;
  } catch {
    return null;
  }
};

const byVersionDescending = (a: string, b: string) =>
  NodePath.win32
    .basename(b)
    .localeCompare(NodePath.win32.basename(a), undefined, { numeric: true });

function newestExecutable(claudeCodeDirectory: string): string | null {
  for (const version of [...subdirectories(claudeCodeDirectory)].sort(byVersionDescending)) {
    const newest = [version, ...subdirectories(version)]
      .map((directory) => NodePath.win32.join(directory, "claude.exe"))
      .flatMap((file) => {
        const time = modifiedAt(file);
        return time === null ? [] : [{ file, time }];
      })
      .sort((a, b) => b.time - a.time)[0];
    if (newest) return newest.file;
  }
  return null;
}

/** The Claude Code that Claude Desktop keeps for itself, for each installed copy of the app. */
export function findClaudeDesktopExecutables(env: NodeJS.ProcessEnv): ReadonlyArray<string> {
  const localAppData = env.LOCALAPPDATA?.trim();
  const appData = env.APPDATA?.trim();
  return [
    ...(localAppData ? subdirectories(NodePath.win32.join(localAppData, "Claude-Data")) : []),
    ...(appData ? [NodePath.win32.join(appData, "Claude")] : []),
  ].flatMap((directory) => newestExecutable(NodePath.win32.join(directory, "claude-code")) ?? []);
}

/** Follows Claude Desktop to its current version when an update removed the configured one. */
export function currentClaudeDesktopExecutable(binaryPath: string): string {
  const directory = DESKTOP_EXECUTABLE.exec(binaryPath)?.[1];
  if (directory === undefined || modifiedAt(binaryPath) !== null) return binaryPath;
  return newestExecutable(directory) ?? binaryPath;
}
