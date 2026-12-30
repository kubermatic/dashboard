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

import {Button, Page, PageContent, PageHeader, Section, Stepper} from '@kubermatic/ui-kit';
import {type ReactNode} from 'react';
import {Link} from 'react-router';

interface WizardPageProps {
  title: string;
  /** The list of clusters. */
  back: {label: string; to: string};
  steps: {value: string; label: string}[];
  /** Index of the current step. */
  step: number;
  /** Prefix of the element IDs. */
  id: string;
  submitLabel: string;
  busy: boolean;
  /** Something is loading or missing that is not a field. */
  blocked?: boolean;
  onBack: () => void;
  /** Goes to the next step, or sends the form in the last one. */
  onNext: () => void;
  children: ReactNode;
}

/** The frame of the wizards for external clusters. */
export function WizardPage(props: WizardPageProps): ReactNode {
  const {title, back, steps, step, id, submitLabel, busy, blocked, onBack, onNext, children} = props;
  const current = steps[step]!;
  const last = step === steps.length - 1;
  return (
    <Page>
      <PageHeader title={title} back={{label: back.label, render: <Link to={back.to} />}} />
      <PageContent>
        <form
          noValidate
          className="flex flex-col gap-6"
          onSubmit={event => {
            event.preventDefault();
            onNext();
          }}
        >
          <Stepper steps={steps} value={current.value} />
          <Section title={current.label}>
            <div className="flex max-w-3xl flex-col gap-4">{children}</div>
          </Section>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" nativeButton={false} render={<Link to={back.to} />}>
              Cancel
            </Button>
            {step > 0 && (
              <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
                Back
              </Button>
            )}
            <Button
              // A new element for every step, so that a double click does not skip one.
              key={current.value}
              type="submit"
              id={last ? `${id}-create-btn` : `${id}-${current.value}-next-btn`}
              disabled={busy || blocked}
              aria-busy={busy}
            >
              {last ? submitLabel : 'Next'}
            </Button>
          </div>
        </form>
      </PageContent>
    </Page>
  );
}
