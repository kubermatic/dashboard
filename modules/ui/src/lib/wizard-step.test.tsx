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

import {render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {act, StrictMode, type ReactNode} from 'react';
import {createMemoryRouter, RouterProvider} from 'react-router';
import {expect, it} from 'vitest';
import {useBackButton} from './back-button';
import {useWizardStep} from './wizard-step';

function Wizard(): ReactNode {
  useBackButton();
  const [step, setStep] = useWizardStep();
  return (
    <>
      <p>Step {step}</p>
      <button onClick={() => setStep(step + 1)}>Next</button>
      <button onClick={() => setStep(step - 1)}>Back</button>
    </>
  );
}

function open(entries: Parameters<typeof createMemoryRouter>[1]) {
  const router = createMemoryRouter(
    [
      {path: '/wizard', element: <Wizard />},
      {path: '/list', element: 'List'},
    ],
    entries,
  );
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return router;
}

it('does not go two steps with a double click', async () => {
  open({initialEntries: ['/list', '/wizard?id=1']});
  await act(() => screen.getByRole('button', {name: 'Next'}).click());
  expect(await screen.findByText('Step 1')).toBeInTheDocument();
  await userEvent.dblClick(screen.getByRole('button', {name: 'Next'}));
  await screen.findByText(/Step [23]/);

  // Two clicks before the page has changed.
  const step = Number(screen.getByText(/Step/).textContent!.slice(5));
  await act(() => {
    screen.getByRole('button', {name: 'Back'}).click();
    screen.getByRole('button', {name: 'Back'}).click();
  });
  expect(await screen.findByText(`Step ${step - 1}`)).toBeInTheDocument();
});

it('returns to the first step after a reload, and not further', async () => {
  const at = (step: number) => ({pathname: '/wizard', state: {mode: 'm', wizard: 'before the reload', step}});
  const router = open({initialEntries: ['/list', {pathname: '/wizard', state: {mode: 'm'}}, at(1), at(2)]});
  expect(screen.getByText('Step 0')).toBeInTheDocument();
  await waitFor(() => expect(router.state.location.state).toEqual({mode: 'm'}));
  expect(router.state.location.pathname).toBe('/wizard');
  // The old steps are not offered with the forward button either.
  await act(() => router.navigate(1));
  expect(router.state.location.state).toEqual({mode: 'm'});
  await act(() => router.navigate(-1));
  expect(await screen.findByText('List')).toBeInTheDocument();
});
