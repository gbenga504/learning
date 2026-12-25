import ollama, { type Message, type ToolCall } from "ollama";
import type { BaseChatAgent, Renderer } from "./types";
import type { Toolbox } from "./tools/tool-box";
import { SYSTEM_PROMPT } from "./prompt";

const CONTEXT_WINDOW_TOKENS = 32_768;

export class ChatAgent implements BaseChatAgent {
  private chatHistory: Message[] = [{ role: "system", content: SYSTEM_PROMPT }];
  private readonly MAX_AGENT_STEPS = 25;
  private usedTokenCount = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly toolbox: Toolbox,
  ) {}

  private async runAgent({
    model,
    step,
  }: {
    model: string;
    step: number;
  }): Promise<boolean> {
    this.renderer.render({ type: "turn_start", step });

    const response = await ollama.chat({
      model,
      messages: this.chatHistory,
      stream: true,
      think: true,
      tools: this.toolbox.retrieveAllTools(),
      options: {
        num_ctx: CONTEXT_WINDOW_TOKENS,
      },
    });

    let fullResponseText = "";
    let fullThinking = "";
    let wasCutOff = false;
    const toolCalls: ToolCall[] = [];

    for await (const chunk of response) {
      if (chunk.message.thinking) {
        fullThinking += chunk.message.thinking;
        this.renderer.render({
          type: "thinking",
          text: chunk.message.thinking,
        });
      }

      if (chunk.message.content) {
        fullResponseText += chunk.message.content;
        this.renderer.render({ type: "content", text: chunk.message.content });
      }

      if (chunk.message.tool_calls?.length) {
        toolCalls.push(...chunk.message.tool_calls);
      }

      if (chunk.done) {
        this.usedTokenCount = chunk.prompt_eval_count;
      }

      if (chunk.done && chunk.done_reason === "length") {
        wasCutOff = true;
      }
    }

    if (wasCutOff) {
      this.renderer.render({ type: "cut_off" });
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

    this.renderer.render({ type: "tool_call", name, args });

    const result = await this.toolbox.execute(toolCall);
    const isError =
      typeof result === "object" && result !== null && "error" in result;

    this.renderer.render({ type: "tool_result", name, result, isError });

    return result;
  }

  async startAgenticLoop({ model, prompt }: { model: string; prompt: string }) {
    this.chatHistory.push({ role: "user", content: prompt });

    const startedAtMs = performance.now();

    try {
      for (let step = 0; step < this.MAX_AGENT_STEPS; step++) {
        const needsAnotherTurn = await this.runAgent({ model, step });

        if (!needsAnotherTurn) {
          return;
        }
      }

      this.renderer.render({
        type: "step_limit_reached",
        maxSteps: this.MAX_AGENT_STEPS,
      });
    } finally {
      this.renderer.render({
        type: "finished",
        durationMs: performance.now() - startedAtMs,
        usedTokenCount: this.usedTokenCount,
        contextWindowTokens: CONTEXT_WINDOW_TOKENS,
      });
    }
  }
}
