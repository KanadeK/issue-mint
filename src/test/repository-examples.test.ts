import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

import { validateIssueForm } from '../domain/validation';
import { parseIssueFormYaml } from '../lib/yaml';

function read(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

describe('published examples and repository templates', () => {
  it.each([
    'examples/bug-report.yml',
    'examples/feature-request.yml',
    'examples/documentation.yml',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
  ])('%s passes IssueMint parsing and validation', (relativePath) => {
    const form = parseIssueFormYaml(read(relativePath), relativePath.split('/').at(-1));
    expect(validateIssueForm(form).errors).toEqual([]);
  });

  it.each([
    ['examples/invalid-duplicate-id.yml', 'field.id.duplicate'],
    ['examples/invalid-empty-options.yml', 'dropdown.options.required'],
  ])('%s demonstrates only %s', (relativePath, expectedCode) => {
    const form = parseIssueFormYaml(read(relativePath), relativePath.split('/').at(-1));
    expect(validateIssueForm(form).errors.map((issue) => issue.code)).toEqual([expectedCode]);
  });

  it('ships a valid repository Issue Form config', () => {
    expect(parse(read('.github/ISSUE_TEMPLATE/config.yml'))).toEqual({
      blank_issues_enabled: false,
      contact_links: [],
    });
  });
});
