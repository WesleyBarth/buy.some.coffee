#!/usr/bin/env bash
set -euo pipefail

if [[ "${CF_PAGES_BRANCH:-}" == main ]]; then
  : "${VITE_SUPABASE_URL:?Missing production Supabase URL}"
  : "${VITE_SUPABASE_ANON_KEY:?Missing production Supabase anonymous key}"
else
  export VITE_SUPABASE_URL='' VITE_SUPABASE_ANON_KEY=''
fi

: "${HYPERVIEW_DEPLOY_KEY:?Missing read-only Hyperview deploy key}"
umask 077
ssh_dir=$(mktemp -d)
trap 'rm -rf "$ssh_dir"' EXIT
printf '%s\n' "$HYPERVIEW_DEPLOY_KEY" > "$ssh_dir/key"
unset HYPERVIEW_DEPLOY_KEY
# https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints
echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > "$ssh_dir/known_hosts"
export GIT_SSH_COMMAND="ssh -i $ssh_dir/key -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$ssh_dir/known_hosts"
npm ci
rm -rf "$ssh_dir"
trap - EXIT
unset GIT_SSH_COMMAND

npm run lint
npm run build
