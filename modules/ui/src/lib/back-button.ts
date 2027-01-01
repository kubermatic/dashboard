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

import {useEffect, useEffectEvent} from 'react';
import {useBlocker} from 'react-router';
import {stepOf} from './wizard-step';

const OPEN_DIALOG = ':is([data-slot=dialog-content], [data-slot=drawer-content])[data-open]';
const hasOpenDialog = (): boolean => !!document.querySelector(OPEN_DIALOG);

/** What the back button does in the open dialog, instead of closing it. */
const handlers: (() => void)[] = [];

/** While active, the back button of the browser calls this instead of closing the dialog. */
export function useDialogBack(isActive: boolean, onBack: () => void): void {
  const goBack = useEffectEvent(onBack);
  useEffect(() => {
    if (!isActive) {
      return;
    }
    const handler = (): void => goBack();
    handlers.push(handler);
    return () => void handlers.splice(handlers.indexOf(handler), 1);
  }, [isActive]);
}

/**
 * Handles the back button of the browser where it should not leave the page. Used once, because the router allows only
 * one blocker.
 *
 * - It closes an open dialog.
 * - In a wizard only its own button goes forward, because that one checks the entries.
 */
export function useBackButton(): void {
  const blocker = useBlocker(
    ({currentLocation, nextLocation, historyAction}) =>
      historyAction === 'POP' &&
      (hasOpenDialog() ||
        (currentLocation.pathname === nextLocation.pathname && stepOf(nextLocation) > stepOf(currentLocation))),
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') {
      return;
    }
    blocker.reset();
    if (hasOpenDialog()) {
      const handler = handlers.at(-1);
      if (handler) {
        handler();
      } else {
        // Every dialog knows whether it may be closed now, for example not while it is saving.
        document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));
      }
    }
  }, [blocker]);
}
