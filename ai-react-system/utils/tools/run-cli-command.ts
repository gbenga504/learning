import z from "zod";
import { Tool } from "../types";
import { exec as nodeExec } from "node:child_process";
import util from "node:util";

const exec = util.promisify(nodeExec);

export class RunCliCommand implements Tool {
  Name() {
    return "run_cli_command";
  }

  Description() {
    return "Execute a shell command in the terminal.";
  }

  Parameters() {
    return {
      type: "object",
      properties: {
        command: {
          type: "string",
          description:
            "The full CLI command to execute including arguments (e.g., 'echo example.txt').",
        },
      },
      required: ["command"],
    };
  }

  async Call(
    args: unknown,
  ): Promise<
    { success: true; cliOutput: string } | { success: false; error: string }
  > {
    const validator = z.object({
      command: z.string(),
    });

    const { command } = validator.parse(args);

    try {
      const { stderr, stdout } = await exec(command);

      if (stderr) {
        return { success: false, error: stderr };
      }

      return { success: true, cliOutput: stdout };
    } catch (err) {
      if (err instanceof Error) {
        return { success: false, error: err.message };
      }
    }

    return { success: false, error: "invalid cli execution" };
  }
}
