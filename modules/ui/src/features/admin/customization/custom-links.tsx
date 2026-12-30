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

import {Button, Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import type {CustomLink} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import type {CustomLinkLocation} from '@/lib/custom-links';
import {SavedText, useDraftList} from '../settings-form';

const LOCATIONS: {value: CustomLinkLocation; label: string}[] = [
  {value: 'default', label: 'Sidebar'},
  {value: 'footer', label: 'Footer'},
  {value: 'panel', label: 'Help & Support'},
];

interface CustomLinksProps {
  links?: CustomLink[];
  onSave: (links: CustomLink[]) => void;
}

export function CustomLinks({links, onSave}: CustomLinksProps): ReactNode {
  const {rows, add, update, remove} = useDraftList(links ?? [], {
    isEmpty,
    isValid: list => list.every(({label, url}) => label && url),
    onSave,
  });
  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 && (
        <ul className="flex flex-col gap-4">
          {rows.map((link, index) => (
            <li key={index} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
              <SavedText
                label="Label"
                value={link.label}
                error={!link.label && !isEmpty(link) ? 'Label is required.' : undefined}
                onSave={label => update(index, {label})}
              />
              <SavedText
                label="URL"
                value={link.url}
                error={!link.url && !isEmpty(link) ? 'URL is required.' : undefined}
                onSave={url => update(index, {url})}
              />
              <SavedText label="Icon" value={link.icon} onSave={icon => update(index, {icon})} />
              <div className="flex items-end gap-2">
                <Field label="Location">
                  <Select
                    items={LOCATIONS}
                    value={link.location ?? null}
                    onValueChange={location => location && update(index, {location})}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LOCATIONS.map(({value, label}) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <RowAction
                  label={`Delete link ${link.label ?? ''}`.trim()}
                  icon={<Trash2 />}
                  allowed
                  onClick={() => remove(index)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        className="w-fit"
        disabled={rows.some(isEmpty)}
        onClick={() => add({label: '', url: '', icon: '', location: 'default'})}
      >
        <Plus />
        Add Link
      </Button>
    </div>
  );
}

const isEmpty = ({label, url, icon}: CustomLink): boolean => !label && !url && !icon;
