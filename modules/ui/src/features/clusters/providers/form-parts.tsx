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

import type {ComboboxItem} from '@kubermatic/ui-kit';
import {useEffect, useRef, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import type {OperatingSystem} from '../nodes/form';

interface FieldGroupProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

/** Fields of a provider that belong together. */
export function FieldGroup({title, description, children}: FieldGroupProps): ReactNode {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-2 text-sm font-medium">{title}</legend>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
      {children}
    </fieldset>
  );
}

/** A required whole number. */
export const atLeast = (min: number): z.ZodNumber =>
  z.number('Required').int('Must be a whole number').min(min, `Must be at least ${min}`);

export const nameOptions = (list: readonly {name?: string}[] = []): ComboboxItem[] =>
  list.map(({name = ''}) => ({value: name, label: name}));

/**
 * Keeps the image of machines in line with their operating system: another system gets its image from the datacenter,
 * and the first one gets back what it had. Nothing happens without `images`. They must not be a new object each time.
 */
export function useImageOfSystem(name: `nodes.cloud.${string}`, images?: Record<string, string>): void {
  const {control, getValues, setValue} = useFormContext<{nodes: {os: OperatingSystem | ''; cloud: object}}>();
  const os = useWatch({control, name: 'nodes.os'});
  const field = name as 'nodes.cloud';
  const read = (): string => getValues(field) as unknown as string;
  const first = useRef({os, image: read()});
  const lastOs = useRef(os);

  useEffect(() => {
    const image = getValues(field) as unknown as string;
    if (!images || (os === lastOs.current && image)) {
      return;
    }
    lastOs.current = os;
    const next = (os === first.current.os && first.current.image) || images[os] || '';
    if (next !== image) {
      setValue(field, next as unknown as object, {shouldDirty: true, shouldValidate: !!next});
    }
  }, [os, images, field, getValues, setValue]);
}
