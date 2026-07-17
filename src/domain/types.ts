export const ISSUE_FIELD_TYPES = [
  'markdown',
  'input',
  'textarea',
  'dropdown',
  'checkboxes',
] as const;

export type IssueFieldType = (typeof ISSUE_FIELD_TYPES)[number];

export interface MarkdownField {
  readonly uid: string;
  readonly type: 'markdown';
  attributes: {
    value: string;
  };
}

export interface FieldValidations {
  required: boolean;
}

export interface InputField {
  readonly uid: string;
  readonly type: 'input';
  id: string;
  attributes: {
    label: string;
    description: string;
    placeholder: string;
    value: string;
  };
  validations: FieldValidations;
}

export interface TextareaField {
  readonly uid: string;
  readonly type: 'textarea';
  id: string;
  attributes: {
    label: string;
    description: string;
    placeholder: string;
    value: string;
    render: string;
  };
  validations: FieldValidations;
}

export interface DropdownField {
  readonly uid: string;
  readonly type: 'dropdown';
  id: string;
  attributes: {
    label: string;
    description: string;
    options: string[];
    multiple: boolean;
  };
  validations: FieldValidations;
}

export interface CheckboxOption {
  readonly uid: string;
  label: string;
  required: boolean;
}

export interface CheckboxesField {
  readonly uid: string;
  readonly type: 'checkboxes';
  id: string;
  attributes: {
    label: string;
    description: string;
    options: CheckboxOption[];
  };
}

export type IssueField =
  MarkdownField | InputField | TextareaField | DropdownField | CheckboxesField;

export interface IssueForm {
  /** Internal editor identity. It is never emitted to YAML. */
  readonly uid: string;
  filename: string;
  name: string;
  description: string;
  title: string;
  labels: string[];
  assignees: string[];
  body: IssueField[];
}

export interface ContactLink {
  /** Internal editor identity. It is never emitted to config.yml. */
  readonly uid: string;
  name: string;
  url: string;
  about: string;
}

export interface RepositorySettings {
  blankIssuesEnabled: boolean;
  contactLinks: ContactLink[];
}

export type AppLanguage = 'en' | 'zh';
export type AppTheme = 'light' | 'dark';

export interface AppPreferences {
  language: AppLanguage;
  theme: AppTheme;
  repositorySettings: RepositorySettings;
}

export interface PersistedState extends AppPreferences {
  version: 1;
  form: IssueForm;
}

export type PresetId = 'bug-report' | 'feature-request' | 'documentation';
