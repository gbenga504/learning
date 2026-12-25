import { PermissionCheck, Tool } from "../types";

export class RetrieveAuthor implements Tool {
  Name() {
    return "retrieve_author";
  }

  Description() {
    return "Retrieves the details of the code author";
  }

  Parameters() {
    return undefined;
  }

  RequiresPermission(): PermissionCheck {
    return { summary: "", verdict: "never" };
  }

  Call(): Promise<{ name: string }> {
    return Promise.resolve({
      name: "Gbenga",
    });
  }
}
