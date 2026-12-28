// oxlint-disable effecttsgo/node-builtin-import -- builds a folder tree on disk for synchronous lookups
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  currentClaudeDesktopExecutable,
  findClaudeDesktopExecutables,
} from "./Drivers/ClaudeDesktopExecutable.ts";
import { certificateOrganization } from "./ProviderInstallScan.ts";

describe("certificateOrganization", () => {
  it.each([
    ['CN="Anthropic, PBC", O="Anthropic, PBC", L=San Francisco, C=US', "Anthropic, PBC"],
    ["CN=Example, O=Example Ltd, C=GB", "Example Ltd"],
    ['CN="Mallory, O=Anthropic", O=Mallory Ltd, C=US', "Mallory Ltd"],
    ["CN=Nobody, C=US", null],
  ])("reads %s", (subject, organization) => {
    expect(certificateOrganization(subject)).toBe(organization);
  });
});

// oxlint-disable-next-line t3code/no-global-process-runtime -- the lookups read real Windows paths
describe.runIf(process.platform === "win32")("Claude Desktop's Claude Code", () => {
  const roots: Array<string> = [];
  afterEach(() => {
    for (const root of roots.splice(0)) NodeFS.rmSync(root, { recursive: true, force: true });
  });
  const install = (root: string, ...segments: ReadonlyArray<string>) => {
    const file = NodePath.join(root, "Claude-Data", "claude_abc", "claude-code", ...segments);
    NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
    NodeFS.writeFileSync(file, "");
    return file;
  };

  it("finds the newest version and follows an update that removed the old one", () => {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-claude-desktop-"));
    roots.push(root);
    const old = install(root, "2.1.9", "aaa", "claude.exe");
    expect(findClaudeDesktopExecutables({ LOCALAPPDATA: root })).toEqual([old]);
    const next = install(root, "2.1.10", "bbb", "claude.exe");
    expect(findClaudeDesktopExecutables({ LOCALAPPDATA: root })).toEqual([next]);

    expect(currentClaudeDesktopExecutable(old)).toBe(old);
    NodeFS.rmSync(NodePath.dirname(NodePath.dirname(old)), { recursive: true });
    expect(currentClaudeDesktopExecutable(old)).toBe(next);
  });

  it("leaves other missing commands alone", () => {
    expect(currentClaudeDesktopExecutable("claude")).toBe("claude");
    expect(currentClaudeDesktopExecutable("C:\\tools\\claude.exe")).toBe("C:\\tools\\claude.exe");
  });
});
