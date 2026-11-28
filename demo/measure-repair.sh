#!/usr/bin/env bash
# The host executes the approved CLI phase. Codex explains its live output.
set -euo pipefail
case "${1-}" in
  preview) [[ $# == 1 ]]; prompt="Present the counterexample, target, exact diff and approval digest from this live preview. Ask for approval." ;;
  apply) [[ $# == 2 && $2 =~ ^[0-9a-f]{64}$ ]]; prompt="Summarize the applied repair, saved audit path and four verification outcomes from this live result." ;;
  *) echo "Use preview or apply APPROVED_DIGEST" >&2; exit 2 ;;
esac
report=$(npm run --silent repair:staging -- "$@") || { echo "$report" >&2; exit 2; }
printf '%s\n' "$report" >&2
{
  cat skills/flagsmith-targeting-check/SKILL.md
  printf '\nLive output:\n%s\n' "$report"
} | codex exec --ephemeral --ignore-user-config --sandbox read-only --json \
    "$prompt Use the supplied skill and CLI output. No further tool calls are needed."
