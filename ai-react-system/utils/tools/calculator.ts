import z from "zod";
import { PermissionCheck, Tool } from "../types";

function validateArgs(args: unknown) {
  return z
    .object({
      expression: z.string(),
    })
    .parse(args);
}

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

  RequiresPermission(args: unknown): PermissionCheck {
    const { expression } = validateArgs(args);

    return { summary: expression, verdict: "always" };
  }

  Call(args: unknown): Promise<number> {
    const { expression } = validateArgs(args);

    // TODO: This is very harmful code because someone could trick the model
    // to run arbituary JS code and since requires permission is set to "never"
    // it will run it. We should instead use a simple math library for this
    // We will fix this later
    return new Function(`return (${expression})`)();
  }
}
