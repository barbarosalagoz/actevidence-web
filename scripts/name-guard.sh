#!/usr/bin/env bash
# Fails if the previous brand name appears anywhere: tracked files (including binaries),
# file and branch names, the full git history (every commit message, author field and blob
# on every ref), and any build artifact directories passed as arguments.
#
# The pattern is written as a character class so this file never matches itself.
# Usage: scripts/name-guard.sh [artifact-dir ...]
set -euo pipefail

PATTERN='cy[n]ify'

# Resolve artifact paths before changing to the repository root.
artifacts=()
for dir in "$@"; do artifacts+=("$(realpath -m "$dir")"); done
cd "$(git rev-parse --show-toplevel)"
fail=0

report() {
  echo "::error::name guard: $1"
  fail=1
}

# 1. Working tree: tracked file contents (binary files too) and paths.
if hits=$(git grep -I -l -i -E "$PATTERN" -- . 2>/dev/null) && [ -n "$hits" ]; then
  report "found in tracked text files:"; echo "$hits"
fi
if hits=$(git ls-files -z | xargs -0 grep -l -a -i -E "$PATTERN" 2>/dev/null) && [ -n "$hits" ]; then
  report "found in tracked files (binary scan):"; echo "$hits"
fi
if git ls-files | grep -i -E "$PATTERN"; then report "found in file names"; fi

# 2. Refs and history.
if git for-each-ref --format='%(refname)' | grep -i -E "$PATTERN"; then report "found in branch or tag names"; fi
if git log --all --format='%H %an %ae %cn %ce%n%B' | grep -i -E "$PATTERN"; then
  report "found in commit metadata or messages"
fi
if git log --all --name-only --format= | grep -i -E "$PATTERN"; then report "found in historical file names"; fi
if git rev-list --all --objects | cut -d' ' -f1 | git cat-file --batch 2>/dev/null | grep -a -i -c -E "$PATTERN" >/dev/null; then
  report "found in historical file contents (run: git log --all -p -i -G '$PATTERN')"
fi

# 3. Build artifacts.
for dir in "${artifacts[@]}"; do
  [ -e "$dir" ] || { report "artifact path not found: $dir"; continue; }
  if hits=$(grep -r -l -a -i -E "$PATTERN" "$dir" 2>/dev/null) && [ -n "$hits" ]; then
    report "found in build artifacts under $dir:"; echo "$hits"
  fi
done

if [ "$fail" -ne 0 ]; then exit 1; fi
echo "name guard: clean (tree, file names, refs, full history${*:+, artifacts: $*})"
