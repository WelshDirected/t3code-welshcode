import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type {
  FoundProviderInstall,
  ProviderInstallScanResult,
} from "@t3tools/contracts/providerSetup";
import {
  parseCliVersionResult,
  providerProbeEnvironment,
  spawnAndCollect,
} from "@t3tools/provider-core/server/snapshotProbe";
import { withVendorCliInstallPath } from "@t3tools/provider-core/server/instanceEnvironment";
import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  listExistingPosixCliDirs,
  mergePathValues,
  resolveCommandPaths,
  resolveSpawnCommand,
  resolveWindowsEnvironment,
  setWindowsPath,
} from "@t3tools/shared/shell";
import { windowsPowerShellPath } from "@t3tools/shared/windowsSystem";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as ChildProcess from "effect/process/ChildProcess";

import { findClaudeDesktopExecutables } from "./Drivers/ClaudeDesktopExecutable.ts";

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const CLAUDE_PUBLISHER = "Anthropic, PBC";

const COMMANDS: ReadonlyArray<readonly [driver: ProviderDriverKind, command: string]> = [
  [CLAUDE, "claude"],
  [ProviderDriverKind.make("codex"), "codex"],
  [ProviderDriverKind.make("antigravity"), "agy"],
  [ProviderDriverKind.make("githubCopilot"), "copilot"],
  [ProviderDriverKind.make("opencode"), "opencode"],
  [ProviderDriverKind.make("kiro"), "kiro-cli"],
  [ProviderDriverKind.make("pi"), "pi"],
  [ProviderDriverKind.make("muse"), "muse"],
  [ProviderDriverKind.make("fx"), "fx"],
];

type Candidate = Pick<FoundProviderInstall, "driver" | "path" | "source">;

const Signature = Schema.Struct({
  path: Schema.String,
  status: Schema.String,
  subject: Schema.NullOr(Schema.String),
});
const decodeSignatures = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Signature)));

// Paths travel in the environment, so no file name can become part of the script.
const SIGNATURE_PATHS = "T3CODE_SCAN_PATHS";
const SIGNATURE_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$found = @($env:${SIGNATURE_PATHS} -split '\\|' | ForEach-Object {
  $signature = Get-AuthenticodeSignature -LiteralPath $_
  $subject = $null
  if ($signature.SignerCertificate) { $subject = $signature.SignerCertificate.Subject }
  [pscustomobject]@{ path = $_; status = [string]$signature.Status; subject = $subject }
})
ConvertTo-Json -Compress -InputObject $found
`;

/** The organization in a certificate subject, such as `O="Anthropic, PBC"`. */
export const certificateOrganization = (subject: string): string | null => {
  // Read attribute by attribute, so an "O=" inside another quoted value is never taken for it.
  const attribute = /\s*([^=,\s]+)=(?:"((?:[^"]|"")*)"|([^,"]*))(?:,|$)/uy;
  for (let match = attribute.exec(subject); match !== null; match = attribute.exec(subject)) {
    if (match[1] === "O") return (match[2]?.replaceAll('""', '"') ?? match[3] ?? "").trim() || null;
  }
  return null;
};

const readSignatures = Effect.fn("ProviderInstallScan.readSignatures")(function* (
  paths: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv,
) {
  if (paths.length === 0) return [];
  const powershell = windowsPowerShellPath(env);
  const result = yield* spawnAndCollect(
    powershell,
    ChildProcess.make(powershell, ["-NoProfile", "-NonInteractive", "-Command", SIGNATURE_SCRIPT], {
      env: { ...env, [SIGNATURE_PATHS]: paths.join("|") },
      extendEnv: false,
    }),
  ).pipe(Effect.timeoutOption("30 seconds"), Effect.orElseSucceed(Option.none));
  return Option.match(result, {
    onNone: () => [],
    onSome: ({ code, stdout }) =>
      code === 0 ? Option.getOrElse(decodeSignatures(stdout.trim()), () => []) : [],
  });
});

const readVersion = Effect.fn("ProviderInstallScan.readVersion")(function* (
  executable: string,
  env: NodeJS.ProcessEnv,
) {
  const command = yield* resolveSpawnCommand(executable, ["--version"], { env });
  const result = yield* spawnAndCollect(
    executable,
    ChildProcess.make(command.command, command.args, {
      env: providerProbeEnvironment(env),
      extendEnv: false,
      shell: command.shell,
    }),
  );
  return parseCliVersionResult(result);
});

const searchEnvironment = Effect.fnUntraced(function* () {
  const platform = yield* HostProcess.Platform;
  const env = { ...(yield* HostProcess.Environment) };
  if (platform === "win32") {
    // Read afresh: an install made after the app started is only in the registry's PATH.
    const { PATH } = yield* resolveWindowsEnvironment(env);
    if (PATH) setWindowsPath(env, PATH);
  } else {
    env.PATH = mergePathValues(
      env.PATH,
      listExistingPosixCliDirs(env, platform).join(":"),
      platform,
    );
  }
  return yield* withVendorCliInstallPath(env);
});

/**
 * Looks for agents already installed on this machine, on PATH, in the folders installers use, and
 * inside Claude Desktop. Each one is checked before it is offered: a file whose signature Windows
 * rejects is dropped without being run, and the rest must answer `--version`.
 */
export const scanProviderInstalls = Effect.fn("ProviderInstallScan.scan")(function* () {
  const platform = yield* HostProcess.Platform;
  const env = yield* searchEnvironment();
  const onPath = yield* Effect.forEach(
    COMMANDS,
    ([driver, command]) =>
      resolveCommandPaths(command, { env, until: () => true }).pipe(
        Effect.map((matches): ReadonlyArray<Candidate> =>
          matches
            // Store aliases open an app's window instead of answering a version check.
            .filter((path) => !/\\Microsoft\\WindowsApps\\/iu.test(path))
            .slice(0, 1)
            .map((path) => ({ driver, path, source: "command" })),
        ),
      ),
    { concurrency: 4 },
  );
  const candidates: ReadonlyArray<Candidate> = [
    ...onPath.flat(),
    ...(platform === "win32"
      ? findClaudeDesktopExecutables(env).map((path) => ({
          driver: CLAUDE,
          path,
          source: "claudeDesktop" as const,
        }))
      : []),
  ];
  const signatures =
    platform === "win32"
      ? yield* readSignatures(
          candidates.map(({ path }) => path).filter((path) => /\.exe$/iu.test(path)),
          env,
        )
      : [];
  const checked = yield* Effect.forEach(
    candidates,
    Effect.fnUntraced(function* (candidate) {
      const signature = signatures.find(({ path }) => path === candidate.path);
      const publisher =
        signature?.status === "Valid" && signature.subject !== null
          ? certificateOrganization(signature.subject)
          : null;
      const rejected =
        candidate.source === "claudeDesktop"
          ? publisher !== CLAUDE_PUBLISHER
          : signature !== undefined && !["Valid", "NotSigned"].includes(signature.status);
      if (rejected) return [];
      const version = yield* readVersion(candidate.path, env).pipe(
        Effect.timeoutOption("15 seconds"),
        Effect.map(Option.getOrNull),
        Effect.orElseSucceed(() => null),
      );
      return version === null ? [] : [{ ...candidate, version, publisher }];
    }),
    { concurrency: 2 },
  );
  return { installs: checked.flat() } satisfies ProviderInstallScanResult;
});
