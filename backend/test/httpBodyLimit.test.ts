import { describe, expect, it } from "vitest";
import { z } from "zod";
import { HttpError, MAX_JSON_BODY_BYTES, readJson } from "../src/http.js";

const schema = z.object({ name: z.string().min(1) });
const req = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request("https://api.koshiyam.app/api/example", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body,
  });

describe("bounded JSON API input", () => {
  it("accepts ordinary validated JSON", async () => {
    await expect(readJson(req(JSON.stringify({ name: "КоШиЯм" })), schema)).resolves.toEqual({ name: "КоШиЯм" });
  });

  it("rejects invalid JSON without exposing its input", async () => {
    await expect(readJson(req("{broken"), schema)).rejects.toMatchObject({
      status: 400, code: "invalid_json",
    });
  });

  it("rejects schema violations with a structured request error", async () => {
    await expect(readJson(req("{}"), schema)).rejects.toMatchObject({
      status: 400, code: "invalid_request",
    });
  });

  it("rejects an oversized request with and without a declared content length", async () => {
    const huge = JSON.stringify({ name: "x".repeat(MAX_JSON_BODY_BYTES) });
    for (const headers of [{}, { "content-length": String(MAX_JSON_BODY_BYTES + 1000) }] as Record<string, string>[]) {
      await expect(readJson(req(huge, headers), schema)).rejects.toMatchObject({
        status: 413, code: "payload_too_large",
      });
    }
  });

  it("checks actual streamed bytes rather than trusting a small content-length", async () => {
    const huge = JSON.stringify({ name: "x".repeat(MAX_JSON_BODY_BYTES) });
    await expect(readJson(req(huge, { "content-length": "5" }), schema)).rejects.toMatchObject({
      status: 413, code: "payload_too_large",
    });
  });

  it("supports chunked multibyte UTF-8 content", async () => {
    const input = new TextEncoder().encode(JSON.stringify({ name: "КоШиЯм" }));
    const chunks = [input.slice(0, 12), input.slice(12, 13), input.slice(13)];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of chunks) controller.enqueue(part);
        controller.close();
      },
    });
    const request = new Request("https://api.koshiyam.app/api/example", {
      method: "POST", body: stream, duplex: "half",
    } as RequestInit & { duplex: "half" });
    await expect(readJson(request, schema)).resolves.toEqual({ name: "КоШиЯм" });
  });

  it("retains the HttpError type for client-facing limits", async () => {
    try {
      await readJson(req("x".repeat(MAX_JSON_BODY_BYTES + 1)), schema);
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(413);
    }
  });
});
