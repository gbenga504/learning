import readline from "node:readline/promises";
import { ChatAgent } from "./utils/chat-agent";
import { renderer } from "./utils/renderer/renderer";
import { TerminalApp } from "./utils/terminal/terminal-app";
import { TerminalApprover } from "./utils/terminal/terminal-approver";
import { Toolbox } from "./utils/tools/tool-box";

const BASE_MODEL = "gpt-oss:20b";

function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "You > ",
  });

  const toolbox = new Toolbox(new TerminalApprover(rl));
  const chatAgent = new ChatAgent(renderer("terminal"), toolbox);

  new TerminalApp(rl, chatAgent, BASE_MODEL).start();
}

main();
