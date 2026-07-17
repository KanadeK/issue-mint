import { describe, expect, it } from 'vitest';

import { getPreset, PRESETS } from '../domain/presets';
import type { DropdownField, IssueField, IssueForm } from '../domain/types';
import {
  createField,
  generateUniqueId,
  getFieldIds,
  isSafeFilename,
  normalizeStringList,
  sanitizeFilename,
} from '../domain/utils';
import { validateIssueForm } from '../domain/validation';

function codes(form: IssueForm): string[] {
  return validateIssueForm(form).issues.map((issue) => issue.code);
}

describe('presets and field factories', () => {
  it('provides fresh Bug, Feature, and Documentation presets', () => {
    expect(PRESETS.map((preset) => preset.id)).toEqual([
      'bug-report',
      'feature-request',
      'documentation',
    ]);

    for (const preset of PRESETS) {
      const first = getPreset(preset.id);
      const second = getPreset(preset.id);
      expect(validateIssueForm(first).valid).toBe(true);
      expect(first.uid).not.toBe(second.uid);
      expect(first.body[0]?.uid).not.toBe(second.body[0]?.uid);
    }
  });

  it('uses all five supported field types in the complete Bug Report example', () => {
    expect(new Set(getPreset('bug-report').body.map((field) => field.type))).toEqual(
      new Set(['markdown', 'input', 'textarea', 'dropdown', 'checkboxes']),
    );
  });

  it('creates every field type with an internal uid and unique legal ID', () => {
    const existing: string[] = [];
    const fields = (['markdown', 'input', 'textarea', 'dropdown', 'checkboxes'] as const).map(
      (type) => {
        const created = createField(type, existing);
        if (created.type !== 'markdown') existing.push(created.id);
        return created;
      },
    );
    expect(fields.every((field) => field.uid.length > 0)).toBe(true);
    expect(existing).toHaveLength(4);
    expect(new Set(existing).size).toBe(4);
    expect(existing.every((id) => /^[A-Za-z0-9_-]+$/.test(id))).toBe(true);
  });

  it('generates deterministic suffixes without colliding case-insensitively', () => {
    expect(generateUniqueId('Steps to Reproduce', ['steps-to-reproduce'])).toBe(
      'steps-to-reproduce-2',
    );
    expect(generateUniqueId('### 中文', ['field', 'field-2'])).toBe('field-3');
  });
});

describe('normalization and filename safety', () => {
  it('removes empty and duplicate labels and assignees while preserving first spelling', () => {
    expect(normalizeStringList([' bug ', '', 'Bug', 'needs-triage', ' needs-triage '])).toEqual([
      'bug',
      'needs-triage',
    ]);
    expect(normalizeStringList([' @Octocat ', '@octocat', 'maintainer'])).toEqual([
      '@Octocat',
      'maintainer',
    ]);
  });

  it('cleans unsafe paths and validates safe .yml/.yaml filenames', () => {
    expect(sanitizeFilename('../ Feature Request : beta?.yaml')).toBe('Feature-Request-beta.yml');
    expect(sanitizeFilename('中文')).toBe('issue-form.yml');
    expect(isSafeFilename('bug_report-2.yaml')).toBe(true);
    expect(isSafeFilename('../bug.yml')).toBe(false);
    expect(isSafeFilename('bug.txt')).toBe(false);
    expect(isSafeFilename('.hidden.yml')).toBe(false);
    expect(isSafeFilename('CON.yml')).toBe(false);
  });
});

describe('Issue Form validation', () => {
  it('validates required top-level fields, body, and filename', () => {
    const form = getPreset('bug-report');
    form.name = ' ';
    form.description = '';
    form.filename = '../unsafe.yml';
    form.body = [];
    expect(codes(form)).toEqual(
      expect.arrayContaining([
        'filename.invalid',
        'name.required',
        'description.required',
        'body.required',
      ]),
    );
  });

  it('reports duplicate IDs and illegal IDs with field locations', () => {
    const form = getPreset('bug-report');
    const nonMarkdown = form.body.filter((field) => field.type !== 'markdown');
    const first = nonMarkdown[0];
    const second = nonMarkdown[1];
    if (!first || !second) throw new Error('Expected non-markdown preset fields.');
    first.id = 'bad id!';
    second.id = 'dupe';
    const third = nonMarkdown[2];
    if (!third) throw new Error('Expected a third field.');
    third.id = 'DUPE';
    const result = validateIssueForm(form);
    expect(result.errors.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['field.id.invalid', 'field.id.duplicate']),
    );
    expect(result.errors.find((issue) => issue.code === 'field.id.duplicate')?.fieldUid).toBe(
      third.uid,
    );
  });

  it('checks empty, duplicate, and absent dropdown options', () => {
    const form = getPreset('bug-report');
    const dropdown = form.body.find((field): field is DropdownField => field.type === 'dropdown');
    if (!dropdown) throw new Error('Missing dropdown.');
    dropdown.attributes.options = ['Chrome', ' ', 'chrome'];
    expect(codes(form)).toEqual(
      expect.arrayContaining(['dropdown.option.empty', 'dropdown.option.duplicate']),
    );
    dropdown.attributes.options = [];
    expect(codes(form)).toContain('dropdown.options.required');
  });

  it('checks checkbox option presence, labels, and boolean required values', () => {
    const form = getPreset('bug-report');
    const checkboxes = form.body.find((field) => field.type === 'checkboxes');
    if (!checkboxes || checkboxes.type !== 'checkboxes') throw new Error('Missing checkboxes.');
    checkboxes.attributes.options = [];
    expect(codes(form)).toContain('checkboxes.options.required');
    checkboxes.attributes.options = [
      { uid: 'option-test', label: ' ', required: 'yes' as unknown as boolean },
    ];
    expect(codes(form)).toEqual(
      expect.arrayContaining([
        'checkboxes.option.label.required',
        'checkboxes.option.required.invalid',
      ]),
    );
  });

  it('requires labels on every interactive field and booleans for validations.required', () => {
    const form = getPreset('bug-report');
    const input = form.body.find((field) => field.type === 'input');
    if (!input || input.type !== 'input') throw new Error('Missing input.');
    input.attributes.label = '';
    input.validations.required = 'true' as unknown as boolean;
    expect(codes(form)).toEqual(
      expect.arrayContaining(['field.label.required', 'field.required.invalid']),
    );
  });

  it('reports unknown field types explicitly instead of silently dropping them', () => {
    const form = getPreset('bug-report');
    form.body.push({ uid: 'mystery', type: 'slider', attributes: {} } as unknown as IssueField);
    const issue = validateIssueForm(form).errors.find(
      (candidate) => candidate.code === 'field.type.unknown',
    );
    expect(issue?.message).toContain('slider');
    expect(issue?.fieldIndex).toBe(form.body.length - 1);
  });

  it('warns when raw labels or assignees need normalization but does not block export', () => {
    const form = getPreset('feature-request');
    form.labels = ['enhancement', ' Enhancement ', ''];
    form.assignees = ['octocat', 'Octocat'];
    const result = validateIssueForm(form);
    expect(result.valid).toBe(true);
    expect(result.warnings.map((issue) => issue.code)).toEqual([
      'labels.normalized',
      'assignees.normalized',
    ]);
  });

  it('extracts only non-markdown IDs', () => {
    const form = getPreset('bug-report');
    expect(getFieldIds(form)).toEqual(
      form.body.flatMap((field) => (field.type === 'markdown' ? [] : [field.id])),
    );
  });
});
