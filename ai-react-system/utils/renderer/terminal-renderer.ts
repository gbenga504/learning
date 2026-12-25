import chalk from "chalk";
import stringWidth from "string-width";
import ansiEscapes from "ansi-escapes";
import { marked } from "marked";
import { markedTerminal } from "marked-terminal";
import { AgentEvent, Renderer } from "../types";
import { throttle } from "../functional";

marked.use(markedTerminal() as any);

const RENDER_THROTTLE_MS = 80;
const TOOL_RESULT_PREVIEW_CHARS = 300;

export class TerminalRenderer implements Renderer {
  private markdownBuffer = "";
  private lastRenderedLineCount = 0;
  private isThinking = false;
  private readonly throttledRenderMarkdown = throttle(
    () => this.renderMarkdownFrame(),
    RENDER_THROTTLE_MS,
  );

  render(event: AgentEvent): void {
    if (event.type !== "content") {
      this.finishMarkdown();
    }

    switch (event.type) {
      case "turn_start":
        process.stdout.write("\n\n");
        break;

      case "thinking":
        this.isThinking = true;
        process.stdout.write(chalk.gray(event.text));
        break;

      case "content":
        if (this.isThinking) {
          this.isThinking = false;
          process.stdout.write("\n");
        }

        this.markdownBuffer += event.text;
        this.throttledRenderMarkdown();
        break;

      case "tool_call":
        process.stdout.write(
          chalk.cyan(`\n🔧 ${event.name} ${JSON.stringify(event.args)}`),
        );
        break;

      case "tool_result": {
        const preview = JSON.stringify(event.result).slice(
          0,
          TOOL_RESULT_PREVIEW_CHARS,
        );

        process.stdout.write(
          event.isError ? chalk.red(`🔴 ${preview}`) : chalk.gray(preview),
        );
        break;
      }

      case "cut_off":
        process.stdout.write(
          chalk.red("\n🔴 LLM stopped due to context length"),
        );
        break;

      case "step_limit_reached":
        process.stdout.write(
          chalk.yellow(
            `\nStopped after ${event.maxSteps} steps without a final answer.\n`,
          ),
        );
        break;

      case "finished": {
        const percentageCtxUsed = Math.round(
          (event.usedTokenCount / event.contextWindowTokens) * 100,
        );

        process.stdout.write(
          chalk.gray(
            `\n❄️  Crunched for ${Math.round(event.durationMs / 1_000)}s and used ${event.usedTokenCount} / ${event.contextWindowTokens} (${percentageCtxUsed}%) context`,
          ),
        );
        break;
      }

      default:
        // Fails to compile if a new AgentEvent type is added but not handled here.
        event satisfies never;
    }
  }

  // The markdown frame is redrawn by erasing the lines it last took up, so it must be
  // drawn in full and forgotten before anything else is printed below it.
  private finishMarkdown(): void {
    if (this.markdownBuffer) {
      this.renderMarkdownFrame();
    }

    this.markdownBuffer = "";
    this.lastRenderedLineCount = 0;
    this.isThinking = false;
  }

  private renderMarkdownFrame(): void {
    const rendered = marked.parse(this.markdownBuffer) as string;

    if (this.lastRenderedLineCount > 0) {
      process.stdout.write(ansiEscapes.eraseLines(this.lastRenderedLineCount));
    }

    process.stdout.write(rendered);

    this.lastRenderedLineCount = this.getTerminalRowsForText(rendered);
  }

  private getTerminalRowsForText(text: string): number {
    const columns = process.stdout.columns || 80;

    return text.split("\n").reduce((total, line) => {
      const width = stringWidth(line);

      return total + Math.max(1, Math.ceil(width / columns));
    }, 0);
  }
}
