import z from "zod";
import { Tool } from "../types";

export class Calculator implements Tool {
  Name() {
    return "calculator";
  }

  Description() {
    return "Solves mathematical and arithmetic expressions.";
  }

  Parameters() {
    return {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description:
            "The math string to evaluate. It must be a javascript math expression e.g 22 * 2",
        },
      },
      required: ["expression"],
    };
  }

  Call(args: unknown): Promise<number> {
    const validator = z.object({
      expression: z.string(),
    });

    const { expression } = validator.parse(args);

    return new Function(`return (${expression})`)();
  }
}
