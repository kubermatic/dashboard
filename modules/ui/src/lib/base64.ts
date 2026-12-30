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

/** Encodes a text as UTF-8 and base64. */
export function encodeBase64(text: string): string {
  return btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(''));
}

export function decodeBase64(data: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(data), char => char.charCodeAt(0)));
}

/** Accepts line breaks, a missing padding, and the characters for URLs. */
export function isBase64(text: string): boolean {
  const data = text.replace(/\s+/g, '').replace(/={0,2}$/, '');
  return data.length % 4 !== 1 && (/^[\w-]*$/.test(data) || /^[A-Za-z0-9+/]*$/.test(data));
}
