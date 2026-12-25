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

export type AgentEvent =
  | { type: "turn_start"; step: number }
  | { type: "thinking"; text: string }
  | { type: "content"; text: string }
  | { type: "tool_call"; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; name: string; result: unknown; isError: boolean }
  | { type: "cut_off" }
  | { type: "step_limit_reached"; maxSteps: number }
  | {
      type: "finished";
      durationMs: number;
      usedTokenCount: number;
      contextWindowTokens: number;
    };

export type Renderer = {
  render(event: AgentEvent): void;
};

export type PermissionDecision = "allow" | "deny" | "always_allow";

export type Approver = {
  requestPermission(check: PermissionCheck): Promise<PermissionDecision>;
};
