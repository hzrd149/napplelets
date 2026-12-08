/** Event template shape checks, warnings and serialisation. */
import { getKindInfo, isAddressableKind } from './kinds';
import { isCoordinate, isHex64 } from './nip19';

export interface Template {
  kind: number;
  content: string;
  tags: string[][];
  created_at: number;
}

/**
 * Validates an unknown value as an event template. Signed events are accepted
 * and stripped to their template fields, so a published event can be edited as
 * a copy. `created_at` is optional and filled with `now` when absent.
 */
export function parseTemplate(
  value: unknown,
  now = Math.floor(Date.now() / 1000),
): { template: Template } | { error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'An event must be a JSON object' };
  }
  const record = value as Record<string, unknown>;
  const { kind, content, tags, created_at } = record;
  if (!Number.isInteger(kind) || (kind as number) < 0 || (kind as number) > 65535) {
    return { error: 'kind must be an integer from 0 to 65535' };
  }
  if (content !== undefined && typeof content !== 'string') {
    return { error: 'content must be a string' };
  }
  if (tags !== undefined) {
    if (!Array.isArray(tags)) return { error: 'tags must be an array of arrays' };
    for (const [index, tag] of tags.entries()) {
      if (!Array.isArray(tag) || tag.length === 0) {
        return { error: `tags[${index}] must be a non-empty array` };
      }
      if (!tag.every((item) => typeof item === 'string')) {
        return { error: `tags[${index}] must only contain strings` };
      }
    }
  }
  if (created_at !== undefined && (!Number.isInteger(created_at) || (created_at as number) < 0)) {
    return { error: 'created_at must be a unix timestamp in seconds' };
  }
  return {
    template: {
      kind: kind as number,
      content: (content as string | undefined) ?? '',
      tags: ((tags as string[][] | undefined) ?? []).map((tag) => [...tag]),
      created_at: (created_at as number | undefined) ?? now,
    },
  };
}

/** Non-fatal problems worth showing before a template is published. */
export function templateWarnings(template: Template): string[] {
  const warnings: string[] = [];
  const info = getKindInfo(template.kind);

  if (isAddressableKind(template.kind)) {
    const d = template.tags.filter((tag) => tag[0] === 'd');
    if (d.length === 0) warnings.push('Addressable events need a "d" tag.');
    if (d.length > 1) warnings.push('Only one "d" tag is allowed.');
  }
  for (const spec of info?.tags ?? []) {
    if (spec.required && !template.tags.some((tag) => tag[0] === spec.name)) {
      warnings.push(`${info?.name} usually needs a "${spec.name}" tag (${spec.label}).`);
    }
  }
  if (info?.content === 'empty' && template.content.trim()) {
    warnings.push(`${info.name} events normally have empty content.`);
  }
  if (info?.content === 'json' && template.content.trim()) {
    try {
      JSON.parse(template.content);
    } catch {
      warnings.push('Content should be valid JSON for this kind.');
    }
  }
  for (const [index, tag] of template.tags.entries()) {
    const [name, value] = tag;
    if (!name) warnings.push(`Tag ${index + 1} has an empty name.`);
    if ((name === 'p' || name === 'P') && value !== undefined && !isHex64(value)) {
      warnings.push(`Tag ${index + 1} ("${name}") should hold a hex pubkey.`);
    }
    if ((name === 'e' || name === 'E') && value !== undefined && !isHex64(value)) {
      warnings.push(`Tag ${index + 1} ("${name}") should hold a hex event id.`);
    }
    if ((name === 'a' || name === 'A') && value !== undefined && !isCoordinate(value)) {
      warnings.push(`Tag ${index + 1} ("${name}") should hold a kind:pubkey:d coordinate.`);
    }
  }
  if (template.kind === 3 || template.kind === 10000 || template.kind === 10002) {
    warnings.push('Publishing replaces your existing list of this kind entirely.');
  }
  return warnings;
}

const KEY_ORDER = ['id', 'pubkey', 'created_at', 'kind', 'tags', 'content', 'sig'];

/**
 * Readable multi-line JSON with one tag per line, which keeps long tag lists
 * scannable. The output is valid JSON and parses back to the same value.
 */
export function formatEvent(event: object): string {
  const record = event as Record<string, unknown>;
  const keys = [
    ...KEY_ORDER.filter((key) => key in record),
    ...Object.keys(record)
      .filter((key) => !KEY_ORDER.includes(key))
      .sort(),
  ];
  const lines = keys.map((key) => {
    const value = record[key];
    if (key === 'tags' && Array.isArray(value)) {
      const body = value.length
        ? `[\n${value.map((tag) => `    ${JSON.stringify(tag)}`).join(',\n')}\n  ]`
        : '[]';
      return `  "tags": ${body}`;
    }
    return `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`;
  });
  return `{\n${lines.join(',\n')}\n}`;
}
