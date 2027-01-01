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

import {QueryClientProvider} from '@tanstack/react-query';
import {render, waitFor} from '@testing-library/react';
import {http, HttpResponse, type JsonBodyType} from 'msw';
import type {ReactNode} from 'react';
import {expect} from 'vitest';
import {FormProvider, useForm, useWatch, type UseFormReturn} from 'react-hook-form';
import {createQueryClient} from '@/api/query';
import type {DatacenterSpec, GlobalSettings} from '@/api/generated';
import {CloudContext, type Cloud} from '@/features/clusters/providers/cloud';
import type {ProviderForm, QuotaPayload} from '@/features/clusters/providers/types';
import {ADMIN_SETTINGS} from '@/data/settings';
import {server} from './server';

/** Sent with every request. */
const OTHER_HEADERS = /^(accept.*|authorization|connection|cookie|host|sec-.*|user-agent)$/;

interface Options {
  /** Values of the step "Settings", or the settings of the existing cluster in the same form. */
  cloud?: object;
  /** Machines to edit. */
  nodeSpec?: object;
  os?: string;
  datacenter?: DatacenterSpec;
  preset?: string;
  clusterId?: string;
  dualStack?: boolean;
  /** More of the context, such as a preset with details. */
  context?: Partial<Cloud>;
  settings?: GlobalSettings;
  /** Answers by the last part of the path. Others are empty lists. */
  answers: Record<string, JsonBodyType>;
}

interface Values {
  cloud: object;
  nodes: {os: string; cloud: object};
}

/** Renders the fields of a provider for a cluster and its machines, without the rest of the wizard. */
export function renderProvider(name: string, provider: ProviderForm, options: Options) {
  const {preset, clusterId, dualStack = false, answers} = options;
  const lookups: [path: string, headers: Record<string, string>][] = [];
  server.use(
    http.get('*/api/v2/*', ({request}) => {
      const {pathname, search} = new URL(request.url);
      const headers = Object.fromEntries([...request.headers].filter(([name]) => !OTHER_HEADERS.test(name)));
      lookups.push([pathname + search, headers]);
      return HttpResponse.json(answers[pathname.split('/').at(-1)!] ?? []);
    }),
  );

  let form!: UseFormReturn<Values>;
  let quota: QuotaPayload | undefined;
  const nodes = provider.nodes!;

  function Quota(): ReactNode {
    quota = nodes.useQuotaPayload(useWatch({control: form.control, name: 'nodes.cloud'}));
    return null;
  }

  function Form(): ReactNode {
    form = useForm<Values>({
      defaultValues: {
        cloud: {...provider.cluster.defaults, ...options.cloud},
        nodes: {os: options.os ?? '', cloud: nodes.defaults(options.nodeSpec)},
      },
    });
    const spec = provider.cluster.toSpec(useWatch({control: form.control, name: 'cloud'})) as object;
    const datacenter = {metadata: {name: `dc-${name}`}, spec: options.datacenter};
    const {Fields} = provider.cluster;
    return (
      <CloudContext
        value={{
          projectId: 'p1',
          clusterId,
          datacenter,
          preset: preset ? {name: preset} : undefined,
          spec,
          dualStack,
          ...options.context,
        }}
      >
        <FormProvider {...form}>
          {!clusterId && Fields && <Fields />}
          <nodes.Fields />
          <Quota />
        </FormProvider>
      </CloudContext>
    );
  }

  const queryClient = createQueryClient(() => false);
  queryClient.setQueryData(ADMIN_SETTINGS, options.settings);
  render(
    <QueryClientProvider client={queryClient}>
      <Form />
    </QueryClientProvider>,
  );

  const cloudSpec = () => provider.cluster.toSpec(form.getValues('cloud')) as object;
  return {
    lookups,
    form: () => form,
    cloudSpec,
    nodeSpec: () => nodes.toSpec(form.getValues('nodes.cloud'), cloudSpec()) as object,
    quota: () => quota,
    /** Waits until the first values are selected and the machines are valid. */
    ready: () =>
      waitFor(() => expect(nodes.schema.safeParse(form.getValues('nodes.cloud')).error?.issues).toBeUndefined()),
  };
}

/** The lookups of a recording, without repetitions and in a fixed order. */
export function distinctLookups(lookups: readonly [string, Record<string, string>][], provider: string): string[] {
  const texts = lookups
    .filter(([url]) => url.includes(`/providers/${provider}/`) && !/presets|versions|defaultcluster/.test(url))
    .map(([url, headers]) => `${url} ${JSON.stringify(Object.entries(headers).toSorted())}`);
  return [...new Set(texts)].toSorted();
}
