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

/**
 * Lets the requests of the new UI wait while no mocks are active. Cypress removes the mocks before every test. A request
 * at that moment would get a 404, and the UI would treat a cluster as deleted.
 */
export class Requests {
  private static readonly _resumeEvent = 'km-mocks-ready';
  private static _ready = Promise.resolve();
  private static _resume: (() => void) | undefined;
  /** The requests of the current page that have no answer yet. */
  private static _running = new Set<symbol>();

  /** New requests wait, and the ones on the way still get their mocked answer. */
  static hold(): void {
    // Specs that do not register their mocks with Intercept.init() never resume.
    if (Requests._resume) {
      Requests._ready = new Promise(resolve => (Requests._resume = resolve));
      cy.wrap(null, {log: false}).should(() => expect(Requests._running.size, 'running requests').to.equal(0));
    }
  }

  /** Cypress bundles the support file and the spec separately, so they share the window but not this class. */
  static listen(): void {
    window.addEventListener(Requests._resumeEvent, () => {
      Requests._resume?.();
      Requests._resume = () => undefined;
    });
  }

  static resume(): void {
    window.dispatchEvent(new Event(Requests._resumeEvent));
  }

  static wrapFetch(win: Cypress.AUTWindow): void {
    const originalFetch = win.fetch.bind(win);
    const running = new Set<symbol>();
    Requests._running = running;
    win.fetch = async (...args: Parameters<typeof fetch>) => {
      await Requests._ready;
      const request = Symbol('request');
      running.add(request);
      try {
        return await originalFetch(...args);
      } finally {
        running.delete(request);
      }
    };
  }
}
