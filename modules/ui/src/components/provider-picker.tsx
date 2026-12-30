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

import {Button, cn} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {providerName} from '@/lib/clusters';
import {ProviderLogo} from './logos';

interface ProviderPickerProps<T extends string> {
  providers: readonly T[];
  value?: string;
  /** Also called for the selected provider, so that a wizard can go on. */
  onChange: (provider: T) => void;
  label?: string;
  idOf?: (provider: T) => string;
}

/** Logos to choose a provider from. */
export function ProviderPicker<T extends string>(props: ProviderPickerProps<T>): ReactNode {
  const {providers, value, onChange, label = 'Provider', idOf} = props;
  return (
    <div
      role="group"
      aria-label={label}
      className="grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,calc(50%-0.25rem)),1fr))] gap-2"
    >
      {providers.map(provider => (
        <Button
          key={provider}
          type="button"
          variant="outline"
          aria-label={providerName(provider)}
          aria-pressed={provider === value}
          className={cn(
            `km-provider-logo-${provider} h-14 min-w-0 px-3`,
            provider === value && 'border-primary ring-2 ring-primary',
          )}
          onClick={() => onChange(provider)}
        >
          {/* The Cypress tests click two levels above the ID. */}
          <span className="w-full">
            <span id={idOf?.(provider)}>
              <ProviderLogo provider={provider} className="mx-auto h-7 w-full max-w-28 object-center" />
            </span>
          </span>
        </Button>
      ))}
    </div>
  );
}
