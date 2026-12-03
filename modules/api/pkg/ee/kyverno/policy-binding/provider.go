//go:build ee

/*
                  Kubermatic Enterprise Read-Only License
                         Version 1.0 ("KERO-1.0”)
                     Copyright © 2026 Kubermatic GmbH

   1.	You may only view, read and display for studying purposes the source
      code of the software licensed under this license, and, to the extent
      explicitly provided under this license, the binary code.
   2.	Any use of the software which exceeds the foregoing right, including,
      without limitation, its execution, compilation, copying, modification
      and distribution, is expressly prohibited.
   3.	THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
      EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
      MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
      IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
      CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
      TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
      SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

   END OF TERMS AND CONDITIONS
*/

package policybinding

import (
	"context"
	"errors"

	"k8c.io/dashboard/v2/pkg/provider"
	"k8c.io/dashboard/v2/pkg/provider/kubernetes"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"

	"k8s.io/apimachinery/pkg/api/meta"
	restclient "k8s.io/client-go/rest"
	ctrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client"
)

// PolicyBindingProvider manages PolicyBindings in the cluster namespaces of a seed.
type PolicyBindingProvider struct {
	// createSeedImpersonatedClient is used as a ground for impersonation
	// whenever a connection to the seed API server is required
	createSeedImpersonatedClient kubernetes.ImpersonationClient
	privilegedClient             ctrlruntimeclient.Client
}

var _ provider.PolicyBindingProvider = &PolicyBindingProvider{}

func NewPolicyBindingProvider(createSeedImpersonatedClient kubernetes.ImpersonationClient, privilegedClient ctrlruntimeclient.Client) *PolicyBindingProvider {
	return &PolicyBindingProvider{
		createSeedImpersonatedClient: createSeedImpersonatedClient,
		privilegedClient:             privilegedClient,
	}
}

// PolicyBindingProviderFactory returns a getter that creates a PolicyBindingProvider for the given seed.
func PolicyBindingProviderFactory(mapper meta.RESTMapper, seedKubeconfigGetter provider.SeedKubeconfigGetter) provider.PolicyBindingProviderGetter {
	return func(seed *kubermaticv1.Seed) (provider.PolicyBindingProvider, error) {
		cfg, err := seedKubeconfigGetter(seed)
		if err != nil {
			return nil, err
		}
		impersonationClient := kubernetes.NewImpersonationClient(cfg, mapper)
		privilegedClient, err := ctrlruntimeclient.New(cfg, ctrlruntimeclient.Options{Mapper: mapper})
		if err != nil {
			return nil, err
		}
		return NewPolicyBindingProvider(impersonationClient.CreateImpersonatedClient, privilegedClient), nil
	}
}

func (p *PolicyBindingProvider) List(ctx context.Context, userInfo *provider.UserInfo, namespace string) (*kubermaticv1.PolicyBindingList, error) {
	client, err := p.getClient(userInfo)
	if err != nil {
		return nil, err
	}

	policyBindingList := &kubermaticv1.PolicyBindingList{}
	if err := client.List(ctx, policyBindingList, ctrlruntimeclient.InNamespace(namespace)); err != nil {
		return nil, err
	}

	return policyBindingList, nil
}

func (p *PolicyBindingProvider) Get(ctx context.Context, userInfo *provider.UserInfo, namespace, name string) (*kubermaticv1.PolicyBinding, error) {
	client, err := p.getClient(userInfo)
	if err != nil {
		return nil, err
	}

	policyBinding := &kubermaticv1.PolicyBinding{}
	if err := client.Get(ctx, ctrlruntimeclient.ObjectKey{Namespace: namespace, Name: name}, policyBinding); err != nil {
		return nil, err
	}

	return policyBinding, nil
}

func (p *PolicyBindingProvider) Create(ctx context.Context, userInfo *provider.UserInfo, policyBinding *kubermaticv1.PolicyBinding) (*kubermaticv1.PolicyBinding, error) {
	client, err := p.getClient(userInfo)
	if err != nil {
		return nil, err
	}

	if err := client.Create(ctx, policyBinding); err != nil {
		return nil, err
	}

	return policyBinding, nil
}

// Update uses Update and not a merge patch, because KKP's RBAC grants project members
// "update" but not "patch" on PolicyBindings.
func (p *PolicyBindingProvider) Update(ctx context.Context, userInfo *provider.UserInfo, policyBinding *kubermaticv1.PolicyBinding) (*kubermaticv1.PolicyBinding, error) {
	client, err := p.getClient(userInfo)
	if err != nil {
		return nil, err
	}

	if err := client.Update(ctx, policyBinding); err != nil {
		return nil, err
	}

	return policyBinding, nil
}

func (p *PolicyBindingProvider) Delete(ctx context.Context, userInfo *provider.UserInfo, policyBinding *kubermaticv1.PolicyBinding) error {
	client, err := p.getClient(userInfo)
	if err != nil {
		return err
	}

	return client.Delete(ctx, policyBinding)
}

// getClient returns the privileged client for admins and an impersonated client for everyone else.
func (p *PolicyBindingProvider) getClient(userInfo *provider.UserInfo) (ctrlruntimeclient.Client, error) {
	if userInfo == nil {
		return nil, errors.New("a user is missing but required")
	}
	if userInfo.IsAdmin {
		return p.privilegedClient, nil
	}

	return p.createSeedImpersonatedClient(restclient.ImpersonationConfig{
		UserName: userInfo.Email,
		Groups:   userInfo.Groups,
	})
}
