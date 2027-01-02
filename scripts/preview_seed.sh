#!/bin/sh
set -eu

# Prepare sample data in the fresh directory owned by preview_entrypoint.sh.
script_dir="$(CDPATH= cd "$(dirname "$0")" && pwd)"
fixture_dir="$script_dir/../src/server/test/integration/fixtures"
documents="$1/documents"
review="$documents/comprehensive.md"
review_id=""

mkdir -p "$documents"
cp -R "$fixture_dir/." "$documents/"

# Tag IDs start at 1 in the fresh preview database.
sadoku tag add --name 'Needs review' >/dev/null
sadoku tag add --name 'Markdown' >/dev/null
sadoku tag add --name 'Archived' >/dev/null
sadoku tag add --name 'Unassigned' >/dev/null

seed_id() {
  # CLI objects indent top-level fields by two spaces.
  printf '%s\n' "$1" | sed -n 's/^  "id": \([0-9][0-9]*\),\{0,1\}$/\1/p'
}

for document in "$documents/"*.md "$documents/"*/*.md "$documents/"*/*/*.md; do
  [ -f "$document" ] || continue
  seed_title="$(awk '/^# / { sub(/^# /, ""); print; exit }' "$document")"
  seed_tags=""
  case "${document#"$documents/"}" in
    comprehensive.md) seed_tags="1,2" ;;
    second.md) seed_tags="1" ;;
    japanese.md) seed_tags="2" ;;
    guides/overview.md) seed_tags="3" ;;
  esac
  registered="$(sadoku document add "$document" --title "$seed_title" --tags "$seed_tags")"
  if [ "$document" = "$review" ]; then
    review_id="$(seed_id "$registered")"
  fi
done

# Use sample destinations and fingerprints for the preview's sync history.
review_sync_url='https://example.com/#sync-history'
draft_fingerprint="$(printf '%064d' 1)"
review_sync="$(sadoku sync add --document "$review_id" --url "$review_sync_url" \
  --source-hash "$draft_fingerprint" --destination-hash "$draft_fingerprint")"
review_sync_id="$(seed_id "$review_sync")"

# Locate the selected text so formatting changes do not silently move comments.
add_comment() {
  seed_file="$1"
  seed_line="$(awk -v text="$2" 'index($0, text) { print NR; exit }' "$seed_file")"
  seed_body="$3"
  shift 3
  sadoku comment add --source "$seed_file" --start-line "$seed_line" \
    --body "$seed_body" "$@" >/dev/null
}

add_comment "$review" '# Comprehensive Document' \
  'Open comment: check how each Markdown element renders.'
# Save enough drafts to exercise the twenty-revision list and its oldest diff.
# Keep a comment on the unchanged heading so comment list persists each edit.
revision=1
while [ "$revision" -le 23 ]; do
  awk -v revision="$revision" '
    $0 == "# Comprehensive Document" {
      print
      print ""
      print "Review draft " revision ": compare this version with the preceding draft in Revisions."
      next
    }
    $0 == "Text before a subheading." {
      print "Draft " revision ": add context before this subheading."
      next
    }
    { print }
  ' "$fixture_dir/comprehensive.md" > "$review.updated"
  mv "$review.updated" "$review"
  sadoku comment list --source "$review" >/dev/null
  revision=$((revision + 1))
done
cp "$fixture_dir/comprehensive.md" "$review.updated"
mv "$review.updated" "$review"
sadoku comment list --source "$review" >/dev/null

add_comment "$review" 'Text before a subheading.' \
  'Add more context before this subheading.' --as-bot
sadoku comment reply add --source "$review" --comment 2 \
  --body 'I checked the introduction and will add more context.' >/dev/null
sadoku comment reply add --source "$review" --comment 2 --as-bot --request-review \
  --body 'Please review the added context. This reply requests another review.' >/dev/null
add_comment "$review" 'Paragraph after simple nested lists.' \
  'Resolved comment: reopen this thread to try the review workflow.'
sadoku comment reply add --source "$review" --comment 3 \
  --body 'Confirmed. This thread is ready to resolve.' >/dev/null
sadoku comment resolve 3 --source "$review" >/dev/null
add_comment "$review" '- [ ] unchecked task' \
  'Checklist comment: try the steps and confirm the expected behavior.'
add_comment "$review" '| Table' \
  'Table comment: verify the status and owner values.' --as-bot
add_comment "$review" 'const state: PreviewState = "ready";' \
  'Code comment: consider how failures should be represented.'
add_comment "$review" '## Mermaid Diagrams' \
  'Diagram comment: check Mermaid rendering and zoom controls.'
# Remove a commented passage so the main sample also exercises the Stale filter.
printf '\n%s\n' 'Temporary review note: confirm the previous workflow before release.' >> "$review"
add_comment "$review" 'Temporary review note: confirm the previous workflow before release.' \
  'Stale comment: this passage was removed. Use the Stale filter to find this thread and compare its saved quote.'
cp "$fixture_dir/comprehensive.md" "$review.updated"
mv "$review.updated" "$review"
sadoku comment list --source "$review" >/dev/null
sadoku instruction set --source "$review" \
  --content 'Document review instructions

Review this comprehensive document as a practical guide for a reader using Sadoku for the first time. Follow the workflow from selecting a document through adding comments, responding to feedback, and confirming a final revision.

1. Purpose and audience
Check that the introduction identifies the intended reader and explains the outcome. Include a reason and a concrete example with each suggestion. Keep the original meaning when proposing clearer wording.

2. Paragraphs and headings
Read every section in order. Look for missing context, unexplained terminology, and headings that promise more than the section delivers. Suggest a useful transition when neighboring sections feel disconnected.

3. Lists and task items
Check ordered steps for a sensible sequence. Confirm that nested lists remain readable and that task items describe actions a reviewer can complete. Explain any prerequisite before the step that depends on it.

4. Tables and code samples
Compare table labels with the surrounding explanation. Check that code examples use consistent names and show enough context to understand their purpose. Mention the expected result and how a reader can recognize a failure.

5. Diagrams and navigation
Check each Mermaid diagram against the written workflow. Follow internal links and confirm that their labels describe the destination. Review narrow-screen wrapping without removing details that readers need.

6. Comments and revisions
Attach each comment to the smallest useful passage. Explain the concern, the effect on the reader, and a possible improvement. Compare revisions before resolving a thread, and retain an unresolved thread when a decision is still needed.

7. Final review
Read the revised text once more as a continuous document. Check that examples, terminology, and conclusions agree. Summarize remaining questions clearly so the next reviewer can continue without reconstructing the discussion.

End of document instructions: use this final paragraph to check that the complete text is reachable while the edit, save, and cancel controls remain accessible.' >/dev/null
sadoku instruction set --global \
  --content 'Global review instructions

These shared instructions apply to every document in this preview database. Use them as a common review baseline. Document instructions take precedence when they directly conflict with this guidance.

1. Understand the request
Identify the purpose of the document and the audience before suggesting changes. Read the surrounding context so that a local improvement does not introduce an inconsistency elsewhere.

2. Write actionable feedback
Describe the specific problem and explain its impact. Offer a concrete example or replacement when helpful. Keep each comment focused on one decision so the author can respond clearly.

3. Preserve intent
Respect the terminology and conventions established by the document. Ask for clarification when the intended behavior cannot be determined from the available context. Distinguish a required correction from an optional improvement.

4. Review examples carefully
Check that commands, code snippets, tables, and diagrams tell the same story. State prerequisites and expected outcomes. Avoid assuming that readers already know the setup steps.

5. Consider readability
Use clear language and meaningful headings. Check long paragraphs, nested lists, and narrow-screen line wrapping. Make link labels understandable without relying on the surrounding sentence.

6. Collaborate through comments
Read existing threads before adding duplicate feedback. Reply with the reason for a decision and request another review when needed. Resolve a thread after the underlying concern has been addressed.

7. Check the final result
Compare the latest revision with earlier feedback. Confirm that changes remain consistent across sections and document any unresolved questions. Keep the handoff concise enough for another reviewer to act on it.

End of global instructions: scroll here in the global manager and in the document dialog to confirm that shared guidance stays separate from document-specific instructions.' >/dev/null
sadoku memory add --source "$review" \
  --content 'This document is for preview checks. Try editing, replying to, and resolving comments.' >/dev/null
sadoku memory add --source "$review" \
  --content 'Reviews may include both human and bot participants.' >/dev/null

changes="$documents/second.md"
add_comment "$changes" 'This is a second Markdown fixture for checking document selection in directory' \
  'Created before the introduction changed. Compare the current text with the original quote.'
add_comment "$changes" '- Add a comment to confirm comments remain scoped to this document.' \
  'This list item moved after new lines were inserted. Check that the comment still points to it.'
add_comment "$changes" '- Edit this line to confirm document-scoped hot reload works.' \
  'The list item this comment referred to was deleted. Check the saved quote.'
add_comment "$changes" 'const documentName = "second.md";' \
  'Resolved before the document changed. Check the source diff and resolved state.' --as-bot
sadoku comment resolve 4 --source "$changes" --as-bot >/dev/null
add_comment "$changes" 'バックアップは30日間保持されます。' \
  '旧版の保存期間に対するコメントです。削除側に表示されます。'
# Edit only the copied fixture, then advance snapshots through the normal CLI.
awk '
  # Unchanged headings separate the individual edits in the comparison.
  /操作履歴は90日間/ { sub(/90日間/, "180日間") }
  /メールで通知する/ { sub(/メールで/, "メールとチャットで") }
  $0 == "2. 通知を有効にする" { sub(/有効/, "無効") }
  /担当者👩‍💻/ { sub(/👩‍💻/, "") }
  /利用ガイド（2025年版）/ { sub(/2025/, "2026") }
  /^Enable notifications$/ { sub(/Enable/, "Disable") }
  $0 == "30日" { $0 = "90日" }
  $0 == "Draft" { $0 = "Published" }
  /^平日は9時/ { sub(/9時/, "8時"); sub(/17時/, "18時") }
  /^オーナーは、/ { $0 = "機密文書の閲覧には管理者の承認が必要です。" }
  /^月曜は9時/ { gsub(/9時/, "10時") }
  /^バックアップは30日間/ { next }
  /重要/ { sub(/重要/, "必須"); sub(/guide/, "help"); sub(/settings/, "config") }
  /アプリの設定/ { sub(/アプリ/, "通知") }
  $0 == "- [ ] 設定を確認する" { $0 = "- [x] 設定を確認する" }
  $0 == "  - 管理者のみ" { $0 = "  - 管理者と編集者" }
  /^メール通知は毎朝/ { sub(/9時/, "10時") }
  /^集計結果は毎晩/ { sub(/8時/, "9時") }
  /^保存期間は / { sub(/30日間/, "90日間"); sub(/月曜日/, "金曜日") }
  /^詳細は / { sub(/第1版/, "第2版") }
  /^接続設定の / { sub(/timeout = 30/, "timeout = 45") }
  /^> 平日は / { sub(/17時/, "18時") }
  /^\| タイムアウト / { sub(/30秒/, "45秒") }
  /^\| 再試行回数 / { sub(/`2`/, "`3`") }
  /^\| 完了通知 / { $0 = "| 完了通知 | メール | 管理者 |" }
  $0 == "  timeout: 30," { $0 = "  timeout: 45," }
  $0 == "  retries: 2," { $0 = "  retries: 3," }
  $0 == "client.debug();" { next }
  $0 == "const result = await client.fetch();" { print; print "log(result);"; next }
  $0 == "| 通知先 |" { $0 = "| 通知先 | 頻度 |" }
  $0 == "| --- |" { $0 = "| --- | --- |" }
  $0 == "| メール |" { $0 = "| メール | 毎日 |" }
  $0 == "```js" { $0 = "```ts" }
  /^> 申請は/ { sub(/2日前/, "3日前") }
  $0 == "##### 申請の手順" { $0 = "###### 申請の手順" }
  /^申請書を作成/ { sub(/。管理者/, "。\n\n管理者") }
  $0 == "管理者が内容を確認します。" {
    print $0 "承認後に利用を開始できます。"
    next
  }
  $0 == "承認後に利用を開始できます。" { next }
  /^対象は管理者/ { $0 = "- 管理者\n- 編集者" }
  /^紙の申請書/ { next }
  /^受付後に確認メール/ { $0 = $0 "\n\n申請状況はマイページで確認できます。" }
  $0 == "The request timeout is 30 seconds." {
    print "The request timeout is 45 seconds."
    next
  }
  $0 == "# Second Document" {
    print
    print ""
    print "This copy was updated before startup to demonstrate review changes."
    next
  }
  $0 == "This is a second Markdown fixture for checking document selection in directory" {
    print "This is an updated Markdown fixture for checking review workflows in directory"
    next
  }
  $0 == "- Edit this line to confirm document-scoped hot reload works." { next }
  $0 == "Reviewers authenticate with workspace API keys." {
    print "Reviewers authenticate with OAuth for each review session."
    next
  }
  $0 == "API keys expire after 30 days and are rotated manually." {
    print "Access tokens expire after 60 minutes and are refreshed automatically."
    next
  }
  $0 == "| Authentication | API key |" {
    print "| Authentication | OAuth |"
    next
  }
  $0 == "| Lifetime | 30 days |" {
    print "| Lifetime | 60 minutes |"
    next
  }
  $0 == "const authentication = \"api-key\";" {
    print "const authentication = \"oauth\";"
    next
  }
  $0 == "const tokenLifetime = \"30d\";" {
    print "const tokenLifetime = \"60m\";"
    next
  }
  $0 == "  Request --> APIKey[API key]" {
    print "  Request --> OAuth[OAuth token]"
    next
  }
  $0 == "  APIKey --> Review[Review]" {
    print "  OAuth --> Review[Review]"
    next
  }
  $0 == "Legacy API keys may be reused across review sessions." { next }
  $0 == "Review decisions are saved with the document." {
    print "Each review session receives its own short-lived token."
    print ""
    print "Reviewers sign in again when their token expires."
    print ""
  }
  { print }
' "$changes" > "$changes.updated"
mv "$changes.updated" "$changes"
sadoku comment list --source "$changes" >/dev/null
add_comment "$changes" 'Reviewers authenticate with OAuth for each review session.' \
  'Changed paragraph: turn on Changes and check that the comment outline remains distinct from the added-content background.'
add_comment "$changes" '| Authentication | OAuth |' \
  'Changed table: compare the old and new settings while reviewing this comment.' --as-bot
sadoku comment add --source "$changes" \
  --start-line "$(awk '/^Reviewers authenticate with OAuth/ { print NR; exit }' "$changes")" \
  --end-line "$(awk '/^const tokenLifetime/ { print NR + 1; exit }' "$changes")" \
  --body 'Continuous range: these paragraphs, table, and code should share one outline in Changes. Click the first paragraph, then Shift-click the code block to try selecting the same range.' >/dev/null
sadoku comment add --source "$changes" \
  --start-line "$(awk '/^Review notes remain attached/ { print NR; exit }' "$changes")" \
  --end-line "$(awk '/^Reviewers sign in again/ { print NR; exit }' "$changes")" \
  --body 'Range across a deletion: Changes should split the outline at the removed paragraph and join the adjacent current blocks. Click the first review note, then Shift-click the final sign-in paragraph to try this selection.' --as-bot >/dev/null
sadoku comment add --source "$changes" \
  --start-line "$(awk '/^\| Setting \| Value \|/ { print NR; exit }' "$changes")" \
  --end-line "$(awk '/^  OAuth --> Review/ { print NR + 1; exit }' "$changes")" \
  --body 'Overlapping range: this table, code, and Mermaid diagram partially overlap the earlier paragraph-to-code comment. The shared table and code should have one highlight, extending through the diagram. Select the code block to check selection priority inside the overlap.' --as-bot >/dev/null

archived="$documents/guides/overview.md"
add_comment "$archived" 'This document is a first-level nested fixture for directory preview mode.' \
  'Created before the document was deleted. Read this comment alongside the saved snapshot.'
add_comment "$archived" '# Guide Overview' \
  'Bot comment retained on a deleted document.' --as-bot
sadoku memory add --source "$archived" \
  --content 'The copied file is deleted during sample preparation to demonstrate saved document snapshots.' >/dev/null
rm "$archived"

add_comment "$documents/japanese.md" '# ' \
  'Comment on the Japanese fixture: compare text size and line wrapping.'
add_comment "$documents/japanese.md" '0123456789' \
  'Check digit readability and compare half-width and full-width numbers.' --as-bot

review_fingerprint="$(printf '%064d' 2)"
sadoku sync update "$review_sync_id" --generation 1 \
  --source-hash "$review_fingerprint" --destination-hash "$review_fingerprint" >/dev/null
sadoku sync add --document "$review_id" --url 'https://example.org/#sync-history' \
  --source-hash "$review_fingerprint" --destination-hash "$review_fingerprint" >/dev/null

add_comment "$review" 'Paragraph before a diff code block.' \
  'Try Apply suggestion to clarify what the diff example shows.

```suggest
The following diff shows a proposed change to the status value.
```' --as-bot
