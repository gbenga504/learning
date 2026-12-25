import chalk from "chalk";
import type { Interface } from "node:readline/promises";
import type { BaseChatAgent } from "../types";

export class TerminalApp {
  private isBusy = false;

  constructor(
    private readonly rl: Interface,
    private readonly agent: BaseChatAgent,
    private readonly model: string,
  ) {}

  start(): void {
    this.rl.on("line", (line) => this.handleLine(line));

    this.rl.on("close", () => {
      process.stdout.write(chalk.red("Exiting...\n"));
      process.exit();
    });

    this.rl.prompt();
  }

  private async handleLine(line: string): Promise<void> {
    // Answers to permission questions never reach here: rl.question takes them first.
    if (this.isBusy) {
      process.stdout.write(
        chalk.yellow("\n(Still working. Wait for the current answer.)\n"),
      );
      return;
    }

    const userInput = line.trim();

    if (!userInput) {
      this.rl.prompt();
      return;
    }

    if (userInput.toLowerCase() === "exit") {
      this.rl.close();
      return;
    }

    this.isBusy = true;

    try {
      await this.agent.startAgenticLoop({
        model: this.model,
        prompt: userInput,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      process.stdout.write(chalk.red(`\n🔴 ${message}\n`));
    } finally {
      this.isBusy = false;
      this.rl.prompt();
    }
  }
}
