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

import {act, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach, expect, it, vi} from 'vitest';
import {openPage, renderPart} from '@/test/render';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {INITIAL_STATE, openSession, type TerminalState} from './session';
import {TerminalPanel} from './terminal-panel';

class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: unknown[] = [];
  onmessage: ((event: {data: string}) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(readonly url: string) {
    if (url.endsWith('/terminal')) {
      FakeSocket.all.push(this);
    }
  }
  send(text: string): void {
    this.sent.push(JSON.parse(text));
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  receive(Op: string, Data = ''): void {
    act(() => this.onmessage?.({data: JSON.stringify({Op, Data})}));
  }
}

const shell = vi.hoisted(() => ({
  text: '',
  disposed: 0,
  input: undefined as ((text: string, cols: number, rows: number) => void) | undefined,
}));

vi.mock('./screen', () => ({
  createScreen: (_: HTMLElement, {onInput}: {onInput: typeof shell.input}) => {
    shell.input = onInput;
    return {
      write: (text: string) => (shell.text += text),
      focus: vi.fn(),
      size: () => ({cols: 100, rows: 30}),
      updateColors: vi.fn(),
      dispose: () => (shell.disposed += 1),
    };
  },
}));

beforeEach(() => {
  FakeSocket.all = [];
  Object.assign(shell, {text: '', disposed: 0});
  vi.stubGlobal('WebSocket', FakeSocket);
});

const socket = (): FakeSocket => FakeSocket.all.at(-1)!;

function start(): {
  states: TerminalState[];
  output: string[];
  onLogin: () => void;
  session: ReturnType<typeof openSession>;
} {
  const states: TerminalState[] = [];
  const output: string[] = [];
  const onLogin = vi.fn();
  const session = openSession('p1', 'c1', {
    onState: state => states.push(state),
    onOutput: text => output.push(text),
    onLogin,
  });
  return {states, output, onLogin, session};
}

it('follows the messages of the server until the shell is there', () => {
  const {states, output, onLogin, session} = start();
  expect(socket().url).toBe('wss://kkp.example.com/api/v1/ws/projects/p1/clusters/c1/terminal');
  socket().receive('msg', 'KUBECONFIG_SECRET_MISSING');
  socket().receive('msg', 'KUBECONFIG_SECRET_MISSING');
  expect(onLogin).toHaveBeenCalledTimes(1);
  expect(states.at(-1)).toMatchObject({phase: 'starting', needsLogin: true});
  socket().receive('msg', 'WEBTERMINAL_POD_PENDING');
  expect(states.at(-1)).toMatchObject({needsLogin: false, message: expect.stringContaining('provisioning') as string});
  socket().receive('msg', 'PING');
  socket().receive('stdout', '$ ');
  expect(states.at(-1)?.phase).toBe('running');
  session.send('ls\r', 100, 30);
  session.resize(90, 20);
  session.extend();
  expect(socket().sent).toEqual([
    {Op: 'msg', Data: 'PONG'},
    {Op: 'stdin', Data: 'ls\r', Cols: 100, Rows: 30},
    {Op: 'resize', Cols: 90, Rows: 20},
    {Op: 'refresh'},
  ]);
  socket().receive('msg', 'WEBTERMINAL_TOKEN_EXPIRED');
  expect(states.at(-1)?.needsLogin).toBe(true);
  socket().receive('msg', 'WEBTERMINAL_TOKEN_VALID');
  expect(states.at(-1)?.needsLogin).toBe(false);
  socket().receive('msg', 'CONNECTION_POOL_EXCEEDED');
  socket().receive('msg', 'REFRESHES_LIMIT_EXCEEDED');
  expect(output.join()).toMatch(/^\$ ,.*5 concurrent session.*48 refreshes/s);
  socket().close();
  expect(states.at(-1)).toMatchObject({phase: 'running', lost: true});
  session.send('x', 1, 1);
  expect(socket().sent).toHaveLength(4);
});

it.each([
  ['CONNECTION_POOL_EXCEEDED', '5 concurrent session'],
  ['WEBTERMINAL_POD_FAILED', 'could not be started'],
  ['WEBTERMINAL_AUTHENTICATION_UNSUPPORTED', 'custom authentication configuration'],
  ['WEBTERMINAL_AUTHENTICATION_DISABLED', 'OpenIDAuthPlugin'],
  ['WEBTERMINAL_EMAIL_NOT_VERIFIED', 'not verified'],
  ['PING', 'could not be opened'],
])('tells why there is no shell after %s', (code, reason) => {
  const {states} = start();
  socket().receive('msg', code);
  socket().close();
  expect(states.at(-1)).toMatchObject({phase: 'unavailable', lost: true});
  expect(states.at(-1)?.message).toContain(reason);
});

it('says nothing after the terminal is closed', () => {
  const {states, session} = start();
  session.close();
  expect(states).toEqual([]);
  expect(INITIAL_STATE.lost).toBe(false);
});

it('shows a shell with what it needs from the user', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const onClose = vi.fn();
  const user = userEvent.setup();
  renderPart(<TerminalPanel projectId="p1" cluster={CLUSTER} onClose={onClose} />);
  await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
  socket().receive('msg', 'KUBECONFIG_SECRET_MISSING');
  const login = await screen.findByRole('link', {name: 'Authenticate'});
  const url = login.getAttribute('href');
  expect(url).toMatch(
    /^\/api\/v2\/kubeconfig\/secret\?project_id=p1&cluster_id=c1&user_id=[^&]+&origin=https%3A%2F%2Fkkp.example.com$/,
  );
  expect(open).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');

  socket().receive('stdout', '$ ');
  await waitFor(() => expect(shell.text).toMatch(/set to .*web.*\$ $/s));
  await waitFor(() => expect(socket().sent).toContainEqual({Op: 'resize', Cols: 100, Rows: 30}));
  expect(screen.queryByRole('link', {name: 'Authenticate'})).not.toBeInTheDocument();
  shell.input?.('ls', 100, 30);
  expect(socket().sent).toContainEqual({Op: 'stdin', Data: 'ls', Cols: 100, Rows: 30});

  socket().receive('expiration', '2026-01-01T00:00:00Z');
  await user.click(await screen.findByRole('button', {name: 'Extend Session'}));
  expect(socket().sent).toContainEqual({Op: 'refresh'});
  expect(screen.queryByText('The web session will expire soon.')).not.toBeInTheDocument();

  act(() => socket().close());
  expect(await screen.findByText('The connection to your Web Terminal was lost.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Reconnect'}));
  await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
  expect(shell.disposed).toBe(1);

  expect(screen.getByRole('link', {name: 'Maximize terminal'})).toHaveAttribute(
    'href',
    '/projects/p1/clusters/c1/terminal',
  );
  await user.click(screen.getByRole('button', {name: 'Close terminal'}));
  expect(onClose).toHaveBeenCalled();
});

it('has a page of its own', async () => {
  clusterAnswers({'': {id: 'c1', name: 'web', spec: {}}});
  openPage('/projects/p1/clusters/c1/terminal');
  expect(await screen.findByRole('heading', {name: 'Web Terminal of web'})).toBeInTheDocument();
  await waitFor(() => expect(socket().url).toContain(API.replace('/api/v2', '/api/v1/ws')));
});
