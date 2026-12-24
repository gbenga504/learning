import chalk from "chalk";
import ollama, { type Message, type ToolCall } from "ollama";
import os from "node:os";
import readline from "node:readline";
import ansiEscapes from "ansi-escapes";
import stringWidth from "string-width";
import { marked } from "marked";
import { markedTerminal } from "marked-terminal";
import type { BaseChatAgent } from "./types";
import { toolbox } from "./tools/tool-box";
import { CLI_SHELL } from "./tools/run-cli-command";

marked.use(markedTerminal() as any);

const SYSTEM_PROMPT = `You are a terminal assistant running on the user's machine. You complete tasks by calling tools, then report back.

# Environment
- OS: ${os.type()} ${os.release()} (${os.platform()})
- Shell used by run_cli_command: ${CLI_SHELL}
- Working directory: ${process.cwd()}

# How to work
1. For a task with more than one step, write a short numbered plan first.
2. Run ONE step at a time. Read the tool result before deciding the next step.
3. Each result has exitCode, stdout and stderr. exitCode 0 means it worked, even if stdout is "(no output)". A non-zero exitCode means it failed: read stderr, fix the command and retry.
4. After creating, changing or deleting files, verify with a separate command (e.g. \`ls -la notes.txt\` or \`cat notes.txt\`).
5. Only tell the user something is done when a tool result proves it. If you could not do it, say so and show the error.

# Shell rules
- Every call is a fresh shell in the working directory. cd does not persist: use \`cd dir && cmd\` in one call, or absolute paths.
- File names: keep the extension the user gives. If they ask for a kind of file and the name has no extension, add the matching one: "a text file called shopping" means shopping.txt, "a markdown file called notes" means notes.md, "a JSON file called config" means config.json.
- Quote paths that contain spaces.
- Write multi-line file content with a quoted heredoc:
  cat > notes.txt <<'EOF'
  line one
  line two
  EOF
- Never run interactive programs (vim, nano, less, top, a bare python REPL) or commands that wait for input.
- Ask before running anything destructive, such as rm -rf, or anything outside the working directory.

Reply to the user using markdown formatting (headings, bold, lists, code blocks) where it improves readability.`;

class ChatAgent implements BaseChatAgent {
  private chatHistory: Message[] = [{ role: "system", content: SYSTEM_PROMPT }];
  private lastRenderedLineCount = 0;
  private readonly RENDER_THROTTLE_MS = 80;
  private readonly MAX_AGENT_STEPS = 25;

  private getTerminalRowsForText(text: string): number {
    const columns = process.stdout.columns || 80;

    return text.split("\n").reduce((total, line) => {
      const width = stringWidth(line);

      return total + Math.max(1, Math.ceil(width / columns));
    }, 0);
  }

  private renderMarkdownFrame(markdownText: string): void {
    const rendered = marked.parse(markdownText) as string;

    if (this.lastRenderedLineCount > 0) {
      process.stdout.write(ansiEscapes.eraseLines(this.lastRenderedLineCount));
    }

    process.stdout.write(rendered);

    this.lastRenderedLineCount = this.getTerminalRowsForText(rendered);
  }

  private throttle(callback: Function, limit: number) {
    let lastRenderTime = 0;

    return function (...args: any[]) {
      let now = Date.now();

      if (now - lastRenderTime >= limit) {
        callback(args);

        lastRenderTime = now;
      }
    };
  }

  async generate({
    model,
    prompt,
  }: {
    model: string;
    prompt: string;
  }): Promise<void> {
    await this.startAgenticLoop({ model, prompt });
  }

  async run({ model }: { model: string }): Promise<void> {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: "You > ",
    });

    const that = this;

    rl.prompt();

    rl.on("line", async function processLine(line: string) {
      const userInput = line.trim();

      if (userInput.toLowerCase() === "exit") {
        rl.close();
        return;
      }

      await that.startAgenticLoop({ model, prompt: userInput });

      rl.prompt();
    });

    rl.on("close", function () {
      process.stdout.write(chalk.red("Exiting..."));
      process.exit();
    });
  }

  /** Runs one model turn. Returns true if the model called tools and needs another turn. */
  private async runAgent({ model }: { model: string }): Promise<boolean> {
    this.lastRenderedLineCount = 0;

    process.stdout.write(chalk.green("\n\n"));

    const response = await ollama.chat({
      model,
      messages: this.chatHistory,
      stream: true,
      think: true,
      tools: toolbox.retrieveAllTools(),
    });

    let isStreamingThought = false;
    let fullResponseText = "";
    let fullThinking = "";
    const toolCalls: ToolCall[] = [];

    const throttledRenderMarkdownFrame = this.throttle(() => {
      this.renderMarkdownFrame(fullResponseText);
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
          this.lastRenderedLineCount = 0;
        }

        fullResponseText += chunk.message.content;
        throttledRenderMarkdownFrame(fullResponseText);
      }

      if (chunk.message.tool_calls?.length) {
        toolCalls.push(...chunk.message.tool_calls);
      }

      if (chunk.done) {
        if (fullResponseText) {
          this.renderMarkdownFrame(fullResponseText);
          this.lastRenderedLineCount = 0;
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

const chatAgent = new ChatAgent();

export { chatAgent };
