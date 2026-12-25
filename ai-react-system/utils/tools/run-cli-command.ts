import z from "zod";
import { PermissionCheck, Tool } from "../types";
import { exec as nodeExec, type ExecException } from "node:child_process";
import util from "node:util";

const exec = util.promisify(nodeExec);

export const CLI_SHELL = "/bin/bash";
const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_CHARS = 10_000;

type CliResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
};

function truncate(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;

  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n...[truncated ${text.length - MAX_OUTPUT_CHARS} characters]`;
}

function validateArgs(args: unknown) {
  return z.object({ command: z.string().min(1) }).parse(args);
}

export class RunCliCommand implements Tool {
  Name() {
    return "run_cli_command";
  }

  Description() {
    return [
      `Run one shell command with ${CLI_SHELL} in a fresh, non-interactive shell and get back its exitCode, stdout and stderr.`,
      `Every call starts in ${process.cwd()}. cd and exported variables do NOT persist between calls: chain dependent steps with && in one command, or use absolute paths.`,
      "exitCode 0 means success, even when stdout is empty.",
      'The user must approve each command before it runs. If they deny it, the result is { "denied": true } and nothing was run.',
      `Commands that need input or run longer than ${TIMEOUT_MS / 1000}s are killed.`,
    ].join(" ");
  }

  Parameters() {
    return {
      type: "object",
      properties: {
        command: {
          type: "string",
          description:
            "The complete command line, e.g. `ls -la` or `printf 'hello\\n' > notes.txt && cat notes.txt`.",
        },
      },
      required: ["command"],
    };
  }

  RequiresPermission(args: unknown): PermissionCheck {
    try {
      const { command } = validateArgs(args);

      return { summary: command, verdict: "always" };
    } catch (_err) {
      return { summary: "", verdict: "always" };
    }
  }

  async Call(args: unknown): Promise<CliResult> {
    try {
      const { command } = validateArgs(args);

      const { stdout, stderr } = await exec(command, {
        cwd: process.cwd(),
        shell: CLI_SHELL,
        timeout: TIMEOUT_MS,
        maxBuffer: 10 * 1024 * 1024,
      });

      return {
        exitCode: 0,
        stdout: truncate(stdout) || "(no output)",
        stderr: truncate(stderr),
      };
    } catch (err) {
      // exec rejects on any non-zero exit, but the error still carries the command's output.
      const error = err as ExecException & { stdout?: string; stderr?: string };

      return {
        exitCode: typeof error.code === "number" ? error.code : null,
        stdout: truncate(error.stdout ?? ""),
        stderr: truncate(error.stderr || error.message),
        ...(error.killed && { timedOut: true }),
      };
    }
  }
}
