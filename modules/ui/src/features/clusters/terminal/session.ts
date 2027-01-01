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

/** What the server sends and accepts. */
interface Frame {
  Op: string;
  Data?: string;
  Cols?: number;
  Rows?: number;
}

export interface TerminalState {
  phase: 'starting' | 'running' | 'unavailable';
  /** Why the terminal is not there yet, or not at all. */
  message?: string;
  /** The user has to sign in again, so that the terminal gets a new kubeconfig. */
  needsLogin: boolean;
  /** The server ends the session soon. */
  expiring: boolean;
  /** The connection was closed. */
  lost: boolean;
}

export const INITIAL_STATE: TerminalState = {phase: 'starting', needsLogin: false, expiring: false, lost: false};

interface Handlers {
  onState: (state: TerminalState) => void;
  onOutput: (text: string) => void;
  /** Signing in is needed before the terminal can start. Called once. */
  onLogin: () => void;
}

export interface TerminalSession {
  send: (text: string, cols: number, rows: number) => void;
  resize: (cols: number, rows: number) => void;
  /** Asks for more time. */
  extend: () => void;
  close: () => void;
}

const MAX_SESSIONS = 5;
const MAX_REFRESHES = 48;

const UNAVAILABLE: Record<string, string | undefined> = {
  WEBTERMINAL_POD_FAILED: 'The Web Terminal pod could not be started. Try again later or contact your administrator.',
  WEBTERMINAL_AUTHENTICATION_UNSUPPORTED:
    'The web terminal is not available for this cluster, because the cluster uses a custom authentication configuration.',
  WEBTERMINAL_AUTHENTICATION_DISABLED:
    'The web terminal is not available, because user clusters do not accept KKP logins. An administrator has to enable the OpenIDAuthPlugin feature gate.',
  WEBTERMINAL_EMAIL_NOT_VERIFIED:
    'The web terminal is not available, because the email address of your login is not verified.',
};

/** Connects to the shell of a cluster. */
export function openSession(projectId: string, clusterId: string, handlers: Handlers): TerminalSession {
  const origin = window.location.origin.replace(/^http/, 'ws');
  const socket = new WebSocket(`${origin}/api/v1/ws/projects/${projectId}/clusters/${clusterId}/terminal`);
  let state = INITIAL_STATE;
  let loginRequested = false;

  const update = (change: Partial<TerminalState>): void => {
    state = {...state, ...change};
    handlers.onState(state);
  };
  const send = (frame: Frame): void => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(frame));
    }
  };

  const onMessage = (code: string): void => {
    switch (code) {
      case 'PING':
        // Keeps the connection open.
        send({Op: 'msg', Data: 'PONG'});
        break;
      case 'KUBECONFIG_SECRET_MISSING':
        update({needsLogin: true, message: 'Please wait, authenticate in order to access web terminal...'});
        if (!loginRequested) {
          loginRequested = true;
          handlers.onLogin();
        }
        break;
      case 'KUBECONFIG_SECRET_INVALID':
      case 'WEBTERMINAL_TOKEN_EXPIRED':
        update({needsLogin: true, message: 'Session expired. Authenticate again to access the web terminal.'});
        break;
      case 'WEBTERMINAL_TOKEN_VALID':
        update({needsLogin: false});
        break;
      case 'WEBTERMINAL_POD_PENDING':
        update({needsLogin: false, message: 'Please wait, provisioning your Web Terminal pod...'});
        break;
      case 'CONNECTION_POOL_EXCEEDED': {
        const text = `Oops! There could be ${MAX_SESSIONS} concurrent session per user. Please either discard or close other sessions`;
        if (state.phase === 'running') {
          handlers.onOutput(text);
        } else {
          update({phase: 'unavailable', message: text});
        }
        break;
      }
      case 'REFRESHES_LIMIT_EXCEEDED':
        handlers.onOutput(
          `Oops! Max limit of ${MAX_REFRESHES} refreshes is reached. You are not allowed to extend the session.\r\n`,
        );
        break;
      default:
        if (UNAVAILABLE[code]) {
          update({phase: 'unavailable', needsLogin: false, message: UNAVAILABLE[code]});
        }
    }
  };

  socket.onmessage = event => {
    const {Op, Data = ''} = JSON.parse(event.data as string) as Frame;
    if (Op === 'stdout') {
      if (state.phase !== 'running') {
        update({phase: 'running', needsLogin: false});
      }
      handlers.onOutput(Data);
    } else if (Op === 'expiration') {
      update({expiring: true});
    } else if (Op === 'msg') {
      onMessage(Data);
    }
  };
  socket.onclose = () =>
    update({
      lost: true,
      // Closed before it started, for example because the request was refused.
      ...(state.phase === 'starting' && {
        phase: 'unavailable',
        needsLogin: false,
        message: 'The web terminal could not be opened. Try again later or contact your administrator.',
      }),
    });

  return {
    send: (text, cols, rows) => send({Op: 'stdin', Data: text, Cols: cols, Rows: rows}),
    resize: (cols, rows) => send({Op: 'resize', Cols: cols, Rows: rows}),
    extend: () => {
      send({Op: 'refresh'});
      update({expiring: false});
    },
    close: () => {
      socket.onmessage = null;
      socket.onclose = null;
      socket.close();
    },
  };
}
