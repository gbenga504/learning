import type { ToolCall } from "ollama";
import { Approver, Tool } from "../types";
import { Calculator } from "./calculator";
import { RetrieveAuthor } from "./retrieve-author";
import { RunCliCommand } from "./run-cli-command";

export class Toolbox {
  private readonly tools: Tool[] = [
    new Calculator(),
    new RetrieveAuthor(),
    new RunCliCommand(),
  ];
  private readonly alwaysAllowedPermissions = new Set<string>();

  constructor(private readonly approver: Approver) {}

  retrieveAllTools() {
    return this.tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.Name(),
        description: tool.Description(),
        parameters: tool.Parameters(),
      },
    }));
  }

  async execute(toolCall: ToolCall): Promise<unknown> {
    const { name, arguments: args } = toolCall.function;

    const tool = this.retrieveTool(name);

    if (!tool) {
      const available = this.tools.map((t) => t.Name()).join(", ");

      return { error: `Unknown tool "${name}". Available tools: ${available}` };
    }

    try {
      const isAllowed = await this.retrieveToolPermission({ tool, args });

      if (!isAllowed) {
        return {
          denied: true,
          reason:
            "User denied this command and does not want to run the operation",
        };
      }

      return await tool.Call(args);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      return { error: `Tool call failed: ${message}` };
    }
  }

  private retrieveTool(toolName: string): Tool | null {
    return this.tools.find((t) => t.Name() === toolName) ?? null;
  }

  private async retrieveToolPermission({
    tool,
    args,
  }: {
    tool: Tool;
    args: unknown;
  }): Promise<boolean> {
    const check = tool.RequiresPermission(args);

    if (check.verdict === "never") {
      return true;
    }

    // Keyed by tool as well, so approving a summary for one tool never approves it for another.
    const permissionKey = `${tool.Name()}:${check.summary}`;

    if (this.alwaysAllowedPermissions.has(permissionKey)) {
      return true;
    }

    const decision = await this.approver.requestPermission(check);

    if (decision === "always_allow") {
      this.alwaysAllowedPermissions.add(permissionKey);
    }

    return decision !== "deny";
  }
}
