import { z } from "zod";
import { BadRequestError } from "./ApiError";

export function handleZodError(error: unknown, next: Function) {
    if (error instanceof z.ZodError) {
      return next(
        new BadRequestError(error.issues.map(e => e.message).join(", "))
      );
    }
  }
  