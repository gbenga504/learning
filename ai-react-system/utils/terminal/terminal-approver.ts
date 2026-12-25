import type { Interface } from "node:readline/promises";
import type { Approver, PermissionCheck, PermissionDecision } from "../types";

export class TerminalApprover implements Approver {
  constructor(private readonly rl: Interface) {}

  async requestPermission({
    summary,
  }: PermissionCheck): Promise<PermissionDecision> {
    const answer = await this.rl.question(
      `\nAre you sure you want to run this command (${summary}). Type 'y' for YES, 'n' for No and 'a' for always allow\n`,
    );

    switch (answer.trim().toLowerCase()) {
      case "y":
        return "allow";
      case "a":
        return "always_allow";
      default:
        return "deny";
    }
  }
}
