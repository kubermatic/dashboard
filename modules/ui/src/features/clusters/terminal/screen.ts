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

import {FitAddon} from '@xterm/addon-fit';
import {Terminal} from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';

const RESIZE_DELAY_MS = 100;

export interface Screen {
  write: (text: string) => void;
  focus: () => void;
  size: () => {cols: number; rows: number};
  /** Takes over the colours of the container. */
  updateColors: () => void;
  dispose: () => void;
}

interface Handlers {
  onInput: (text: string, cols: number, rows: number) => void;
  onResize: (cols: number, rows: number) => void;
}

/** The part that needs xterm. It is loaded when somebody opens a terminal. */
export function createScreen(container: HTMLElement, {onInput, onResize}: Handlers): Screen {
  const terminal = new Terminal({
    cols: 80,
    rows: 25,
    fontSize: 14,
    fontFamily: 'Consolas, "Courier New", monospace',
    theme: colorsOf(container),
    // Programs choose colours for a dark background, but the theme can be light.
    minimumContrastRatio: 4.5,
  });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  terminal.open(container);
  terminal.onData(text => onInput(text, terminal.cols, terminal.rows));
  terminal.onResize(({cols, rows}) => onResize(cols, rows));
  // Ctrl+C has to reach the shell. Pasting works without help.
  terminal.attachCustomKeyEventHandler(event => {
    const copies = event.ctrlKey && event.shiftKey && event.code === 'KeyC' && terminal.hasSelection();
    if (copies && event.type === 'keydown') {
      event.preventDefault();
      void navigator.clipboard.writeText(terminal.getSelection());
    }
    return !copies;
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => fit.fit(), RESIZE_DELAY_MS);
  });
  observer.observe(container);

  return {
    write: text => terminal.write(text),
    focus: () => terminal.focus(),
    size: () => ({cols: terminal.cols, rows: terminal.rows}),
    updateColors: () => (terminal.options.theme = colorsOf(container)),
    dispose: () => {
      clearTimeout(timer);
      observer.disconnect();
      terminal.dispose();
    },
  };
}

function colorsOf(container: HTMLElement): Terminal['options']['theme'] {
  const {color, backgroundColor} = getComputedStyle(container);
  return {
    foreground: color,
    background: backgroundColor,
    cursor: color,
    cursorAccent: backgroundColor,
    selectionBackground: color,
    selectionForeground: backgroundColor,
  };
}
