import { describe, expect, it } from "vite-plus/test";

import { rankTools, resolveToolName, suggestToolNames } from "./toolSearchRanking.ts";

const tools = [
  { name: "t3_thread_search", description: "Search the text of past threads." },
  { name: "t3_thread_launch", description: "Start a new thread in a project." },
  { name: "pull_request_create", description: "Open a pull request for the current branch." },
  { name: "pull_request_merge", description: "Merge a pull request." },
  { name: "preview_open", description: "Open a page in the preview browser." },
  { name: "device_screenshot", description: "Capture the screen of a device." },
  { name: "schedule_task", description: "Run a prompt later or on a repeating schedule." },
  { name: "t3_theme_set", description: "Change the colors of the app." },
];
const names = (query: string) => rankTools(tools, query).map((tool) => tool.name);

describe("rankTools", () => {
  it.each([
    ["create a pull request", "pull_request_create"],
    ["open a PR", "pull_request_create"],
    ["take a screenshot of the phone", "device_screenshot"],
    ["remind me tomorrow", "schedule_task"],
    ["serach threads", "t3_thread_search"],
    ["t3_theme_set", "t3_theme_set"],
  ])("puts the right tool first for %j", (query, expected) => {
    expect(names(query)[0]).toBe(expected);
  });

  it("does not match filler words inside other words", () => {
    expect(names("how do I set the theme")).toEqual(["t3_theme_set"]);
  });

  it("returns nothing for a query no tool answers", () => {
    expect(names("kubernetes")).toEqual([]);
  });
});

describe("a call that misses", () => {
  const isRegistered = (name: string) => tools.some((tool) => tool.name === name);

  it("finds the registered name behind a harness prefix", () => {
    expect(resolveToolName("mcp__t3-code__preview_open", isRegistered)).toBe("preview_open");
    expect(resolveToolName("mcp__github__create_issue", isRegistered)).toBe(
      "mcp__github__create_issue",
    );
  });

  it("suggests the closest names", () => {
    expect(suggestToolNames(tools, "create_pull_request")[0]).toBe("pull_request_create");
    expect(suggestToolNames(tools, "zzz")).toEqual([]);
  });
});
