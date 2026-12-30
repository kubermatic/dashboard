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

import {Page, PageContent, PageHeader, useTheme} from '@kubermatic/ui-kit';
import {useEffect, useRef, type ReactNode} from 'react';
import {Link} from 'react-router';
import SwaggerUI from 'swagger-ui-dist/swagger-ui-es-bundle.js';
import 'swagger-ui-dist/swagger-ui.css';

export function ApiDocsPage(): ReactNode {
  const container = useRef<HTMLDivElement>(null);
  const {resolvedTheme} = useTheme();

  useEffect(() => {
    SwaggerUI({
      domNode: container.current,
      deepLinking: true,
      displayRequestDuration: true,
      filter: true,
      tryItOutEnabled: true,
      requestSnippetsEnabled: true,
      url: `${window.location.origin}/api/swagger.json`,
    });
  }, []);

  useEffect(() => {
    // The class that Swagger UI's own dark styles depend on.
    document.documentElement.classList.toggle('dark-mode', resolvedTheme === 'dark');
    return () => document.documentElement.classList.remove('dark-mode');
  }, [resolvedTheme]);

  return (
    <Page>
      <PageHeader title="API Documentation" back={{label: 'Go Back', render: <Link to="/projects" />}} />
      <PageContent>
        <div ref={container} id="km-swagger-container" />
      </PageContent>
    </Page>
  );
}
