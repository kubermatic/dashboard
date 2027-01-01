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

import {buttonVariants} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Navigate} from 'react-router';
import {isAuthenticated, loginUrl} from '@/api/session';
import {useAppConfig} from '@/config/config';

export function FrontPage(): ReactNode {
  const {branding = {}} = useAppConfig().config;
  if (isAuthenticated()) {
    return <Navigate to="/projects" state={{fromLogin: true}} replace />;
  }
  return (
    <main
      className="dark flex min-h-screen flex-col items-center justify-center gap-8 bg-background bg-cover bg-center text-foreground"
      style={{backgroundImage: `url(${JSON.stringify(branding.background_url || '/assets/images/branding/bg.svg')})`}}
    >
      <h1 className="text-center text-4xl font-medium">{branding.tagline || 'Scale Apps with One Click'}</h1>
      <a id="login-button" href={loginUrl()} className={buttonVariants({size: 'lg'})}>
        Sign in
      </a>
    </main>
  );
}
