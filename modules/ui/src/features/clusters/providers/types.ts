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

import type {ComponentType} from 'react';
import type {z} from 'zod';
import type {CloudSpec, NodeCloudSpec} from '@/api/generated';
import type {Provider} from '@/lib/clusters';

/** One line of a summary. Lines without a value are left out. */
export type SummaryLine = [label: string, value: string | number | boolean | string[] | undefined | null];

/** A size of machines, for the calculation of the quota. The key and content depend on the provider. */
export type QuotaPayload = Record<string, unknown>;

/** Settings of a cluster at its provider: the step "Settings" of the wizard. */
interface ClusterPart<Values extends object, Spec> {
  /** Checks the form at `cloud`. It is not used when a preset is selected. */
  schema: z.ZodType<Values>;
  /** Checks the form at `cloud` when a preset is selected, for the fields that stay enabled. */
  presetSchema?: z.ZodType<Values>;
  defaults: Values;
  /** Fields at `cloud`. With a preset only fields stay enabled that a preset does not set. */
  Fields?: ComponentType;
  /** More errors by field, which depend on the rest of the cluster. The frame checks them with a preset, too. */
  validate?: (values: Values, cluster: {dualStack: boolean}) => Partial<Record<keyof Values, string>>;
  /** The part of the request at `cluster.spec.cloud.<provider>`. */
  toSpec: (values: Values) => Spec;
  summary?: (spec: Spec) => SummaryLine[];
}

/** Settings of machines at a provider. */
interface NodePart<Values extends object, Spec> {
  schema: z.ZodType<Values>;
  /** New machines, or with `spec` the ones to edit. */
  defaults: (spec?: Spec) => Values;
  /** Fields at `nodes.cloud`. Select a first value where the classic UI does. */
  Fields: ComponentType;
  /** The part of the request at `template.cloud.<provider>`. `cloud` are the settings of the cluster. */
  toSpec: (values: Values, cloud: object) => Spec;
  summary: (spec: Spec) => SummaryLine[];
  /** The selected size for the calculation of the quota. Nothing until it is known. */
  useQuotaPayload: (values: Values) => QuotaPayload | undefined;
  /** The version of the selected operating system image, if the provider knows it. Limits the profiles. */
  useImageVersion?: (values: Values) => string | undefined;
}

/** Everything that is special about a provider in the forms for clusters and machines. */
export interface ProviderForm<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the frame passes the values on without reading them
  ClusterValues extends object = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  NodeValues extends object = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ClusterSpec = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  NodeSpec = any,
> {
  cluster: ClusterPart<ClusterValues, ClusterSpec>;
  /** Missing for providers without machines that KKP manages. */
  nodes?: NodePart<NodeValues, NodeSpec>;
}

/** Checks the types of a provider. */
export const defineProvider = <
  P extends Provider & keyof NodeCloudSpec,
  ClusterValues extends object,
  NodeValues extends object,
>(
  form: ProviderForm<ClusterValues, NodeValues, NonNullable<CloudSpec[P]>, NonNullable<NodeCloudSpec[P]>>,
): ProviderForm => form;
