import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

import { getPreset } from '../domain/presets';
import type { IssueForm } from '../domain/types';
import { normalizeStringList } from '../domain/utils';
import {
  issueFormToYamlObject,
  IssueFormParseError,
  parseIssueFormYaml,
  serializeIssueForm,
  tryParseIssueFormYaml,
} from '../lib/yaml';

const allFieldsYaml = String.raw`name: "Special: 表单 #1"
description: |-
  第一行
  second: line # stays text
title: "[Bug]: \"quoted\""
labels:
  - " bug "
  - Bug
  - ""
assignees: [Octocat, octocat]
body:
  - type: markdown
    attributes:
      value: |-
        ## 标题
        Keep **markdown**, a colon: and # hash.
  - type: input
    id: version_1
    attributes:
      label: "Version: current"
      description: "Use # when needed"
      placeholder: "v0.1.0: beta"
      value: "默认值"
    validations:
      required: true
  - type: textarea
    id: steps-to-reproduce
    attributes:
      label: Steps
      description: Multiple lines
      placeholder: |-
        1. First
        2. Second
      value: |-
        A: one
        B: two
      render: shell
    validations:
      required: false
  - type: dropdown
    id: browser
    attributes:
      label: Browser
      description: Pick one
      options: [Chrome, "Other: custom"]
      multiple: true
    validations:
      required: true
  - type: checkboxes
    id: checks
    attributes:
      label: Checklist
      description: Confirm
      options:
        - label: "I agree: yes"
          required: true
        - label: 我已检查
          required: false
`;

describe('safe YAML parsing', () => {
  it('parses every supported field type and adds internal uids', () => {
    const form = parseIssueFormYaml(allFieldsYaml, 'special.yaml');
    expect(form.filename).toBe('special.yaml');
    expect(form.body.map((field) => field.type)).toEqual([
      'markdown',
      'input',
      'textarea',
      'dropdown',
      'checkboxes',
    ]);
    expect(form.uid).toMatch(/^form-/);
    expect(form.body.every((field) => field.uid.startsWith('field-'))).toBe(true);
    const checkboxes = form.body[4];
    expect(checkboxes?.type).toBe('checkboxes');
    if (checkboxes?.type === 'checkboxes') {
      expect(checkboxes.attributes.options[0]?.uid).toMatch(/^option-/);
    }
  });

  it('preserves Unicode, multi-line text, colons, hashes, and quotes', () => {
    const form = parseIssueFormYaml(allFieldsYaml);
    expect(form.name).toBe('Special: 表单 #1');
    expect(form.description).toBe('第一行\nsecond: line # stays text');
    expect(form.title).toBe('[Bug]: "quoted"');
    const markdown = form.body[0];
    const textarea = form.body[2];
    expect(markdown?.type === 'markdown' && markdown.attributes.value).toContain('# hash');
    expect(textarea?.type === 'textarea' && textarea.attributes.value).toBe('A: one\nB: two');
  });

  it('normalizes labels and assignees during import', () => {
    const form = parseIssueFormYaml(allFieldsYaml);
    expect(form.labels).toEqual(['bug']);
    expect(form.assignees).toEqual(['Octocat']);
    expect(form.labels).toEqual(normalizeStringList(form.labels));
  });

  it('reports duplicate keys with source position when available', () => {
    try {
      parseIssueFormYaml('name: One\nname: Two\ndescription: D\nbody: []\n');
      throw new Error('Expected parsing to fail.');
    } catch (error) {
      expect(error).toBeInstanceOf(IssueFormParseError);
      expect((error as Error).message).toMatch(/Map keys must be unique|unique/i);
      expect((error as IssueFormParseError).line).toBeTypeOf('number');
    }
  });

  it('rejects aliases and excessive input before conversion', () => {
    expect(() =>
      parseIssueFormYaml('name: Test\ndescription: Test\nshared: &items []\nbody: *items\n'),
    ).toThrow(/alias/i);
    expect(() => parseIssueFormYaml('name: Test', { maxBytes: 4 })).toThrow(/too large/i);
  });

  it('returns a typed failure and a clear unknown-type error', () => {
    const result = tryParseIssueFormYaml(
      'name: Test\ndescription: Test\nbody:\n  - type: slider\n    attributes: {}\n',
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toContain('Unknown field type "slider"');
  });

  it('rejects non-boolean required values instead of coercing them', () => {
    expect(() =>
      parseIssueFormYaml(
        'name: Test\ndescription: Test\nbody:\n  - type: input\n    id: x\n    attributes:\n      label: X\n    validations:\n      required: yes\n',
      ),
    ).toThrow(/must be a boolean/);
  });
});

describe('stable YAML serialization and round-trip', () => {
  it('serializes every supported field with legal field-specific properties', () => {
    const form = parseIssueFormYaml(allFieldsYaml);
    const yaml = serializeIssueForm(form);
    const data = parse(yaml) as { body: Array<Record<string, unknown>> };
    expect(data.body.map((field) => field.type)).toEqual([
      'markdown',
      'input',
      'textarea',
      'dropdown',
      'checkboxes',
    ]);
    expect(data.body[0]).not.toHaveProperty('uid');
    expect(data.body[0]).not.toHaveProperty('id');
    expect(data.body[0]).not.toHaveProperty('validations');
    expect(data.body[4]).not.toHaveProperty('validations');
    expect(yaml).not.toContain('uid:');
  });

  it('is stable and semantically lossless across repeated parse/serialize cycles', () => {
    const first = parseIssueFormYaml(allFieldsYaml, 'special.yml');
    const firstYaml = serializeIssueForm(first);
    const second = parseIssueFormYaml(firstYaml, 'special.yml');
    const secondYaml = serializeIssueForm(second);
    expect(secondYaml).toBe(firstYaml);
    expect(issueFormToYamlObject(second)).toEqual(issueFormToYamlObject(first));
  });

  it('keeps Chinese and multiline content parseable after editing', () => {
    const form = getPreset('documentation');
    form.name = '文档：安装与配置';
    form.description = '第一行\n第二行包含: 冒号与 # 井号\n第三行包含 "引号"';
    const details = form.body.find((field) => field.type === 'textarea');
    if (!details || details.type !== 'textarea') throw new Error('Missing textarea.');
    details.attributes.value = '示例：\n  pnpm install\n不要删除缩进';
    const reparsed = parseIssueFormYaml(serializeIssueForm(form), form.filename);
    expect(reparsed.description).toBe(form.description);
    const reparsedDetails = reparsed.body.find((field) => field.type === 'textarea');
    expect(reparsedDetails?.type === 'textarea' && reparsedDetails.attributes.value).toBe(
      details.attributes.value,
    );
  });

  it('uses a stable top-level field order', () => {
    const yaml = serializeIssueForm(getPreset('feature-request'));
    const positions = ['name:', 'description:', 'title:', 'labels:', 'assignees:', 'body:'].map(
      (key) => yaml.indexOf(key),
    );
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.every((position) => position >= 0)).toBe(true);
  });

  it('does not include internal filename or uid in YAML semantics', () => {
    const form: IssueForm = getPreset('bug-report');
    const object = issueFormToYamlObject(form);
    expect(object).not.toHaveProperty('filename');
    expect(object).not.toHaveProperty('uid');
  });
});
