import { mkdir } from "node:fs/promises"
import { Plugin } from "@opencode/plugin"
import { rebaseTempDirectory, type SessionRequestLike } from "./instruction.ts"

const ID = "session-temp-dir"

async function rewrite(event: SessionRequestLike) {
  const directory = rebaseTempDirectory(event)
  if (directory) await mkdir(directory, { recursive: true })
}

export default Plugin.define({
  id: ID,
  async setup(ctx) {
    await ctx.session.hook("context", rewrite)
    await ctx.session.hook("compaction", rewrite)
    await ctx.session.hook("generate", rewrite)
    await ctx.session.hook("title", rewrite)
  },
})
