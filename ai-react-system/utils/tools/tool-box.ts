import { Tool } from "../types";
import { Calculator } from "./calculator";
import { RetrieveAuthor } from "./retrieve-author";
import { RunCliCommand } from "./run-cli-command";

class Toolbox {
  private instantiateTools(): Tool[] {
    return [new Calculator(), new RetrieveAuthor(), new RunCliCommand()];
  }

  retrieveAllTools() {
    return this.instantiateTools().map((tool) => ({
      type: "function",
      function: {
        name: tool.Name(),
        description: tool.Description(),
        parameters: tool.Parameters(),
      },
    }));
  }

  retreieveTool(toolName: string): Tool | null {
    return this.instantiateTools().find((t) => t.Name() === toolName) ?? null;
  }
}

const toolbox = new Toolbox();

export { toolbox };
