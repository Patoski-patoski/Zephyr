import { z } from "zod";
import { BadRequestError } from "@zephyr/core";

export function handleZodError(error: unknown, next: (error: Error) => void) {
  if (error instanceof z.ZodError) {
    return next(new BadRequestError(error.issues.map((e) => e.message).join(", ")));
  }
}
