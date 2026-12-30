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
import {Alert, Button, Section, ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import {useState, type ReactNode} from 'react';
import type {Datacenter} from '@/api/generated';
import {useDatacenters} from '@/data/datacenters';
import {PROVIDER_KEYS, deprecation, providerName, type Provider} from '@/lib/clusters';
import {StepFooter} from './step-footer';

export interface Place {
  provider: Provider;
  /** Empty until the user has chosen one. */
  datacenter: string;
}

interface ProviderStepProps {
  place?: Place;
  /** Goes to the next step when a datacenter is chosen. */
  onChange: (place: Place) => void;
  onNext: () => void;
  cancelTo: string;
}

export function ProviderStep({place, onChange, onNext, cancelTo}: ProviderStepProps): ReactNode {
  const datacenters = useDatacenters();
  const [isMissing, setMissing] = useState(false);
  const providerOf = ({spec}: Datacenter): string | undefined => spec?.provider;
  const providers = PROVIDER_KEYS.filter(provider => datacenters.data?.some(item => providerOf(item) === provider));
  const offered = datacenters.data?.filter(item => providerOf(item) === place?.provider) ?? [];
  const notice = deprecation(place?.provider);

  return (
    <>
      <Section title="Provider">
        {datacenters.data && providers.length === 0 && (
          <Alert id="km-wizard-seed-warning" tone="warning">
            You need to deploy a seed cluster before you can create user clusters.
          </Alert>
        )}
        <ToggleGroup
          aria-label="Provider"
          className="h-auto w-full flex-wrap justify-start"
          value={place ? [place.provider] : []}
          onValueChange={([provider]) => {
            if (provider) {
              onChange({provider: provider as Provider, datacenter: ''});
            }
          }}
        >
          {providers.map(provider => (
            <ToggleGroupItem key={provider} value={provider} className={`km-provider-logo-${provider}`}>
              {providerName(provider)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {notice && <Alert tone="warning">{notice}</Alert>}
      </Section>
      {offered.length > 0 && place && (
        <Section title="Datacenter">
          <div role="group" aria-label="Datacenter" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {offered.map(({metadata, spec}) => {
              const name = metadata?.name ?? '';
              const selected = name === place.datacenter;
              const {location, zone} = splitLocation(spec?.location);
              return (
                <Button
                  key={name}
                  variant={selected ? 'default' : 'outline'}
                  aria-pressed={selected}
                  className="h-auto min-w-0 justify-start py-2 text-left whitespace-normal"
                  onClick={() => onChange({...place, datacenter: name})}
                >
                  <span className="location flex min-w-0 flex-col">
                    <span>
                      {location} ({spec?.country})
                    </span>
                    {zone && <span className="text-xs">{zone}</span>}
                  </span>
                </Button>
              );
            })}
          </div>
        </Section>
      )}
      {isMissing && !place?.datacenter && <Alert tone="error">Select a provider and a datacenter to continue.</Alert>}
      <StepFooter cancelTo={cancelTo}>
        <Button
          id="km-wizard-provider-next-btn"
          onClick={() => {
            if (place?.datacenter) {
              onNext();
            } else {
              setMissing(true);
            }
          }}
        >
          Next
        </Button>
      </StepFooter>
    </>
  );
}

/** Texts like "Frankfurt (fra1)" or "EU - Frankfurt" name a location and a zone. */
export function splitLocation(text = ''): {location: string; zone: string} {
  const [, before = '', inside] = /^([^(]*)(?:\((.*)\))?/.exec(text) ?? [];
  const split = (part: string): [string, string | undefined] => {
    const [first = '', ...rest] = part.split(' - ');
    return [first, rest.length ? rest.join(' - ') : undefined];
  };
  const [location, zone] = split(before);
  return {location: location.replace('Azure', '').trim(), zone: (inside ?? zone ?? '').trim()};
}
