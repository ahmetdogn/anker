#!/bin/zsh
# Loads API keys from the macOS Keychain into env vars for local runs. Usage: source scripts/env.sh
_k() { security find-generic-password -s "$1" -w 2>/dev/null; }
export NEBIUS_API_KEY="$(_k nebius-token-factory)"
export TAVILY_API_KEY="$(_k tavily-api)"
export OPENAI_API_KEY="$(_k openai-api)"
export ANTHROPIC_API_KEY="$(_k anthropic-api)"
export SUPABASE_URL="$(_k supabase-url)"
export SUPABASE_SERVICE_KEY="$(_k supabase-service-key)"
for v in NEBIUS_API_KEY TAVILY_API_KEY OPENAI_API_KEY ANTHROPIC_API_KEY SUPABASE_URL SUPABASE_SERVICE_KEY; do
  [ -n "${(P)v}" ] && echo "$v: set" || { echo "$v: missing"; unset $v; }
done
