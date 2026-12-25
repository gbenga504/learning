import { Tool as OllamaTool } from "ollama";

export type Role = "system" | "assistant" | "user" | "tool";

export interface BaseChatAgent {
  startAgenticLoop({
    model,
    prompt,
  }: {
    model: string;
    prompt: string;
  }): Promise<void>;
}

export type PermissionCheck = {
  summary: string;
  verdict: "always" | "never";
};

export type Tool = {
  Name(): string;
  Description(): string;
  Parameters(): OllamaTool["function"]["parameters"];
  Call(args: unknown): Promise<unknown>;
  RequiresPermission(args: unknown): PermissionCheck;
};

export type Renderer = {
  initialize(): void;
  renderText(text: string): void;
};

export type PermissionDecision = "allow" | "deny" | "always_allow";

export type Approver = {
  requestPermission(check: PermissionCheck): Promise<PermissionDecision>;
};
