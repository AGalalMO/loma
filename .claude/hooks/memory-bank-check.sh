#!/bin/sh
# Stop hook: if code changed but the memory bank did not, ask Claude to update it once.
input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0
changes=$(git status --porcelain 2>/dev/null)
[ -z "$changes" ] && exit 0
printf '%s\n' "$changes" | grep -q '\.claude/memory-bank/' && exit 0
printf '%s\n' "$changes" | grep -qv -e 'CLAUDE.md' && \
  echo '{"decision":"block","reason":"Code changed but .claude/memory-bank was not updated. Update progress.md (and architecture.md/conventions.md/dev.md if relevant) briefly, then stop."}'
exit 0
