#!/bin/zsh
# Stores API keys in the macOS Keychain (input hidden). Enter = skip. Already stored keys are skipped.
for s in nebius-token-factory tavily-api openai-api anthropic-api supabase-url supabase-service-key; do
  if security find-generic-password -s "$s" >/dev/null 2>&1; then echo "$s: already stored"; continue; fi
  read -s "v?Paste $s (Enter = skip): "; echo
  if [ -n "$v" ]; then security add-generic-password -a "$USER" -s "$s" -w "$v" && echo "  -> saved"; fi
  unset v
done
echo "Done. Tell Claude: Key drin"
