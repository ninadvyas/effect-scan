#!/usr/bin/env bash
# Create or update the single effect-scan comment on a pull request.
# Usage: comment.sh <markdown file>   env: GH_TOKEN, REPO (owner/name), PR (number)
set -euo pipefail
file=$1
marker="<!-- effect-scan -->"
[ -f "$file" ] || { echo "no $file, nothing to post"; exit 0; }
id=$(gh api "repos/$REPO/issues/$PR/comments" --paginate \
	--jq ".[] | select(.body | startswith(\"$marker\")) | .id" | head -n 1)
# Nothing new and no earlier comment: stay quiet.
if [ -z "$id" ] && grep -q "No problems found." "$file"; then
	echo "no new findings"
	exit 0
fi
body="$marker
$(cat "$file")"
if [ -n "$id" ]; then
	gh api -X PATCH "repos/$REPO/issues/comments/$id" -f body="$body" > /dev/null
	echo "updated comment $id"
else
	gh api "repos/$REPO/issues/$PR/comments" -f body="$body" > /dev/null
	echo "posted a comment"
fi
