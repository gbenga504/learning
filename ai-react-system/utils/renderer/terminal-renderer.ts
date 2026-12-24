import stringWidth from "string-width";
import ansiEscapes from "ansi-escapes";
import { marked } from "marked";
import { markedTerminal } from "marked-terminal";
import { Renderer } from "../types";

marked.use(markedTerminal() as any);

export class TerminalRenderer implements Renderer {
  private lastRenderedLineCount = 0;

  initialize(): void {
    this.lastRenderedLineCount = 0;
  }

  private getTerminalRowsForText(text: string): number {
    const columns = process.stdout.columns || 80;

    return text.split("\n").reduce((total, line) => {
      const width = stringWidth(line);

      return total + Math.max(1, Math.ceil(width / columns));
    }, 0);
  }

  renderText(markdownText: string): void {
    const rendered = marked.parse(markdownText) as string;

    if (this.lastRenderedLineCount > 0) {
      process.stdout.write(ansiEscapes.eraseLines(this.lastRenderedLineCount));
    }

    process.stdout.write(rendered);

    this.lastRenderedLineCount = this.getTerminalRowsForText(rendered);
  }
}
