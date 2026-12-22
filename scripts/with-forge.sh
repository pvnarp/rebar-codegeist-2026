#!/usr/bin/env bash
# Runs a command with Forge credentials typed at a prompt. They live only
# in that command's environment and are gone when it exits.
# Usage: with-forge [command...]   (starts a shell when no command is given)
set -euo pipefail

if [ ! -t 0 ]; then
  echo "with-forge needs a terminal to ask for the Forge credentials." >&2
  exit 1
fi

read -r -p "Atlassian email: " FORGE_EMAIL
read -r -s -p "Forge API token (hidden): " FORGE_API_TOKEN
echo >&2

if [ -z "$FORGE_EMAIL" ] || [ -z "$FORGE_API_TOKEN" ]; then
  echo "Both the email and the token are needed." >&2
  exit 1
fi
export FORGE_EMAIL FORGE_API_TOKEN

if [ "$#" -eq 0 ]; then
  set -- bash
fi
exec "$@"
