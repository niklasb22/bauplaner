#!/usr/bin/env bash
# Entscheidet, welche teuren Prüfungen ein CI-Lauf braucht. Schreibt oberflaeche=… und image=… nach
# $GITHUB_OUTPUT (oder auf die Konsole).
#
#   EVENT     github.event_name
#   HEAD_REF  Branch des Pull Requests
#   BASE, HEAD  Vergleichsstände
set -euo pipefail
out=${GITHUB_OUTPUT:-/dev/stdout}
set_scope() {
  echo "oberflaeche=$1" >>"$out"
  echo "image=$2" >>"$out"
  echo "Oberflächentests: $1, Image: $2 ($3)"
}

case "$EVENT" in
  workflow_dispatch) set_scope true true "von Hand gestartet"; exit ;;
  # Auf main kommt alles über Pull Requests, die schon voll geprüft sind. Das Image prüft der Release.
  push) set_scope false false "main, im Pull Request geprüft"; exit ;;
esac
# Der Release-PR ändert nur Versionsnummern und Changelog; das prüfen die Unit-Tests.
if [[ "${HEAD_REF:-}" == release-please--* ]]; then
  set_scope false false "Release-PR"
  exit
fi

files=$(git diff --name-only "$BASE...$HEAD")
# Workflows selbst geändert: alles laufen lassen, damit sie einmal ganz durchlaufen.
if grep -qE '^\.github/' <<<"$files"; then
  set_scope true true "Workflows geändert"
  exit
fi
code=$(grep -vE '\.md$|^\.githooks/|^LICENSE$' <<<"$files" || true)
image=$(grep -E '^(Dockerfile|\.dockerignore|pnpm-lock\.yaml|pnpm-workspace\.yaml|(apps/[^/]+/|packages/[^/]+/)?package\.json|scripts/smoke\.mjs|apps/server/src/export/)' <<<"$files" || true)
set_scope "$([ -n "$code" ] && echo true || echo false)" "$([ -n "$image" ] && echo true || echo false)" \
  "$(wc -l <<<"$files") Dateien geändert"
