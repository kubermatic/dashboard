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

const INVALID_CREDENTIALS = 'Invalid credentials provided';

// Errors that are expected in normal operation and must not be shown.
const SILENCED_MESSAGES = [
  'external cluster functionality',
  'configs.config.gatekeeper.sh "config" not found',
  'missing refresh_token cookie',
];

const SILENCED_ENDPOINTS = [
  'providers/gke/validatecredentials',
  'presets?name=',
  'applicationdefinitions/cluster-autoscaler',
];

const FRIENDLY_MESSAGES: [RegExp, string][] = [
  [/"AccessKeyId" is not valid/i, INVALID_CREDENTIALS],
  [/InvalidAccessKeySecret/i, INVALID_CREDENTIALS],
  [/Unauthorized/i, INVALID_CREDENTIALS],
  [/validate the provided access credentials/i, INVALID_CREDENTIALS],
  [/Unable to authenticate you/i, INVALID_CREDENTIALS],
  [/Authentication failed/i, INVALID_CREDENTIALS],
  [/couldn't get auth client/i, INVALID_CREDENTIALS],
  [/Invalid authentication token/i, INVALID_CREDENTIALS],
  [/Cannot complete login due to an incorrect user name or password/i, INVALID_CREDENTIALS],
  [/Check to make sure you have the correct tenant ID/i, 'Invalid tenant ID provided'],
  [/Invalid client secret is provided/i, 'Invalid client secret provided'],
  [/The provided subscription identifier .* is malformed or invalid/i, 'Invalid subscription ID provided'],
  [
    /You may have sent your authentication request to the wrong tenant/i,
    'Invalid credentials provided or provided user credentials do not belong to this tenant',
  ],
  [/failed to list.*Resource group.*could not be found/i, 'Invalid resource group provided'],
  [/failed to retrieve temporary AWS credentials for assumed role/i, 'Invalid AssumeRole information provided'],
];

export class ApiError extends Error {
  readonly status: number;
  readonly silent: boolean;

  constructor(message: string, status: number, silent = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.silent = silent;
  }
}

export function toApiError(body: unknown, response?: Response, request?: Request): ApiError {
  const raw = readMessage(body) || response?.statusText || 'The server could not be reached';
  const silent =
    SILENCED_MESSAGES.some(message => raw.includes(message)) ||
    SILENCED_ENDPOINTS.some(endpoint => request?.url.includes(endpoint));
  const friendly = FRIENDLY_MESSAGES.find(([pattern]) => pattern.test(raw))?.[1];
  return new ApiError(friendly ?? raw, response?.status ?? 0, silent);
}

function readMessage(body: unknown): string {
  if (typeof body === 'string') {
    return body.trim();
  }
  if (body instanceof Error) {
    return body.message;
  }
  const error = (body as {error?: {message?: string}} | undefined)?.error;
  return error?.message ?? '';
}
