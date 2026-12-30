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

import {EmptyState, ErrorState, buttonVariants} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Link, useRouteError} from 'react-router';

export function NotFoundPage(): ReactNode {
  return (
    <EmptyState
      title="Page not found"
      description="The page does not exist, or you do not have access to it."
      action={
        <Link to="/projects" className={buttonVariants()}>
          Go to projects
        </Link>
      }
    />
  );
}

/** Also shown when the code of a page is gone, because the dashboard was updated since the browser loaded it. */
export function ErrorPage(): ReactNode {
  return (
    <ErrorState
      title="This page could not be loaded"
      error={useRouteError()}
      onRetry={() => window.location.reload()}
      retryLabel="Reload"
    />
  );
}
