import { z } from "zod";

/** Password sign-in. `identifier` is an email or a mobile number; parsing happens in `parseLoginIdentifier`. */
export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your email or mobile number."),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof loginSchema>;
