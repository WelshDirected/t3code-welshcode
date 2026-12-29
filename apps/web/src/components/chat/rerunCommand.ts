/**
 * The command to type into this thread's terminal to repeat an agent's command, or null when it
 * should not be offered. Control and invisible characters can make a command differ from what the
 * reader sees, and a multi-line one would run line by line.
 */
export function rerunCommand(command: string | undefined, windowsHost: boolean): string | null {
  const text = command?.trim() ?? "";
  if (text === "" || text.endsWith("\\") || /[\p{Cc}\p{Cf}]/u.test(text)) return null;
  // Agents on Windows often use Git Bash, whose chains and variables Windows PowerShell rejects.
  const needsBash = /&&|\|\||^(?:export\s|[A-Za-z_]\w*=\S*\s)/u.test(text);
  return windowsHost && needsBash
    ? `'${text.replaceAll("'", "''")}' | & "$env:ProgramFiles\\Git\\bin\\bash.exe"`
    : text;
}
