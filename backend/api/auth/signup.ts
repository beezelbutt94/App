/** POST /api/auth/signup — public; creates a confirmed account (see src/signup.ts). The app then signs in. */
import { z } from "zod";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { checkSignupRate, clientAddress, createAccount, isStrongPassword } from "../../src/signup.js";

const Body = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().max(72),
  locale: z.enum(["bg", "en"]).default("bg"),
  terms_version: z.string().max(40).optional(),
});

export const POST = handle(async (request) => {
  const body = await readJson(request, Body);
  if (!isStrongPassword(body.password)) {
    throw new HttpError(422, "weak_password", "Use 8+ characters with lower and upper case letters, a digit and a symbol.");
  }
  await checkSignupRate(clientAddress(request));
  const outcome = await createAccount({ email: body.email, password: body.password, locale: body.locale, termsVersion: body.terms_version });
  return json({ ok: true, outcome }, 201);
});
