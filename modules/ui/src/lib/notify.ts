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

export type Tone = 'success' | 'error';

export interface Notification {
  id: number;
  tone: Tone;
  message: string;
  at: Date;
}

type Listener = (tone: Tone, message: string) => void;

const HISTORY_LIMIT = 100;
const listeners = new Set<Listener>();
const historyListeners = new Set<() => void>();
let nextId = 1;
let history: readonly Notification[] = [];

const emit = (tone: Tone, message: string): void => {
  history = [{id: nextId++, tone, message, at: new Date()}, ...history].slice(0, HISTORY_LIMIT);
  listeners.forEach(listener => listener(tone, message));
  historyListeners.forEach(listener => listener());
};

/** Shows a message to the user. Works outside of React, for example in the query cache. */
export const notify = {
  success: (message: string): void => emit('success', message),
  error: (message: string): void => emit('error', message),
};

export function onNotification(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The latest notifications since the page was loaded, newest first. */
export const notificationHistory = {
  get: (): readonly Notification[] => history,
  subscribe: (onChange: () => void): (() => void) => {
    historyListeners.add(onChange);
    return () => historyListeners.delete(onChange);
  },
  clear: (): void => {
    history = [];
    historyListeners.forEach(listener => listener());
  },
};
