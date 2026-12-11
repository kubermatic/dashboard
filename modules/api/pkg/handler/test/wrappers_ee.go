//go:build ee

/*
Copyright 2020 The Kubermatic Kubernetes Platform contributors.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

package test

import (
	eeapi "k8c.io/dashboard/v2/pkg/ee/cmd/kubermatic-api"
	policybinding "k8c.io/dashboard/v2/pkg/ee/kyverno/policy-binding"
	"k8c.io/dashboard/v2/pkg/provider"
	"k8c.io/dashboard/v2/pkg/provider/kubernetes"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"

	ctrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client"
)

func resourceQuotaProviderFactory(createMasterImpersonatedClient kubernetes.ImpersonationClient, privilegedClient ctrlruntimeclient.Client) provider.ResourceQuotaProvider {
	return eeapi.ResourceQuotaProviderFactory(createMasterImpersonatedClient, privilegedClient)
}

func groupProjectBindingProviderFactory(createMasterImpersonatedClient kubernetes.ImpersonationClient, privilegedClient ctrlruntimeclient.Client) provider.GroupProjectBindingProvider {
	return eeapi.GroupProjectBindingProviderFactory(createMasterImpersonatedClient, privilegedClient)
}

func policyTemplateProviderFactory(createMasterImpersonatedClient kubernetes.ImpersonationClient, privilegedClient ctrlruntimeclient.Client) provider.PolicyTemplateProvider {
	return eeapi.PolicyTemplateProviderFactory(createMasterImpersonatedClient, privilegedClient)
}

// policyBindingProviderGetterFactory returns a getter that gives every seed the same provider, built on the fake seed clients.
func policyBindingProviderGetterFactory(createSeedImpersonatedClient kubernetes.ImpersonationClient, privilegedClient ctrlruntimeclient.Client) provider.PolicyBindingProviderGetter {
	policyBindingProvider := policybinding.NewPolicyBindingProvider(createSeedImpersonatedClient, privilegedClient)
	return func(_ *kubermaticv1.Seed) (provider.PolicyBindingProvider, error) {
		return policyBindingProvider, nil
	}
}
