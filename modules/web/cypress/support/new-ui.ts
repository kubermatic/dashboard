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

import {Config} from '@utils/config';
import {Requests} from '@utils/requests';

const REST_PATHS: Record<string, string> = {
  '/api/v1/ws/admin/settings': '/api/v1/admin/settings',
  '/api/v1/ws/me': '/api/v1/me',
};
const REFRESH_TIME = 2000;

/** Answers like the WebSockets of the API, with data from the mocked REST API. The classic UI has avoidWebsockets for this. */
function mockWebSocket(win: Cypress.AUTWindow): void {
  class MockedWebSocket {
    onmessage?: (event: {data: string}) => void;
    onclose?: () => void;
    private readonly _path: string | undefined;
    private readonly _timer: number;

    constructor(url: string) {
      this._path = REST_PATHS[new URL(url).pathname];
      win.setTimeout(() => this._load());
      this._timer = win.setInterval(() => this._load(), REFRESH_TIME);
    }

    close(): void {
      win.clearInterval(this._timer);
    }

    private async _load(): Promise<void> {
      if (!this._path) {
        return;
      }
      const response = await win.fetch(this._path).catch(() => undefined);
      if (response?.ok) {
        this.onmessage?.({data: await response.text()});
      }
    }
  }

  Object.assign(win, {WebSocket: MockedWebSocket});
}

if (Config.isNewUI() && Config.isAPIMocked()) {
  Requests.listen();
  Cypress.on('window:before:load', win => {
    Requests.wrapFetch(win);
    mockWebSocket(win);
  });

  // Before Cypress removes the mocks.
  afterEach(() => Requests.hold());

  beforeEach(() => {
    cy.intercept('GET', '**/api/v2/providers/*/dc/*/defaultcluster', {body: {}});
  });
}
