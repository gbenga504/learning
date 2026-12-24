import { Tool as OllamaTool } from "ollama";

export type Role = "system" | "assistant" | "user" | "tool";

export interface BaseChatAgent {
  run({ model }: { model: string }): Promise<void>;
}

export type Tool = {
  Name(): string;
  Description(): string;
  Parameters(): OllamaTool["function"]["parameters"];
  Call(args: unknown): Promise<unknown>;
};

export type Renderer = {
  initialize(): void;
  renderText(text: string): void;
};
