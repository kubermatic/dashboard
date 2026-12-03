//go:build ee

/*
                  Kubermatic Enterprise Read-Only License
                         Version 1.0 ("KERO-1.0”)
                     Copyright © 2025 Kubermatic GmbH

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

package policytemplate

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"k8c.io/dashboard/v2/pkg/provider"
	"k8c.io/dashboard/v2/pkg/provider/kubernetes"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"
	utilerrors "k8c.io/kubermatic/v2/pkg/util/errors"

	restclient "k8s.io/client-go/rest"
	ctrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client"
)

type PolicyTemplateProvider struct {
	// createMasterImpersonatedClient is used as a ground for impersonation
	// whenever a connection to the master API server is required
	createMasterImpersonatedClient kubernetes.ImpersonationClient
	privilegedClient               ctrlruntimeclient.Client
}

var _ provider.PolicyTemplateProvider = &PolicyTemplateProvider{}

func NewPolicyTemplateProvider(createMasterImpersonatedClient kubernetes.ImpersonationClient, privilegedClient ctrlruntimeclient.Client) *PolicyTemplateProvider {
	return &PolicyTemplateProvider{
		createMasterImpersonatedClient: createMasterImpersonatedClient,
		privilegedClient:               privilegedClient,
	}
}

func (p *PolicyTemplateProvider) Create(ctx context.Context, userInfo *provider.UserInfo, policyTemplate *kubermaticv1.PolicyTemplate) (*kubermaticv1.PolicyTemplate, error) {
	client, err := p.getClient(userInfo)
	if err != nil {
		return nil, err
	}

	if err := client.Create(ctx, policyTemplate); err != nil {
		return nil, err
	}

	return policyTemplate, nil
}

func (p *PolicyTemplateProvider) ListUnsecured(ctx context.Context) (*kubermaticv1.PolicyTemplateList, error) {
	policyTemplateList := &kubermaticv1.PolicyTemplateList{}
	if err := p.privilegedClient.List(ctx, policyTemplateList); err != nil {
		return nil, err
	}

	return policyTemplateList, nil
}

func (p *PolicyTemplateProvider) GetUnsecured(ctx context.Context, policyTemplateName string) (*kubermaticv1.PolicyTemplate, error) {
	policyTemplate := &kubermaticv1.PolicyTemplate{}
	if err := p.privilegedClient.Get(ctx, ctrlruntimeclient.ObjectKey{Name: policyTemplateName}, policyTemplate); err != nil {
		return nil, err
	}

	return policyTemplate, nil
}

func (p *PolicyTemplateProvider) Patch(ctx context.Context, userInfo *provider.UserInfo, updatedpolicyTemplate *kubermaticv1.PolicyTemplate) (*kubermaticv1.PolicyTemplate, error) {
	client, err := p.getClient(userInfo)
	if err != nil {
		return nil, err
	}

	existing := &kubermaticv1.PolicyTemplate{}

	if err := client.Get(ctx, ctrlruntimeclient.ObjectKey{Name: updatedpolicyTemplate.Name}, existing); err != nil {
		return nil, err
	}

	updated := existing.DeepCopy()
	updated.Spec = updatedpolicyTemplate.Spec
	if updated.Spec.ProjectID == existing.Spec.ProjectID || userInfo.IsAdmin {
		if err := client.Patch(ctx, updated, ctrlruntimeclient.MergeFrom(existing)); err != nil {
			return nil, err
		}
	} else {
		return nil, utilerrors.New(http.StatusForbidden, fmt.Sprintf("forbidden: %q is not allowed to move the policy template %q to another project", userInfo.Email, updatedpolicyTemplate.Name))
	}

	return updated, nil
}

func (p *PolicyTemplateProvider) Delete(ctx context.Context, userInfo *provider.UserInfo, policyTemplateName string, projectID string) error {
	client, err := p.getClient(userInfo)
	if err != nil {
		return err
	}

	existing := &kubermaticv1.PolicyTemplate{}
	if err := client.Get(ctx, ctrlruntimeclient.ObjectKey{Name: policyTemplateName}, existing); err != nil {
		return err
	}
	if existing.Spec.ProjectID == projectID || (userInfo.IsAdmin && projectID == "") {
		if err := client.Delete(ctx, existing); err != nil {
			return err
		}
	} else {
		return utilerrors.New(http.StatusForbidden, fmt.Sprintf("forbidden: %q is not allowed to delete the policy template %q, it does not belong to the project", userInfo.Email, policyTemplateName))
	}
	return nil
}

// getClient returns the privileged client for admins and an impersonated client for everyone else.
func (p *PolicyTemplateProvider) getClient(userInfo *provider.UserInfo) (ctrlruntimeclient.Client, error) {
	if userInfo == nil {
		return nil, errors.New("a user is missing but required")
	}
	if userInfo.IsAdmin {
		return p.privilegedClient, nil
	}

	return p.createMasterImpersonatedClient(restclient.ImpersonationConfig{
		UserName: userInfo.Email,
		Groups:   userInfo.Groups,
	})
}
