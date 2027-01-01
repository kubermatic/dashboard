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

const RECONNECT_DELAY_MS = 3_000;

/** Keeps a WebSocket open until the returned function is called. */
export function subscribe<T>(path: string, onMessage: (message: T) => void): () => void {
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const connect = (): void => {
    const origin = window.location.origin.replace(/^http/, 'ws');
    socket = new WebSocket(`${origin}/api/v1/ws${path}`);
    socket.onmessage = event => {
      if (closed) {
        return;
      }
      const message = JSON.parse(event.data as string) as T | null;
      if (message) {
        onMessage(message);
      }
    };
    socket.onclose = () => {
      if (!closed) {
        timer = setTimeout(connect, RECONNECT_DELAY_MS);
      }
    };
  };

  connect();
  return () => {
    closed = true;
    clearTimeout(timer);
    socket?.close();
  };
}
