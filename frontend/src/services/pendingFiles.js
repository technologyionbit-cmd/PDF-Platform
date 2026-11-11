/*
 * In-memory hand-over of selected files while a visitor logs in.
 * Files never leave the browser here and are gone on reload (by design: we do
 * not persist user documents in browser storage).
 */
const pending = new Map(); // toolId -> { files, options }

export function savePending(toolId, files, options) {
  const hasFiles = Object.values(files).some((list) => list.length);
  if (hasFiles) pending.set(toolId, { files, options });
  else pending.delete(toolId);
}

export function loadPending(toolId) {
  return pending.get(toolId) || null;
}

export function clearPending(toolId) {
  pending.delete(toolId);
}
