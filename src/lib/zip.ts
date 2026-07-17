import JSZip from 'jszip';

import type { IssueForm, RepositorySettings } from '../domain/types';
import { createDefaultRepositorySettings } from '../domain/utils';
import {
  type ValidationIssue,
  validateIssueForm,
  validateRepositorySettings,
} from '../domain/validation';
import { serializeIssueForm, serializeRepositoryConfig } from './yaml';

export const ISSUE_MINT_ZIP_FILENAME = 'issue-mint-template.zip';
export const ISSUE_TEMPLATE_DIRECTORY = '.github/ISSUE_TEMPLATE';

export class IssueMintExportError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(
      `Export blocked by ${issues.length} validation ${issues.length === 1 ? 'error' : 'errors'}.`,
    );
    this.name = 'IssueMintExportError';
    this.issues = issues;
  }
}

export async function createTemplateZip(
  form: IssueForm,
  repositorySettings: RepositorySettings = createDefaultRepositorySettings(),
): Promise<Uint8Array> {
  const formResult = validateIssueForm(form);
  const repositoryResult = validateRepositorySettings(repositorySettings);
  const errors = [...formResult.errors, ...repositoryResult.errors];
  if (errors.length > 0) throw new IssueMintExportError(errors);

  const zip = new JSZip();
  const timestamp = new Date('1980-01-01T00:00:00.000Z');
  zip.file(`${ISSUE_TEMPLATE_DIRECTORY}/${form.filename}`, serializeIssueForm(form), {
    date: timestamp,
    createFolders: true,
  });
  zip.file(
    `${ISSUE_TEMPLATE_DIRECTORY}/config.yml`,
    serializeRepositoryConfig(repositorySettings),
    {
      date: timestamp,
      createFolders: true,
    },
  );

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'UNIX',
  });
}

export async function createTemplateZipBlob(
  form: IssueForm,
  repositorySettings?: RepositorySettings,
): Promise<Blob> {
  const bytes = await createTemplateZip(form, repositorySettings);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/zip' });
}

export const generateIssueTemplateZip = createTemplateZip;
