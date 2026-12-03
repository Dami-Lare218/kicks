// PostToolUse hook: reminds Claude to check admin role middleware after the
// server's admin routes file is edited. Registered in .claude/settings.json.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit']);
const ADMIN_ROUTES_FILE = 'server/src/routes/admin.ts';
const REMINDER = 'Reminder: Confirm that admin role middleware is attached to this route.';

const input = JSON.parse(readFileSync(0, 'utf8'));
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const filePath = input.tool_input?.file_path ?? '';

// Normalise both sides so relative paths, \ vs / separators and Windows drive-letter case still match.
const normalise = (p) => path.resolve(projectDir, p).replace(/\\/g, '/').toLowerCase();

// Both conditions are required: the tool name alone would fire on edits to any file,
// and the file path alone would fire when that file is only read.
const isEditTool = EDIT_TOOLS.has(input.tool_name);
const isAdminRoutesFile = filePath !== '' && normalise(filePath) === normalise(ADMIN_ROUTES_FILE);

if (isEditTool && isAdminRoutesFile) {
  process.stdout.write(
    JSON.stringify({
      systemMessage: REMINDER,
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: REMINDER },
    }),
  );
}
