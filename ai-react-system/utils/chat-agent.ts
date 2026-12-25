import chalk from "chalk";
import ollama, { type Message, type ToolCall } from "ollama";
import readline from "node:readline/promises";
import type { BaseChatAgent, Renderer, Tool } from "./types";
import { toolbox } from "./tools/tool-box";
import { SYSTEM_PROMPT } from "./prompt";
import { throttle } from "./functional";

export class ChatAgent implements BaseChatAgent {
  private chatHistory: Message[] = [{ role: "system", content: SYSTEM_PROMPT }];
  private readonly RENDER_THROTTLE_MS = 80;
  private readonly MAX_AGENT_STEPS = 25;
  private rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "You > ",
  });
  private alwaysAllowedPermissions = new Set<string>();

  constructor(private readonly renderer: Renderer) {}

  async run({ model }: { model: string }): Promise<void> {
    const that = this;

    this.rl.prompt();

    this.rl.on("line", async function processLine(line: string) {
      const userInput = line.trim();

      if (userInput.toLowerCase() === "exit") {
        that.rl.close();
        return;
      }

      await that.startAgenticLoop({ model, prompt: userInput });

      that.rl.prompt();
    });

    this.rl.on("close", function () {
      process.stdout.write(chalk.red("Exiting..."));
      process.exit();
    });
  }

  private async runAgent({ model }: { model: string }): Promise<boolean> {
    process.stdout.write(chalk.green("\n\n"));

    const response = await ollama.chat({
      model,
      messages: this.chatHistory,
      stream: true,
      think: true,
      tools: toolbox.retrieveAllTools(),
      options: {
        num_ctx: 32_768,
      },
    });

    let isStreamingThought = false;
    let fullResponseText = "";
    let fullThinking = "";
    const toolCalls: ToolCall[] = [];

    const throttledRenderMarkdownFrame = throttle(() => {
      this.renderer.renderText(fullResponseText);
    }, this.RENDER_THROTTLE_MS);

    for await (const chunk of response) {
      if (chunk.message.thinking) {
        isStreamingThought = true;
        fullThinking += chunk.message.thinking;

        process.stdout.write(chalk.gray(chunk.message.thinking));
      }

      if (chunk.message.content) {
        if (isStreamingThought) {
          isStreamingThought = false;

          process.stdout.write("\n");
        }

        fullResponseText += chunk.message.content;
        throttledRenderMarkdownFrame(fullResponseText);
      }

      if (chunk.message.tool_calls?.length) {
        toolCalls.push(...chunk.message.tool_calls);
      }

      if (chunk.done) {
        if (chunk.done_reason === "length") {
          process.stdout.write(
            chalk.red("\n🔴 LLM stopped due to context length"),
          );
        } else if (fullResponseText) {
          this.renderer.renderText(fullResponseText);
        }
      }
    }

    // The model must see its own tool calls, or the tool results that follow have nothing to answer.
    // gpt-oss also expects its reasoning from a tool-calling turn to be sent back.
    this.chatHistory.push({
      role: "assistant",
      content: fullResponseText,
      ...(toolCalls.length > 0 && {
        thinking: fullThinking,
        tool_calls: toolCalls,
      }),
    });

    for (const toolCall of toolCalls) {
      const result = await this.executeToolCall(toolCall);

      this.chatHistory.push({
        role: "tool",
        tool_name: toolCall.function.name,
        content: JSON.stringify(result),
      });
    }

    return toolCalls.length > 0;
  }

  private async retrieveToolPermission({
    tool,
    args,
  }: {
    tool: Tool;
    args: unknown;
  }): Promise<"allow" | "do_not_allow"> {
    const { verdict, summary } = tool.RequiresPermission(args);

    if (verdict === "never") {
      return "allow";
    }

    if (this.alwaysAllowedPermissions.has(summary)) {
      return "allow";
    }

    const answer = await this.rl.question(
      `\nAre you sure you want to run this command (${summary}). Type 'y' for YES, 'n' for No and 'a' for always allow\n`,
    );
    const parsedAnswer = answer.trim().toLowerCase();

    if (parsedAnswer === "y") {
      return "allow";
    }

    if (parsedAnswer === "a") {
      this.alwaysAllowedPermissions.add(summary);

      return "allow";
    }

    return "do_not_allow";
  }

  private async executeToolCall(toolCall: ToolCall): Promise<unknown> {
    const { name, arguments: args } = toolCall.function;

    process.stdout.write(chalk.cyan(`\n🔧 ${name} ${JSON.stringify(args)}`));

    const tool = toolbox.retreieveTool(name);

    if (!tool) {
      process.stdout.write(chalk.red("🔴 Failed to find tool\n"));

      const available = toolbox
        .retrieveAllTools()
        .map((t) => t.function.name)
        .join(", ");

      return { error: `Unknown tool "${name}". Available tools: ${available}` };
    }

    try {
      const toolPermission = await this.retrieveToolPermission({ tool, args });

      if (toolPermission === "do_not_allow") {
        return {
          denied: true,
          reason:
            "User denied this command and does not want to run the operation",
        };
      }

      const result = await tool.Call(args);

      process.stdout.write(
        chalk.gray(`${JSON.stringify(result).slice(0, 300)}`),
      );

      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      process.stdout.write(chalk.red(`🔴 ${message}`));

      return { error: `Tool call failed: ${message}` };
    }
  }

  async startAgenticLoop({ model, prompt }: { model: string; prompt: string }) {
    this.chatHistory.push({ role: "user", content: prompt });
    this.renderer.initialize();

    const startedAtMs = performance.now();

    try {
      for (let step = 0; step < this.MAX_AGENT_STEPS; step++) {
        const needsAnotherTurn = await this.runAgent({ model });

        if (!needsAnotherTurn) {
          return;
        }
      }

      process.stdout.write(
        chalk.yellow(
          `\nStopped after ${this.MAX_AGENT_STEPS} steps without a final answer.\n`,
        ),
      );
    } finally {
      const totalDurationInSec = Math.round(
        (performance.now() - startedAtMs) / 1_000,
      );

      process.stdout.write(
        chalk.gray(`\n❄️  Crunched for ${totalDurationInSec}s`),
      );
      process.stdout.write("\n");
    }
  }
}
