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

import {Button, buttonVariants, Spinner, useTheme} from '@kubermatic/ui-kit';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import type {Cluster} from '@/api/generated';
import {useMe} from '@/data/me';
import type {Screen} from './screen';
import {INITIAL_STATE, openSession, type TerminalSession} from './session';

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** A shell with access to the cluster. */
export function Terminal(props: Props): ReactNode {
  const [attempt, setAttempt] = useState(0);
  const userId = useMe()?.id;
  if (!userId) {
    return null;
  }
  const origin = encodeURIComponent(window.location.origin);
  const loginUrl =
    `/api/v2/kubeconfig/secret?project_id=${props.projectId}&cluster_id=${props.cluster.id}` +
    `&user_id=${userId}&origin=${origin}`;
  return (
    // Every connection starts from scratch.
    <Shell key={attempt} {...props} loginUrl={loginUrl} onReconnect={() => setAttempt(count => count + 1)} />
  );
}

interface ShellProps extends Props {
  loginUrl: string;
  onReconnect: () => void;
}

function Shell({projectId, cluster, loginUrl, onReconnect}: ShellProps): ReactNode {
  const clusterId = cluster.id!;
  // Must not connect again when somebody renames the cluster.
  const [name] = useState(cluster.name);
  const {resolvedTheme} = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const session = useRef<TerminalSession>(undefined);
  const [screen, setScreen] = useState<Screen>();
  const [state, setState] = useState(INITIAL_STATE);
  const [failed, setFailed] = useState(false);
  const {phase, message, needsLogin, expiring, lost} = state;

  useEffect(() => {
    let closed = false;
    let opened: Screen | undefined;
    const loading = import('./screen').then(({createScreen}) => {
      if (!closed && container.current) {
        opened = createScreen(container.current, {
          onInput: (text, cols, rows) => session.current?.send(text, cols, rows),
          onResize: (cols, rows) => session.current?.resize(cols, rows),
        });
        opened.write('Welcome to Web Terminal! Type "help" to get started.\r\n');
        opened.write(`Your KKP cluster in this session is set to \x1b[1;34m${name}\x1b[0m\r\n\r\n`);
        setScreen(opened);
      }
    });
    loading.catch(() => setFailed(true));
    session.current = openSession(projectId, clusterId, {
      onState: setState,
      // Output can arrive before the screen is loaded.
      onOutput: text => void loading.then(() => opened?.write(text)).catch(() => undefined),
      // A browser can block this window. The button to authenticate stays visible.
      onLogin: () => window.open(loginUrl, '_blank', 'noopener,noreferrer'),
    });
    return () => {
      closed = true;
      session.current?.close();
      opened?.dispose();
    };
  }, [projectId, clusterId, name, loginUrl]);

  const running = phase === 'running';
  useEffect(() => {
    if (screen && running) {
      const {cols, rows} = screen.size();
      session.current?.resize(cols, rows);
      screen.focus();
    }
  }, [screen, running]);

  useEffect(() => {
    // The new colours are there after the theme has changed the page.
    const frame = requestAnimationFrame(() => screen?.updateColors());
    return () => cancelAnimationFrame(frame);
  }, [screen, resolvedTheme]);

  const authenticate = (
    <a href={loginUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({size: 'sm'})}>
      Authenticate
    </a>
  );
  const reconnect = (
    <Button size="sm" onClick={onReconnect}>
      Reconnect
    </Button>
  );

  let notice: ReactNode;
  if (needsLogin) {
    notice = (
      <Notice action={authenticate}>
        Session expired. Authenticate again and wait a few seconds for the new kubeconfig to mount.
      </Notice>
    );
  } else if (lost) {
    notice = <Notice action={reconnect}>The connection to your Web Terminal was lost.</Notice>;
  } else if (expiring) {
    const extend = (
      <Button size="sm" onClick={() => session.current?.extend()}>
        Extend Session
      </Button>
    );
    notice = <Notice action={extend}>The web session will expire soon.</Notice>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {running && notice}
      <div className="relative min-h-0 flex-1">
        {/* Always there, so that the screen has the right size from the start. */}
        <div ref={container} className="absolute inset-2 overflow-hidden bg-background text-foreground" />
        {(!running || !screen) && (
          <div
            role="status"
            className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-background p-4 text-center text-sm"
          >
            {failed ? (
              'The web terminal could not be loaded. Reload the page.'
            ) : (
              <>
                {phase !== 'unavailable' && <Spinner label="Opening the web terminal" />}
                {message && <p>{message}</p>}
                {needsLogin && authenticate}
                {phase === 'unavailable' && lost && reconnect}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Notice({action, children}: {action: ReactNode; children: ReactNode}): ReactNode {
  return (
    <div role="status" className="flex flex-wrap items-center gap-4 border-b bg-muted px-4 py-2 text-sm">
      {children}
      {action}
    </div>
  );
}
