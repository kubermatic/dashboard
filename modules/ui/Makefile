# Copyright 2026 The Kubermatic Kubernetes Platform contributors.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

SHELL = /bin/bash -eu -o pipefail
export KUBERMATIC_EDITION ?= ee

.PHONY: install
install:
	npm ci

# The image serves this directory under /ui/, next to the classic UI.
.PHONY: dist
dist: install
	npm run build -- --outDir ../web/dist/ui --emptyOutDir

# Both editions are built, because the build of the Community Edition fails if it contains enterprise code.
.PHONY: check
check: install verify-api-client
	npm run check
	npm run check:licenses
	KUBERMATIC_EDITION=ce npm run build -- --outDir dist/ce
	KUBERMATIC_EDITION=ee npm run build -- --outDir dist/ee

.PHONY: test
test: install
	npm test

.PHONY: verify-api-client
verify-api-client: install
	npm run generate:api
	git diff --exit-code src/api/generated
