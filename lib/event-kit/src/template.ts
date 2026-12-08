/**
 * Drafts: event templates as a person types them, with `{{variables}}`, NIP-19
 * values, relative dates and blank optional tag slots. `renderDraft` turns a
 * draft into a strict template ready to publish.
 *
 * Variables follow noStrudel's event publisher, without Handlebars: only plain
 * `{{ name }}` substitution is supported.
 */
import { findTagSpec, type ValueType } from './kinds';
import { normalizePointer } from './nip19';
import type { Template } from './event';
import { parseTimestamp } from './time';

export type VariableType = 'string' | 'enum' | 'timestamp' | 'pubkey';

export interface Variable {
  name: string;
  type: VariableType;
  value: string;
  options?: string[];
  placeholder?: string;
}

export interface Draft {
  kind: number;
  content: string;
  tags: string[][];
  /** Unix seconds, or text such as `now`, `n-1h` or an ISO date. */
  created_at: number | string;
}

const VARIABLE = /\{\{\s*([A-Za-z_][\w-]*)\s*\}\}/g;

export function newDraft(kind: number): Draft {
  return { kind, content: '', tags: [], created_at: 'now' };
}

/** Variable names in order of first use across content and tags. */
export function extractVariableNames(draft: Draft): string[] {
  const names: string[] = [];
  const scan = (text: string) => {
    for (const match of text.matchAll(VARIABLE)) {
      if (!names.includes(match[1])) names.push(match[1]);
    }
  };
  scan(draft.content);
  for (const tag of draft.tags) tag.forEach(scan);
  if (typeof draft.created_at === 'string') scan(draft.created_at);
  return names;
}

/**
 * The variables a draft needs: existing entries keep their values, names that
 * appear for the first time take their definition from `defaults` (a
 * template's typed variables) or become plain strings.
 */
export function syncVariables(
  draft: Draft,
  existing: Variable[],
  defaults: Variable[] = [],
): Variable[] {
  return extractVariableNames(draft).map(
    (name) =>
      existing.find((v) => v.name === name) ??
      defaults.find((v) => v.name === name) ?? { name, type: 'string', value: '' },
  );
}

/** A variable's value as it is substituted into the event. */
export function resolveVariable(variable: Variable): string {
  const value = variable.value.trim();
  if (!value) return '';
  if (variable.type === 'timestamp') {
    try {
      return String(parseTimestamp(value));
    } catch {
      return value;
    }
  }
  if (variable.type === 'pubkey') return normalizePointer(value, 'pubkey');
  return variable.value;
}

export function renderString(text: string, values: Record<string, string>): string {
  return text.replace(VARIABLE, (_, name: string) => values[name] ?? '');
}

/** Normalises one tag value according to its catalog type. */
export function normalizeTagValue(type: ValueType | undefined, value: string): string {
  const trimmed = value.trim();
  switch (type) {
    case 'pubkey':
      return normalizePointer(trimmed, 'pubkey');
    case 'event':
      return normalizePointer(trimmed, 'event');
    case 'address':
      return normalizePointer(trimmed, 'address');
    case 'timestamp':
      if (!trimmed) return trimmed;
      try {
        return String(parseTimestamp(trimmed));
      } catch {
        return trimmed;
      }
    case 'hashtag':
      return trimmed.replace(/^#/, '').toLowerCase();
    case 'relay':
    case 'url':
    case 'kind':
    case 'number':
      return trimmed;
    default:
      return value;
  }
}

/** Drops trailing empty values, keeping at least the tag name. */
export function trimTag(tag: string[]): string[] {
  const out = [...tag];
  while (out.length > 1 && out[out.length - 1] === '') out.pop();
  return out;
}

/**
 * Renders a draft into a publishable template: substitutes variables, decodes
 * NIP-19 values in pointer tags, resolves dates and drops unnamed tags and
 * blank trailing values.
 */
export function renderDraft(
  draft: Draft,
  variables: Variable[] = [],
): { template: Template } | { error: string } {
  const values = Object.fromEntries(variables.map((v) => [v.name, resolveVariable(v)]));

  let created_at: number;
  try {
    const raw =
      typeof draft.created_at === 'string'
        ? renderString(draft.created_at, values)
        : draft.created_at;
    created_at = parseTimestamp(raw === '' ? 'now' : raw);
  } catch (error) {
    return { error: `Created at: ${(error as Error).message}` };
  }
  if (!Number.isInteger(draft.kind) || draft.kind < 0 || draft.kind > 65535) {
    return { error: 'Kind must be an integer from 0 to 65535' };
  }

  const tags = draft.tags
    .map((tag) => tag.map((value) => renderString(value, values)))
    .filter((tag) => tag[0]?.trim())
    .map((tag) => {
      const name = tag[0].trim();
      const spec = findTagSpec(draft.kind, name);
      return trimTag([
        name,
        ...tag.slice(1).map((value, i) => normalizeTagValue(spec?.values[i]?.type, value)),
      ]);
    });

  return {
    template: {
      kind: draft.kind,
      content: renderString(draft.content, values),
      tags,
      created_at,
    },
  };
}
