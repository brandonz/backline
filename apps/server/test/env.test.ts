import { describe, expect, it } from "vitest";
import { loadEnvironment } from "../src/env.js";

describe("loadEnvironment CORS_ORIGIN", () => {
  it("allows any origin in development when unset or *", () => {
    expect(loadEnvironment({}).CORS_ORIGIN).toBe(true);
    expect(loadEnvironment({ CORS_ORIGIN: "*" }).CORS_ORIGIN).toBe(true);
  });

  it("parses a comma-separated allowlist", () => {
    expect(
      loadEnvironment({
        NODE_ENV: "production",
        CORS_ORIGIN: "https://play.example.com, http://localhost:8081"
      }).CORS_ORIGIN
    ).toEqual(["https://play.example.com", "http://localhost:8081"]);
  });

  it("requires an explicit allowlist in production", () => {
    expect(() => loadEnvironment({ NODE_ENV: "production" })).toThrow(/required in production/);
    expect(() => loadEnvironment({ NODE_ENV: "production", CORS_ORIGIN: "*" })).toThrow(/must not be \*/);
    expect(() =>
      loadEnvironment({ NODE_ENV: "production", CORS_ORIGIN: "https://a.example.com,*" })
    ).toThrow(/must not be \*/);
  });

  it("rejects malformed origins", () => {
    expect(() => loadEnvironment({ CORS_ORIGIN: "play.example.com" })).toThrow(/invalid origin/);
    expect(() => loadEnvironment({ CORS_ORIGIN: "https://play.example.com/" })).toThrow(/invalid origin/);
    expect(() => loadEnvironment({ CORS_ORIGIN: " , " })).toThrow(/at least one origin/);
  });
});
