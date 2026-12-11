#!/usr/bin/env bash
# Create or update the single effect-scan comment on a pull request.
# Usage: comment.sh <markdown file>   env: GH_TOKEN, REPO (owner/name), PR (number)
set -euo pipefail
file=$1
marker="<!-- effect-scan -->"
[ -f "$file" ] || { echo "no $file, nothing to post"; exit 0; }
# A failed comment never fails the check: retry once, then warn.
find_id() {
	gh api "repos/$REPO/issues/$PR/comments" --paginate \
		--jq ".[] | select(.body | startswith(\"$marker\")) | .id"
}
ids=$(find_id || { sleep 3; find_id; }) || {
	echo "::warning::effect-scan could not read PR comments; skipping the comment"
	exit 0
}
id=$(printf '%s\n' "$ids" | head -n 1)
# Nothing new and no earlier comment: stay quiet.
if [ -z "$id" ] && grep -q "No problems found." "$file"; then
	echo "no new findings"
	exit 0
fi
body="$marker
$(cat "$file")"
if [ -n "$id" ]; then
	post() { gh api -X PATCH "repos/$REPO/issues/comments/$id" -f body="$body" > /dev/null; }
	what="updated comment $id"
else
	post() { gh api "repos/$REPO/issues/$PR/comments" -f body="$body" > /dev/null; }
	what="posted a comment"
fi
if post || { sleep 3; post; }; then
	echo "$what"
else
	echo "::warning::effect-scan could not post the PR comment"
fi
