import JSZip from 'jszip';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

import { getPreset } from '../domain/presets';
import { createDefaultRepositorySettings, createUid } from '../domain/utils';
import {
  clearPersistedState,
  loadPersistedState,
  PERSISTED_STATE_KEY,
  savePersistedState,
} from '../lib/storage';
import { parseIssueFormYaml } from '../lib/yaml';
import { createTemplateZip, ISSUE_MINT_ZIP_FILENAME, IssueMintExportError } from '../lib/zip';
import { createHistoryState, historyReducer } from '../store/history';

describe('ZIP export', () => {
  it('uses the fixed download name and exact GitHub directory paths', async () => {
    expect(ISSUE_MINT_ZIP_FILENAME).toBe('issue-mint-template.zip');
    const form = getPreset('bug-report');
    const settings = {
      blankIssuesEnabled: true,
      contactLinks: [
        {
          uid: createUid('contact'),
          name: 'Security questions',
          url: 'https://example.com/security',
          about: 'Please use the private security form.',
        },
      ],
    };
    const archive = await JSZip.loadAsync(await createTemplateZip(form, settings));
    const filePaths = Object.keys(archive.files).filter((path) => !archive.files[path]?.dir);
    expect(filePaths).toEqual([
      `.github/ISSUE_TEMPLATE/${form.filename}`,
      '.github/ISSUE_TEMPLATE/config.yml',
    ]);

    const formYaml = await archive.file(`.github/ISSUE_TEMPLATE/${form.filename}`)?.async('text');
    const configYaml = await archive.file('.github/ISSUE_TEMPLATE/config.yml')?.async('text');
    expect(formYaml).toBeTypeOf('string');
    expect(configYaml).toBeTypeOf('string');
    const reparsed = parseIssueFormYaml(formYaml ?? '', form.filename);
    expect(reparsed.name).toBe(form.name);
    expect(parse(configYaml ?? '')).toEqual({
      blank_issues_enabled: true,
      contact_links: [
        {
          name: 'Security questions',
          url: 'https://example.com/security',
          about: 'Please use the private security form.',
        },
      ],
    });
  });

  it('always includes config.yml even without contact links', async () => {
    const archive = await JSZip.loadAsync(
      await createTemplateZip(getPreset('documentation'), createDefaultRepositorySettings()),
    );
    const config = await archive.file('.github/ISSUE_TEMPLATE/config.yml')?.async('text');
    expect(parse(config ?? '')).toEqual({ blank_issues_enabled: false, contact_links: [] });
  });

  it('revalidates and blocks export when form errors exist', async () => {
    const form = getPreset('feature-request');
    form.name = '';
    await expect(createTemplateZip(form)).rejects.toBeInstanceOf(IssueMintExportError);
    await expect(createTemplateZip(form)).rejects.toMatchObject({
      issues: expect.arrayContaining([expect.objectContaining({ code: 'name.required' })]),
    });
  });
});

describe('localStorage persistence', () => {
  it('saves and restores the form, language, theme, and repository settings', () => {
    const form = getPreset('documentation');
    form.description = '刷新后仍然存在';
    const repositorySettings = {
      blankIssuesEnabled: true,
      contactLinks: [
        {
          uid: createUid('contact'),
          name: 'Support',
          url: 'https://example.com/help',
          about: 'Ask a question.',
        },
      ],
    };
    expect(
      savePersistedState({
        form,
        language: 'zh',
        theme: 'dark',
        repositorySettings,
      }),
    ).toBe(true);
    expect(window.localStorage.getItem(PERSISTED_STATE_KEY)).not.toBeNull();
    expect(loadPersistedState()).toEqual({
      version: 1,
      form,
      language: 'zh',
      theme: 'dark',
      repositorySettings,
    });
  });

  it('supports the form + preferences overload used by editor state', () => {
    const form = getPreset('feature-request');
    expect(
      savePersistedState(form, {
        language: 'en',
        theme: 'light',
        repositorySettings: createDefaultRepositorySettings(),
      }),
    ).toBe(true);
    expect(loadPersistedState()?.form.uid).toBe(form.uid);
  });

  it('ignores corrupt or structurally invalid storage without throwing', () => {
    window.localStorage.setItem(PERSISTED_STATE_KEY, '{not-json');
    expect(loadPersistedState()).toBeNull();
    window.localStorage.setItem(
      PERSISTED_STATE_KEY,
      JSON.stringify({ version: 1, form: { body: 'not a list' } }),
    );
    expect(loadPersistedState()).toBeNull();
  });

  it('clears only the IssueMint state key', () => {
    window.localStorage.setItem(PERSISTED_STATE_KEY, '{}');
    window.localStorage.setItem('unrelated', 'keep');
    expect(clearPersistedState()).toBe(true);
    expect(window.localStorage.getItem(PERSISTED_STATE_KEY)).toBeNull();
    expect(window.localStorage.getItem('unrelated')).toBe('keep');
  });
});

describe('undo/redo reducer', () => {
  it('undoes and redoes committed editor states', () => {
    let state = createHistoryState({ name: 'One' });
    state = historyReducer(state, { type: 'commit', value: { name: 'Two' } });
    state = historyReducer(state, { type: 'commit', value: { name: 'Three' } });
    state = historyReducer(state, { type: 'undo' });
    expect(state.present.name).toBe('Two');
    expect(state.future).toEqual([{ name: 'Three' }]);
    state = historyReducer(state, { type: 'redo' });
    expect(state.present.name).toBe('Three');
  });

  it('keeps at least the most recent 50 steps and clears redo after a new edit', () => {
    let state = createHistoryState(0);
    for (let value = 1; value <= 60; value += 1) {
      state = historyReducer(state, { type: 'set', value });
    }
    expect(state.past).toHaveLength(50);
    for (let count = 0; count < 50; count += 1) {
      state = historyReducer(state, { type: 'undo' });
    }
    expect(state.present).toBe(10);
    expect(state.future).toHaveLength(50);
    state = historyReducer(state, { type: 'redo' });
    expect(state.present).toBe(11);
    state = historyReducer(state, { type: 'commit', value: 999 });
    expect(state.present).toBe(999);
    expect(state.future).toEqual([]);
  });

  it('supports non-historic replace and full reset', () => {
    let state = createHistoryState('a');
    state = historyReducer(state, { type: 'commit', value: 'b' });
    state = historyReducer(state, { type: 'replace', value: 'B' });
    expect(state.past).toEqual(['a']);
    state = historyReducer(state, { type: 'reset', value: 'fresh' });
    expect(state).toMatchObject({ past: [], present: 'fresh', future: [] });
  });

  it('handles undefined as a legitimate generic history value', () => {
    let state = createHistoryState<string | undefined>(undefined);
    state = historyReducer(state, { type: 'commit', value: 'defined' });
    state = historyReducer(state, { type: 'undo' });
    expect(state.present).toBeUndefined();
    state = historyReducer(state, { type: 'redo' });
    expect(state.present).toBe('defined');
  });
});
