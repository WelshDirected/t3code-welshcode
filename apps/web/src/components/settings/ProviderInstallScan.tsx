import { useAtomValue } from "@effect/atom-react";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  providerInstanceName,
  readProviderConfigText,
  settleProviderInstanceSave,
  withCodexSetupMode,
} from "@t3tools/client-runtime/provider-instance-settings";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  defaultInstanceIdForDriver,
  type ProviderInstanceConfig,
  type ProviderInstanceId,
} from "@t3tools/contracts/providerInstance";
import type { FoundProviderInstall } from "@t3tools/contracts/providerSetup";
import { T, useGT, useMessages, Var } from "gt-react";
import { ScanSearchIcon, ShieldCheckIcon } from "lucide-react";
import { useRef, useState } from "react";

import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../../hooks/useSettings";
import { providersIgnoringCheckedAtAtom, serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";

type Scan =
  | { readonly phase: "scanning" }
  | { readonly phase: "failed"; readonly message: string }
  | { readonly phase: "done"; readonly installs: ReadonlyArray<FoundProviderInstall> };

/** Finds agents already installed on the environment's machine and connects the ones picked. */
export function ProviderInstallScanButton({
  environmentId,
  environmentLabel,
  onConnected,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly onConnected?: ((instanceId: ProviderInstanceId) => void) | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const settings = useEnvironmentSettings(environmentId);
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const persistInstance = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const options = { reportFailure: false };
  const scanInstalls = useAtomCommand(serverEnvironment.scanProviderInstalls, options);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, options);
  const [open, setOpen] = useState(false);
  const [scan, setScan] = useState<Scan>({ phase: "scanning" });
  const [connecting, setConnecting] = useState<string | null>(null);
  const scanIdRef = useRef(0);

  const runScan = async () => {
    const id = ++scanIdRef.current;
    setScan({ phase: "scanning" });
    const result = await scanInstalls({ environmentId, input: {} });
    if (scanIdRef.current !== id) return;
    if (result._tag === "Success") {
      setScan({ phase: "done", installs: result.value.installs });
      return;
    }
    const error = isAtomCommandInterrupted(result) ? null : squashAtomCommandFailure(result);
    setScan({
      phase: "failed",
      message:
        (error instanceof Error ? errorDisplayMessage(error, m) : null) ??
        gt`The environment did not answer.`,
    });
  };

  const instanceOf = (install: FoundProviderInstall) => {
    const instanceId = defaultInstanceIdForDriver(install.driver);
    const instance: ProviderInstanceConfig = settings.providerInstances?.[instanceId] ?? {
      driver: install.driver,
    };
    return { instanceId, instance };
  };

  const isConnected = (install: FoundProviderInstall) => {
    const { instanceId, instance } = instanceOf(install);
    const live = providers.find((provider) => provider.instanceId === instanceId);
    const configured = readProviderConfigText(instance.config, "binaryPath");
    return (
      live?.installed === true &&
      live.enabled &&
      (configured === install.path || (configured === null && install.source === "command"))
    );
  };

  const connect = async (install: FoundProviderInstall) => {
    const { instanceId, instance } = instanceOf(install);
    const config =
      instance.config !== null && typeof instance.config === "object" ? instance.config : {};
    const next: ProviderInstanceConfig = {
      ...instance,
      enabled: true,
      config: { ...config, enabled: true, binaryPath: install.path },
    };
    const mutation = {
      operation: "upsert" as const,
      instanceId,
      instance: install.driver === "codex" ? withCodexSetupMode(next, "existing") : next,
    };
    setConnecting(install.path);
    const save = settleProviderInstanceSave(await persistInstance(mutation, {}), mutation, m);
    if (save.saved) await refreshProviders({ environmentId, input: { instanceId } });
    setConnecting(null);
    const name = providerInstanceName(instance);
    if (!save.saved) {
      if (save.error === null) return;
      toastManager.add({
        type: "error",
        title: gt`Could not connect ${{ provider: name }}`,
        description: save.error,
      });
      return;
    }
    toastManager.add({
      type: "success",
      title: gt`Connected ${{ provider: name }}`,
      description: gt`Sign in to ${{ provider: name }} here if it asks you to.`,
    });
    setOpen(false);
    onConnected?.(instanceId);
  };

  return (
    <>
      <Button
        size="xs"
        variant="outline"
        disabled={!canManage}
        onClick={() => {
          setOpen(true);
          void runScan();
        }}
      >
        <ScanSearchIcon />
        <T>Scan for installed apps</T>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>
              <T>Installed agents</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                Agents already on <Var>{environmentLabel}</Var>, including the one inside Claude
                Desktop. Each is checked before it is listed.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div aria-live="polite" aria-busy={scan.phase === "scanning"}>
              {scan.phase === "scanning" ? (
                <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                  <Spinner size="sm" />
                  <T>Scanning. This can take a few seconds.</T>
                </p>
              ) : scan.phase === "failed" ? (
                <p className="py-6 text-sm text-destructive-foreground">{scan.message}</p>
              ) : scan.installs.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">
                  <T>
                    No installed agents found. Close this, pick a provider and install it from
                    there.
                  </T>
                </p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {scan.installs.map((install) => {
                    const name = providerInstanceName({ driver: install.driver });
                    const connected = isConnected(install);
                    return (
                      <li key={install.path} className="flex items-center gap-3 py-3">
                        <ProviderInstanceIcon
                          driverKind={install.driver}
                          displayName={name}
                          iconClassName="size-5"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-medium">
                            {install.source === "claudeDesktop"
                              ? gt`${{ provider: name }} from Claude Desktop`
                              : name}
                          </p>
                          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                            <span>{gt`Version ${{ version: install.version }}`}</span>
                            {install.publisher === null ? (
                              <span>
                                <T>Publisher not confirmed</T>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-success-foreground">
                                <ShieldCheckIcon className="size-3.5" aria-hidden />
                                {gt`Verified: ${{ publisher: install.publisher }}`}
                              </span>
                            )}
                          </p>
                          <p
                            dir="ltr"
                            className="font-mono text-2xs break-all text-muted-foreground"
                          >
                            {install.path}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant={connected ? "outline" : "default"}
                          disabled={connected || connecting !== null}
                          aria-busy={connecting === install.path}
                          aria-label={
                            connected
                              ? gt`${{ provider: name }} is connected`
                              : gt`Connect ${{ provider: name }}`
                          }
                          onClick={() => void connect(install)}
                        >
                          {connecting === install.path ? <Spinner size="sm" /> : null}
                          {connected ? gt`Connected` : gt`Connect`}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={scan.phase === "scanning"}
              onClick={() => void runScan()}
            >
              <T>Scan again</T>
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
