import { ChatAgent } from "./utils/chat-agent";
import { renderer } from "./utils/renderer/renderer";

const BASE_MODEL = "gpt-oss:20b";

async function main() {
  const chatAgent = new ChatAgent(renderer("terminal"));

  chatAgent.run({
    model: BASE_MODEL,
  });
}

main();
