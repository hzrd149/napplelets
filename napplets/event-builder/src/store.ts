/**
 * Persisted drafts and templates, and the edit intent payload. All of this is
 * untrusted input (storage written by an older build, payloads from other
 * napplets), so every reader validates and never throws.
 */
import { storage } from '@napplet/sdk';
import { parseTemplate, type Draft, type Variable, type VariableType } from '@napplelets/event-kit';
import { has } from './runtime';
import type { SavedTemplate } from './templates';

const DRAFT_KEY = 'draft';
const TEMPLATES_KEY = 'templates';
const VARIABLE_TYPES: VariableType[] = ['string', 'enum', 'timestamp', 'pubkey'];

export interface DraftState {
  draft: Draft;
  variables: Variable[];
}

export function isDraft(value: unknown): value is Draft {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  return (
    Number.isInteger(d.kind) &&
    typeof d.content === 'string' &&
    Array.isArray(d.tags) &&
    d.tags.every((tag) => Array.isArray(tag) && tag.every((v) => typeof v === 'string')) &&
    (typeof d.created_at === 'string' || typeof d.created_at === 'number')
  );
}

export function parseVariables(value: unknown): Variable[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (v): v is Variable =>
      v &&
      typeof v.name === 'string' &&
      VARIABLE_TYPES.includes(v.type) &&
      typeof v.value === 'string' &&
      (v.options === undefined ||
        (Array.isArray(v.options) && v.options.every((o: unknown) => typeof o === 'string'))),
  );
}

export function parseDraftState(raw: string | null): DraftState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!isDraft(value?.draft)) return null;
    return { draft: value.draft, variables: parseVariables(value.variables) };
  } catch {
    return null;
  }
}

export function parseTemplates(raw: string | null): SavedTemplate[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((t) => t && typeof t.name === 'string' && isDraft(t.draft))
      .map((t) => ({ name: t.name, draft: t.draft, variables: parseVariables(t.variables) }));
  } catch {
    return [];
  }
}

/** Whether a draft is worth offering to resume. */
export function isBlankDraft(draft: Draft): boolean {
  return !draft.content.trim() && draft.tags.every((tag) => tag.slice(1).every((v) => !v.trim()));
}

async function read(key: string): Promise<string | null> {
  if (!has('storage')) return null;
  try {
    return await storage.getItem(key);
  } catch {
    return null;
  }
}

async function write(key: string, value: string | null): Promise<void> {
  if (!has('storage')) return;
  try {
    if (value === null) await storage.removeItem(key);
    else await storage.setItem(key, value);
  } catch {
    // Persistence is a convenience; the editor keeps working without it.
  }
}

export const loadDraft = async () => parseDraftState(await read(DRAFT_KEY));
export const saveDraft = (state: DraftState | null) =>
  write(DRAFT_KEY, state && JSON.stringify(state));
export const loadTemplates = async () => parseTemplates(await read(TEMPLATES_KEY));
export const saveTemplates = (list: SavedTemplate[]) => write(TEMPLATES_KEY, JSON.stringify(list));

export type EditIntent = { draft: Draft } | { problem: string };

/**
 * Parses an `event-editor/edit` payload: `{ draft }` holding an event or
 * template object (or its JSON text). A bare event object is accepted too.
 * Signed fields are dropped and `created_at` becomes `now`, because editing a
 * copy of an existing event should produce a newer one.
 */
export function parseEditIntent(payload: unknown): EditIntent {
  let value: unknown = payload;
  if (value && typeof value === 'object' && !Array.isArray(value) && 'draft' in value) {
    value = (value as { draft: unknown }).draft;
  }
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return { problem: 'The edit request carried invalid event JSON.' };
    }
  }
  const result = parseTemplate(value);
  if ('error' in result)
    return { problem: `The edit request was not a valid event: ${result.error}` };
  const { kind, content, tags } = result.template;
  return { draft: { kind, content, tags, created_at: 'now' } };
}

/**
 * Parses JSON-mode text into a draft. Unlike a strict template, `created_at`
 * may be text (`now`, `n-1h`) and values may hold `{{variables}}`.
 */
export function parseDraftText(text: string): { draft: Draft } | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { error: `Invalid JSON: ${(error as Error).message}` };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return { error: 'An event must be a JSON object' };
  const record = value as Record<string, unknown>;
  const created = record.created_at;
  if (created !== undefined && typeof created !== 'string' && typeof created !== 'number') {
    return { error: 'created_at must be a number or text like "now"' };
  }
  const result = parseTemplate({ ...record, created_at: undefined });
  if ('error' in result) return result;
  const { kind, content, tags } = result.template;
  return { draft: { kind, content, tags, created_at: created ?? 'now' } };
}
