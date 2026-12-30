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

import {Badge, Button, cn, TooltipContent, TooltipRoot, TooltipTrigger} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {ProviderLogo} from '@/components/logos';
import {providerName} from '@/lib/clusters';

const SHOWN = 5;

interface ProviderBadgesProps {
  /** Disabled providers are pale, with a dashed border. */
  providers: {name: string; enabled: boolean}[];
  /** Opens the full list. Without it, only a tooltip shows the others. */
  onShowAll?: () => void;
}

/** The first providers of a list, and the number of the others. */
export function ProviderBadges({providers, onShowAll}: ProviderBadgesProps): ReactNode {
  const hidden = providers.slice(SHOWN);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {providers.slice(0, SHOWN).map(({name, enabled}) => (
        <Badge key={name} variant={enabled ? 'secondary' : 'outline'} className={enabled ? undefined : 'border-dashed'}>
          <ProviderLogo provider={name} className={cn('h-4 w-16 object-center', !enabled && 'opacity-50')} />
          {!enabled && <span className="sr-only"> (disabled)</span>}
        </Badge>
      ))}
      {hidden.length > 0 && (
        <TooltipRoot>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                aria-label={`${hidden.length} more providers`}
                onClick={event => {
                  event.stopPropagation();
                  onShowAll?.();
                }}
              />
            }
          >
            +{hidden.length}
          </TooltipTrigger>
          <TooltipContent>{hidden.map(({name}) => providerName(name)).join(', ')}</TooltipContent>
        </TooltipRoot>
      )}
    </div>
  );
}
