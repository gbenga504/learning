import { chatAgent } from "./utils/chat-agent";

const BASE_MODEL = "gpt-oss:20b";

async function main() {
  chatAgent.run({
    model: BASE_MODEL,
  });
}

main();
