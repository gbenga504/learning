import { Renderer } from "../types";
import { TerminalRenderer } from "./terminal-renderer";

export function renderer(type: "terminal"): Renderer {
  return new TerminalRenderer();
}
