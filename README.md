<p align="center">
  <img src="./assets/prod/t3-black-web-icon-192x192.png" width="88" height="88" alt="Welsh Code logo: a red shield with a white W" />
</p>

<h1 align="center">Welsh Code</h1>

<p align="center">A calm desktop app for your coding agents.</p>

> [!IMPORTANT]
> Welsh Code is an **unofficial fork** based on the [T3 Code](https://github.com/pingdotgg/t3code) source code. It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. For the official app, go to [t3.codes](https://t3.codes).

<p align="center">
  <img src="./.github/readme/welsh-code.webp" width="100%" alt="Welsh Code showing a finished thread: each tool call on a timeline with its time, and a test run marked 12 passed" />
</p>

Welsh Code runs the coding agents on your computer and gives them one place to work. You use your own accounts, and you can see every step an agent takes.

## What's different from T3 Code

- **The Slate design.** Dark slate and dragon red, with a light version to match.
- **A timeline for tool calls.** Every read, edit and command shows how it went and how long it took. The latest reply stays open.
- **Test results at a glance.** A test run says "12 passed" or "11 of 12 passed" without you opening it.
- **Jump to failure.** One button takes you to the step that went wrong.
- **Run again.** Repeat an agent's command in the terminal with one click.
- **NVIDIA models.** Add your own NVIDIA API key and use the models NVIDIA hosts, through OpenCode.
- **Scan for installed apps.** Finds agents you already have, including the Claude Code inside Claude Desktop on Windows, and checks who signed them.
- **More reliable tools.** Agents find the app's built-in tools more easily, and small mistakes in a call no longer stop it.

Everything else comes from T3 Code: many agents in one place, Git worktrees, diffs, pull requests, terminals, and access from your phone.

## Get it running

There is no ready-made download yet, so you build it yourself. You need [Git](https://git-scm.com/downloads) and [Node.js 26.15.1](https://nodejs.org/). These steps are for Windows, in PowerShell:

```powershell
git clone -c core.longpaths=true --branch welsh-code https://github.com/WelshDirected/t3code-welshcode.git
cd t3code-welshcode
npx pnpm@12.26.0 install
& ".\Welsh Code.cmd"
```

The first start builds the app, which takes a few minutes. After that, double-click **Welsh Code.cmd** to open it.

<details>
<summary>Build a Windows installer</summary>

You also need Python 3. The installer ends up in the `release` folder.

```powershell
$env:T3CODE_DESKTOP_SKIP_RESOURCE_MONITOR = "true"
npx -p pnpm@12.26.0 -c "node scripts/build-desktop-artifact.ts --platform win --target nsis --arch x64"
```

The first line leaves out a helper that reports CPU and memory use, because building it needs Rust and the Visual Studio C++ tools. The installer is not signed, so Windows shows a warning the first time you run it.

</details>

Welsh Code has only been used on Windows so far. The macOS and Linux code from T3 Code is still here, but untested in this fork.

## Connect an agent

Open **Settings → Providers**, then either choose **Scan for installed apps** or install an agent from its own page. Sign in when it asks. An agent inside Claude Desktop keeps its own sign-in, so you sign in once here too.

For NVIDIA, choose **Add provider → NVIDIA** and paste a key from [build.nvidia.com](https://build.nvidia.com). It also needs [OpenCode](./docs/user/providers-opencode.md#nvidia-models).

Your sign-ins, keys, projects and threads stay on your computer, in a folder called `.welsh-code`. They are not part of the app or its installer.

## Use it from your phone

The official T3 Code phone app can connect to Welsh Code on the same network. Turn on **Settings → Sharing & access → Network access**, create a link, and scan its code from the app.

## Privacy

Like T3 Code, Welsh Code sends basic usage data to T3 Tools by default. To stop it, go to **Settings → General → Telemetry** and choose **Off**. The [telemetry guide](./docs/user/telemetry.md) explains what is sent.

## Documentation

The guides in [docs](./docs/README.md) were written for T3 Code. Most still apply, but names, pictures and download links refer to the official app.

## Problems

Welsh Code is a personal project. Please do not report problems with it to the T3 Code team, as they do not maintain it.

## Licence and credit

Welsh Code is built on [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools, Inc. and its contributors, and is available under the same [MIT License](./LICENSE). That licence covers the source code only. T3 Code's name and logos belong to T3 Tools, Inc.; see [TRADEMARK.md](./TRADEMARK.md).
