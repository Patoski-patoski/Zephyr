import { z } from "zod";
import { BadRequestError } from "@zephyr/core";

export function handleZodError(error: unknown, next: (error: Error) => void): boolean {
  if (error instanceof z.ZodError) {
    next(new BadRequestError(error.issues.map((e) => e.message).join(", ")));
    return true;
  }
  return false;
}
