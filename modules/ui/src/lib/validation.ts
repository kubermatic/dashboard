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

import {z} from 'zod';

const NO_SPECIAL_CHARACTERS = /^[^|"<>[\]{}`\\';&]+$/;
const LABEL_VALUE = /^[A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?$/;

export const required = z.string().min(1, 'Required');

/** A text without the characters that have a meaning in shells and markup. */
export const plainText = (label: string): z.ZodString =>
  required.regex(NO_SPECIAL_CHARACTERS, `${label} cannot contain special characters like | " < > { } [ ] \` \\ ' ; &`);

export const displayName = plainText('Name');

export const labelValue = required
  .max(63, 'Name cannot be longer than 63 characters.')
  .regex(
    LABEL_VALUE,
    'Only alphanumeric characters, "_", "." and "-" can be used. The first and last character must be alphanumeric.',
  );

const RESOURCE_NAME = /^(?=.{1,63}$)[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;

/** The name of a Kubernetes resource. */
export const resourceName = (label: string): z.ZodString =>
  required.regex(
    RESOURCE_NAME,
    `${label} can only contain alphanumeric characters and dashes (a-z, 0-9 and -). Must not start or end with dash.`,
  );

export const sshPublicKey = required.refine(isSshPublicKey, 'SSH key is invalid. Use the OpenSSH format.');

/** A whole number within limits. */
export const integer = (min: number, max = Number.MAX_SAFE_INTEGER): z.ZodNumber =>
  z.number('Required').int('Whole number expected.').min(min, `Minimum is ${min}.`).max(max, `Maximum is ${max}.`);

const CRON_MACROS = ['@yearly', '@annually', '@monthly', '@weekly', '@daily', '@midnight', '@hourly'];
const CRON_FIELDS: [min: number, max: number, names?: string[]][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12, ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']],
  [0, 6, ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']],
];

export const cronExpression = required.refine(
  isCronExpression,
  'Must match the criteria specified at https://pkg.go.dev/github.com/robfig/cron. Please note that specifying seconds is not supported.',
);

function isCronExpression(value: string): boolean {
  if (CRON_MACROS.includes(value) || value.startsWith('@every ')) {
    return true;
  }
  const fields = value.trim().split(/\s+/);
  return (
    fields.length === CRON_FIELDS.length &&
    CRON_FIELDS.every(([min, max, names = []], i) =>
      fields[i]!.split(',').every(part => {
        const [, from, to = from] = /^(?:\*|(\w+)(?:-(\w+))?)(?:\/0*[1-9]\d*)?$/.exec(part) ?? [undefined, ''];
        const toNumber = (text: string): number => {
          const name = names.indexOf(text.toLowerCase());
          return name >= 0 ? name + min : /^\d+$/.test(text) ? Number(text) : NaN;
        };
        // Nothing before the step means "*".
        return from === undefined || (toNumber(from) >= min && toNumber(to!) <= max && toNumber(from) <= toNumber(to!));
      }),
    )
  );
}

// The key type is also encoded in the key data: https://tools.ietf.org/html/rfc4253#section-6.6
function isSshPublicKey(value: string): boolean {
  const parts = value.trim().split(' ');
  const [type, data] = parts;
  if (!type || !data || parts.length > 3) {
    return false;
  }
  try {
    return atob(data).includes(type);
  } catch {
    return false;
  }
}
