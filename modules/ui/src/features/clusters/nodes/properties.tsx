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

import {Badge, DescriptionItem, DescriptionList} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import type {TaintSpec} from '@/api/generated';
import type {SummaryLine} from '../providers/types';

interface LabelsProps {
  values?: Record<string, string>;
  /** Shown when there are none. */
  empty?: string;
}

/** Labels or annotations. */
export function Labels({values = {}, empty}: LabelsProps): ReactNode {
  const entries = Object.entries(values);
  return entries.length === 0 ? (
    empty
  ) : (
    <Chips texts={entries.map(([key, value]) => (value ? `${key}: ${value}` : key))} />
  );
}

export const Taints = ({taints = []}: {taints?: TaintSpec[]}): ReactNode =>
  taints.length === 0 ? (
    'No assigned taints'
  ) : (
    <Chips texts={taints.map(({key, value, effect}) => `${key}${value ? `=${value}` : ''}: ${effect}`)} />
  );

const Chips = ({texts}: {texts: string[]}): ReactNode => (
  <span className="flex flex-wrap gap-1">
    {texts.map(text => (
      <Badge key={text} variant="outline" className="h-auto max-w-full whitespace-normal break-all">
        {text}
      </Badge>
    ))}
  </span>
);

/** Leaves out what administrators hide. */
export const visibleAnnotations = (
  annotations: Record<string, string> = {},
  hidden: string[] = [],
): Record<string, string> => Object.fromEntries(Object.entries(annotations).filter(([key]) => !hidden.includes(key)));

export type Property = [term: string, value: ReactNode];

/** What a provider says about its machines. */
export const toProperties = (lines: SummaryLine[] = []): Property[] =>
  lines.map(([term, value]) => [
    term,
    Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value,
  ]);

/** Properties in two columns. Leaves out the ones without a value. */
export function Properties({items, label}: {items: Property[]; label?: string}): ReactNode {
  return (
    <DescriptionList aria-label={label}>
      {items.map(
        ([term, value], i) =>
          (value || value === 0) && (
            // Providers may use a term that is there already.
            <DescriptionItem key={i} term={term}>
              {value}
            </DescriptionItem>
          ),
      )}
    </DescriptionList>
  );
}
