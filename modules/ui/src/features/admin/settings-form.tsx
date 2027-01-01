// Copyright 2026 The Kubermatic Kubernetes Platform contributors.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import {
  Field,
  Input,
  NumberInput,
  Page,
  PageContent,
  PageHeader,
  Section,
  Spinner,
  Switch,
  TagInput,
} from '@kubermatic/ui-kit';
import {TriangleAlert} from '@kubermatic/ui-kit/icons';
import {useId, useState, type ReactNode} from 'react';
import type {GlobalSettings} from '@/api/generated';
import {useLoadedAdminSettings, usePatchAdminSettings} from '@/data/settings';

interface SettingsPageProps {
  title: string;
  children: (settings: GlobalSettings, patch: ReturnType<typeof usePatchAdminSettings>['patch']) => ReactNode;
}

/** A page with global settings. Every change is saved at once. */
export function SettingsPage({title, children}: SettingsPageProps): ReactNode {
  const settings = useLoadedAdminSettings();
  const {patch} = usePatchAdminSettings();
  return (
    <Page>
      <PageHeader title={title} description="Changes are saved at once." />
      <PageContent className="flex flex-col gap-6">
        {settings ? children(settings, patch) : <Spinner label="Loading the settings" />}
      </PageContent>
    </Page>
  );
}

export function SettingsSection({title, children}: {title: string; children: ReactNode}): ReactNode {
  return (
    <Section title={title}>
      <div className="flex flex-col divide-y">{children}</div>
    </Section>
  );
}

interface SettingProps {
  label: string;
  info?: string;
  /** For example, that a feature is deprecated. */
  warning?: string;
  children: ReactNode;
}

/** One line of a settings page: what it is about, and its controls. */
export function Setting({label, info, warning, children}: SettingProps): ReactNode {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-2 md:gap-8">
      <div className="flex flex-col gap-1">
        <p id={id} className="text-sm font-medium">
          {label}
        </p>
        {info && <p className="text-xs text-muted-foreground">{info}</p>}
        {warning && (
          <p className="flex gap-1 text-xs text-muted-foreground">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {warning}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
    </div>
  );
}

interface ToggleProps {
  id?: string;
  label: string;
  checked?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Toggle({id, label, checked, disabled, onChange}: ToggleProps): ReactNode {
  return (
    <label className="flex w-fit items-center gap-2 text-sm">
      <Switch id={id} checked={!!checked} disabled={disabled} onCheckedChange={next => onChange(next)} />
      {label}
    </label>
  );
}

interface TextProps {
  label: string;
  value?: string;
  error?: string;
  onSave: (value: string) => void;
}

/** A text that is saved when the user leaves the field, or presses Enter. */
export function SavedText({label, value = '', error, onSave}: TextProps): ReactNode {
  // Undefined while the user is not typing, so that changes by others arrive.
  const [draft, setDraft] = useState<string>();
  const save = (): void => {
    if (draft !== undefined && draft !== value) {
      onSave(draft);
    }
    setDraft(undefined);
  };
  return (
    <Field label={label} error={error}>
      <Input
        value={draft ?? value}
        onChange={event => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={event => event.key === 'Enter' && save()}
      />
    </Field>
  );
}

interface NumberProps {
  id?: string;
  label: string;
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onSave: (value: number) => void;
}

/** A number that is saved when the user leaves the field, or uses the buttons. An empty field keeps the old value. */
export function SavedNumber({id, label, value = 0, min = 0, max, step, disabled, onSave}: NumberProps): ReactNode {
  const [draft, setDraft] = useState<number | null>();
  return (
    <Field label={label} required>
      <NumberInput
        id={id}
        className="w-36"
        value={draft === undefined ? value : draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        format={{useGrouping: false, maximumFractionDigits: 0}}
        onValueChange={next => setDraft(next)}
        onValueCommitted={next => {
          setDraft(undefined);
          if (next !== null && next !== value) {
            onSave(next);
          }
        }}
      />
    </Field>
  );
}

interface TagsProps {
  label: string;
  description?: string;
  error?: string;
  value?: string[];
  onChange: (tags: string[]) => void;
}

/** A list of texts without spaces and commas, which separate them. */
export function Tags({label, description, error, value = [], onChange}: TagsProps): ReactNode {
  return (
    <Field label={label} description={description} error={error}>
      <TagInput
        value={value}
        commitKeys={['Enter', ',', ' ']}
        placeholder=""
        onValueChange={tags => onChange([...new Set(tags.flatMap(tag => tag.split(/[,\s]+/)).filter(Boolean))])}
      />
    </Field>
  );
}

interface DraftList<T> {
  rows: T[];
  add: (row: T) => void;
  update: (index: number, change: Partial<T>) => void;
  remove: (index: number) => void;
}

/** Edits a list of a setting, and saves it as a whole as soon as every row is valid. Empty rows are left out. */
export function useDraftList<T extends object>(
  saved: T[],
  {
    isEmpty,
    isValid,
    onSave,
  }: {isEmpty: (row: T) => boolean; isValid: (rows: T[]) => boolean; onSave: (rows: T[]) => void},
): DraftList<T> {
  // Only set while something is missing. Otherwise the saved rows are shown, so that changes by others arrive.
  const [draft, setDraft] = useState<T[]>();
  const rows = draft ?? saved;
  const change = (next: T[]): void => {
    const filled = next.filter(row => !isEmpty(row));
    if (isValid(filled)) {
      setDraft(undefined);
      onSave(filled);
    } else {
      setDraft(next);
    }
  };
  return {
    rows,
    add: row => setDraft([...rows, row]),
    update: (index, values) => change(rows.map((row, other) => (other === index ? {...row, ...values} : row))),
    remove: index => change(rows.filter((_, other) => other !== index)),
  };
}
