import { describe, expect, mock, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  parsePreferredTempDir,
  preferredTempDirText,
  rebaseTempDirectory,
  sessionTempDirectory,
} from "./instruction.ts"

const defaultText = preferredTempDirText("/tmp/opencode")

function request(sessionID: string, tempText = defaultText, withMetadata = true) {
  const instructions = [
    { key: "core/date", text: "Today's date: Sun Dec 27 2026" },
    { key: "core/temp-dir", text: tempText },
  ]
  return {
    sessionID,
    system: [
      { type: "text", text: "You are OpenCode." },
      {
        type: "text",
        text: `Today's date: Sun Dec 27 2026\n\n${tempText}`,
        ...(withMetadata ? { metadata: { experimental: { instructions } } } : {}),
      },
    ],
  }
}

describe("session-temp-dir instruction rebasing", () => {
  test("parses and derives session directories", () => {
    expect(parsePreferredTempDir(defaultText)).toBe("/tmp/opencode")
    expect(sessionTempDirectory("/tmp/opencode", "ses_abc")).toBe("/tmp/opencode/ses_abc")
    expect(sessionTempDirectory("/tmp/opencode/ses_abc", "ses_abc")).toBe("/tmp/opencode/ses_abc")
  })

  test("rewrites the system part and metadata for the session", () => {
    const event = request("ses_abc")
    expect(rebaseTempDirectory(event)).toBe("/tmp/opencode/ses_abc")
    expect(event.system[1]?.text).toBe(
      `Today's date: Sun Dec 27 2026\n\nPrefer /tmp/opencode/ses_abc over generic system temporary directories such as /tmp; it is pre-created and approved for external access.`,
    )
    const metadata = event.system[1]?.metadata as any
    expect(metadata.experimental.instructions[1].text).toBe(
      "Prefer /tmp/opencode/ses_abc over generic system temporary directories such as /tmp; it is pre-created and approved for external access.",
    )
    expect(metadata.experimental.instructions[0]).toEqual({
      key: "core/date",
      text: "Today's date: Sun Dec 27 2026",
    })
  })

  test("isolates sessions by session ID", () => {
    const a = request("ses_one")
    const b = request("ses_two")
    rebaseTempDirectory(a)
    rebaseTempDirectory(b)
    expect(a.system[1]?.text).toContain("/tmp/opencode/ses_one")
    expect(b.system[1]?.text).toContain("/tmp/opencode/ses_two")
    expect(a.system[1]?.text).not.toContain("/tmp/opencode/ses_two")
  })

  test("falls back to matching instruction text without metadata", () => {
    const event = request("ses_abc", defaultText, false)
    expect(rebaseTempDirectory(event)).toBe("/tmp/opencode/ses_abc")
    expect(event.system[1]?.text).toContain("Prefer /tmp/opencode/ses_abc over generic system temporary directories")
  })

  test("is idempotent", () => {
    const event = request("ses_abc")
    rebaseTempDirectory(event)
    const once = event.system[1]?.text
    rebaseTempDirectory(event)
    expect(event.system[1]?.text).toBe(once)
  })

  test("leaves requests without the temp-dir instruction alone", () => {
    const event = request("ses_abc")
    event.system = [{ type: "text", text: "No temp instruction here" }]
    expect(rebaseTempDirectory(event)).toBeUndefined()
    expect(event.system[0]?.text).toBe("No temp instruction here")
  })

  test("plugin registers hooks and creates the session directory", async () => {
    mock.module("@opencode/plugin", () => ({ Plugin: { define: (plugin: unknown) => plugin } }))
    const plugin = (await import("./index.ts")).default as any
    expect(plugin.id).toBe("session-temp-dir")

    const hooks = new Map<string, (event: any) => Promise<void>>()
    await plugin.setup({
      session: {
        hook: async (name: string, callback: (event: any) => Promise<void>) => {
          hooks.set(name, callback)
        },
      },
    })
    expect([...hooks.keys()].sort()).toEqual(["compaction", "context", "generate", "title"])

    const root = await mkdtemp(path.join(os.tmpdir(), "opencode-session-temp-dir-test-"))
    try {
      const event = request("ses_abc", preferredTempDirText(root))
      await hooks.get("context")!(event)
      const target = path.join(root, "ses_abc")
      expect(event.system[1]?.text).toContain(`Prefer ${target} over`)
      expect(existsSync(target)).toBe(true)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
