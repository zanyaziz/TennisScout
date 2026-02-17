import { describe, it, expect } from "vitest";
import { flipName, formatName } from "../../src/utils/nameFormatter.js";

describe("flipName", () => {
  it("flips 'Last First' to 'First Last'", () => {
    expect(flipName("Abulhosn Mak")).toBe("Mak Abulhosn");
  });

  it("flips 'Last, First' (comma-separated) to 'First Last'", () => {
    expect(flipName("Abulhosn, Mak")).toBe("Mak Abulhosn");
  });

  it("handles three-part names by moving first token to end", () => {
    expect(flipName("Ahn Hyoung Jun")).toBe("Hyoung Jun Ahn");
  });

  it("returns single-word names unchanged", () => {
    expect(flipName("Madonna")).toBe("Madonna");
  });

  it("handles null/undefined gracefully", () => {
    expect(flipName(null)).toBeNull();
    expect(flipName(undefined)).toBeUndefined();
  });
});

describe("formatName", () => {
  it("returns name as-is for first-last format", () => {
    expect(formatName("Mak Abulhosn", "first-last")).toBe("Mak Abulhosn");
  });

  it("converts to last-first format with comma", () => {
    expect(formatName("Mak Abulhosn", "last-first")).toBe("Abulhosn, Mak");
  });

  it("handles names with middle parts", () => {
    expect(formatName("Mary Jane Watson", "last-first")).toBe("Watson, Mary Jane");
  });

  it("returns single-word names unchanged for last-first", () => {
    expect(formatName("Madonna", "last-first")).toBe("Madonna");
  });

  it("does not double-flip names already in last-first format", () => {
    expect(formatName("Abulhosn, Mak", "last-first")).toBe("Abulhosn, Mak");
  });

  it("handles null/undefined name gracefully", () => {
    expect(formatName(null, "last-first")).toBeNull();
    expect(formatName(undefined, "last-first")).toBeUndefined();
  });
});
