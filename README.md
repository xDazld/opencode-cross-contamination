# session-temp-dir

OpenCode plugin that rewrites the built-in `core/temp-dir` instruction for each session.

The default instruction points at OpenCode's server-wide temporary directory, for example:

```text
Prefer /tmp/opencode over generic system temporary directories such as /tmp; it is pre-created and approved for external access.
```

For a session such as `ses_d4780b85effeyIeQhMz2jLk8mN`, the plugin changes it to:

```text
Prefer /tmp/opencode/ses_d4780b85effeyIeQhMz2jLk8mN over generic system temporary directories such as /tmp; it is pre-created and approved for external access.
```

The session subdirectory is created before the model request runs.

## Behavior

- Hooks `context`, `compaction`, `generate`, and `title` so every request that carries OpenCode's
  system instructions gets the session-specific path.
- Finds the existing `core/temp-dir` entry through
  `metadata.experimental.instructions` and replaces its text in the joined system part. If the
  metadata is unavailable, it falls back to matching the instruction text directly.
- Keeps the default temporary directory as the parent, so it follows `$TMPDIR`/`/tmp/opencode`
  rather than hardcoding `/tmp/opencode`.
- Updates the instruction metadata copy as well as the system text, so providers that read the
  keyed instruction entries see the same path as providers that read the joined text.
- Uses `encodeURIComponent(sessionID)` as the directory segment and rejects empty, `.`, and `..`
  segments.
- Only changes the instruction the model sees for the request. OpenCode's internal
  `Global.Path.tmp` remains the server-wide temporary directory.

## Loading

This directory is the plugin directory. Add it to `plugins` in `opencode.json(c)`, for example:

```jsonc
{
  "plugins": ["/home/dazld/Projects/opencode-cross-contamination"]
}
```

From Git, add the repository with OpenCode's plugin command:

```sh
opencode plugin add github:your-user/opencode-cross-contamination
```

Or copy the directory under a project's `.opencode/plugins/` directory, where OpenCode discovers
it automatically.

## Development

This package uses Bun:

```sh
bun install
bun test
```
