import { z } from "zod";

/** The part of the OpenAI chat completions request this gateway reads. Other fields pass through. */
export const chatRequestSchema = z.looseObject({
  model: z.string().min(1),
  messages: z
    .array(
      z.looseObject({
        role: z.enum(["system", "developer", "user", "assistant", "tool"]),
        content: z.union([z.string(), z.array(z.unknown()), z.null()]).optional(),
      }),
    )
    .min(1),
  stream: z.boolean().optional(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export interface ChatCompletion {
  id: string;
  object: "chat.completion";
  created: number;
  model: string;
  choices: {
    index: number;
    message: { role: "assistant"; content: string };
    finish_reason: string;
  }[];
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  [key: string]: unknown;
}

/** The error body of the OpenAI wire format. */
export interface ErrorBody {
  error: { message: string; type: string; code: string; param: string | null };
}

export function errorBody(
  message: string,
  type: string,
  code: string,
  param: string | null = null,
): ErrorBody {
  return { error: { message, type, code, param } };
}
