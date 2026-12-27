import path from "node:path"

const PREFERRED_TEMP_DIR_TEXT =
  /^Prefer ([^\n]+?) over generic system temporary directories such as \/tmp; it is pre-created and approved for external access\.$/
const PREFERRED_TEMP_DIR_TEXT_GLOBAL =
  /Prefer ([^\n]+?) over generic system temporary directories such as \/tmp; it is pre-created and approved for external access\./g

export interface SystemPartLike {
  readonly type: string
  readonly text: string
  readonly metadata?: Record<string, unknown>
}

export interface SessionRequestLike {
  readonly sessionID: string
  system: Array<SystemPartLike>
}

export function preferredTempDirText(directory: string) {
  return `Prefer ${directory} over generic system temporary directories such as /tmp; it is pre-created and approved for external access.`
}

export function parsePreferredTempDir(text: string) {
  return PREFERRED_TEMP_DIR_TEXT.exec(text)?.[1]
}

/**
 * Derives the session directory from the default temp directory. The result is idempotent so
 * running it on an already-rebased directory does not append the session ID twice.
 */
export function sessionTempDirectory(defaultDirectory: string, sessionID: string) {
  const segment = encodeURIComponent(sessionID)
  if (segment.length === 0 || segment === "." || segment === "..") {
    throw new Error(`Cannot use session ID ${JSON.stringify(sessionID)} as a temporary directory name`)
  }
  if (path.basename(defaultDirectory) === segment) return defaultDirectory
  return path.join(defaultDirectory, segment)
}

function instructionEntries(metadata: Record<string, unknown> | undefined) {
  const experimental = metadata?.experimental
  if (typeof experimental !== "object" || experimental === null) return []
  const instructions = (experimental as Record<string, unknown>).instructions
  if (!Array.isArray(instructions)) return []
  return instructions.filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
}

function withInstructionEntries(metadata: Record<string, unknown>, entries: ReadonlyArray<Record<string, unknown>>) {
  const experimental = metadata.experimental
  if (typeof experimental !== "object" || experimental === null) return metadata
  return {
    ...metadata,
    experimental: {
      ...(experimental as Record<string, unknown>),
      instructions: entries,
    },
  }
}

/**
 * Rewrites the `core/temp-dir` instruction in a session request so the model is told to prefer
 * `<default temp directory>/<sessionID>`. Returns that directory when the instruction was found.
 */
export function rebaseTempDirectory(event: SessionRequestLike): string | undefined {
  let directory: string | undefined

  for (let index = 0; index < event.system.length; index++) {
    const part = event.system[index]
    if (!part) continue

    const entries = instructionEntries(part.metadata)
    const replacements = new Map<string, string>()
    let metadataChanged = false

    const nextEntries = entries.map((entry) => {
      if (entry.key !== "core/temp-dir" || typeof entry.text !== "string") return entry
      const defaultDirectory = parsePreferredTempDir(entry.text)
      if (!defaultDirectory) return entry

      const target = sessionTempDirectory(defaultDirectory, event.sessionID)
      const nextText = preferredTempDirText(target)
      directory = target
      metadataChanged = true
      replacements.set(entry.text, nextText)
      return { ...entry, text: nextText }
    })

    let text = part.text
    let replaced = false
    for (const [from, to] of replacements) {
      if (!text.includes(from)) continue
      text = text.replace(from, to)
      replaced = true
    }

    if (!replaced) {
      text = text.replace(PREFERRED_TEMP_DIR_TEXT_GLOBAL, (_match, defaultDirectory: string) => {
        const target = sessionTempDirectory(defaultDirectory, event.sessionID)
        directory = target
        return preferredTempDirText(target)
      })
    }

    const nextMetadata = metadataChanged ? withInstructionEntries(part.metadata!, nextEntries) : part.metadata
    if (text === part.text && nextMetadata === part.metadata) continue
    event.system[index] = { ...part, text, metadata: nextMetadata }
  }

  return directory
}
