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
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/gorilla/mux"

	apiv2 "k8c.io/dashboard/v2/pkg/api/v2"
	"k8c.io/dashboard/v2/pkg/ee/kyverno/permission"
	"k8c.io/dashboard/v2/pkg/handler/v1/common"
	"k8c.io/dashboard/v2/pkg/kubernetes"
	"k8c.io/dashboard/v2/pkg/provider"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"
	utilerrors "k8c.io/kubermatic/v2/pkg/util/errors"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/labels"
)

// listPolicyTemplateReq defines HTTP request for getting a list of policy templates
// swagger:parameters listPolicyTemplate
type listPolicyTemplateReq struct {
	// in: query
	ProjectID string `json:"project_id,omitempty"`
}

// getPolicyTemplateReq defines HTTP request for getting a policy template
// swagger:parameters getPolicyTemplate
type getPolicyTemplateReq struct {
	// in: path
	// required: true
	PolicyTemplateName string `json:"template_name"`
	// in: query
	ProjectID string `json:"project_id,omitempty"`
}

// createPolicyTemplateReq defines HTTP request for creating a policy template
// swagger:parameters createPolicyTemplate
type createPolicyTemplateReq struct {
	// in: body
	// required: true
	Body apiv2.PolicyTemplate
}

// patchPolicyTemplateReq defines HTTP request for patching a policy template
// swagger:parameters patchpolicyTemplate
type patchPolicyTemplateReq struct {
	// in: path
	// required: true
	PolicyTemplateName string `json:"template_name"`
	// in: body
	// required: true
	Spec kubermaticv1.PolicyTemplateSpec `json:"spec"`
}

// deletePolicyTemplateReq defines HTTP request for deleting a policy template
// swagger:parameters deletePolicyTemplate
type deletePolicyTemplateReq struct {
	// in: path
	// required: true
	PolicyTemplateName string `json:"template_name"`
	// in: query
	ProjectID string `json:"project_id,omitempty"`
}

const (
	globalVisibility  = "Global"
	projectVisibility = "Project"
)

func ListEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter, projectProvider provider.PrivilegedProjectProvider, provider provider.PolicyTemplateProvider) (interface{}, error) {
	req, ok := request.(listPolicyTemplateReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}
	user, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if req.ProjectID == "" && !user.IsAdmin {
		return nil, utilerrors.NewBadRequest("project_id parameter is required for non-admin users")
	}

	// Without a project, only admins get here (see above), and they can read every template.
	if req.ProjectID != "" {
		if err := permission.RequireRead(user, req.ProjectID, "list policy templates"); err != nil {
			return nil, err
		}
	}
	policyTemplateList, err := provider.ListUnsecured(ctx)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	res := []*apiv2.PolicyTemplate{}
	if req.ProjectID == "" {
		for _, policyTemplate := range policyTemplateList.Items {
			if policyTemplate.Spec.Visibility == globalVisibility {
				res = append(res, &apiv2.PolicyTemplate{
					Name: policyTemplate.Name,
					Spec: *policyTemplate.Spec.DeepCopy(),
				})
			}
		}
	} else {
		project, err := projectProvider.GetUnsecured(ctx, req.ProjectID, nil)

		if err != nil {
			return nil, err
		}

		for _, policyTemplate := range policyTemplateList.Items {
			if IsVisibleToProject(&policyTemplate, project) {
				res = append(res, &apiv2.PolicyTemplate{
					Name: policyTemplate.Name,
					Spec: *policyTemplate.Spec.DeepCopy(),
				})
			}
		}
	}

	return res, nil
}

func DecodeListPolicyTemplateReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req listPolicyTemplateReq
	req.ProjectID = r.URL.Query().Get("project_id")

	return req, nil
}

func GetEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter, projectProvider provider.PrivilegedProjectProvider, provider provider.PolicyTemplateProvider) (interface{}, error) {
	req, ok := request.(getPolicyTemplateReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}

	user, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if req.ProjectID == "" && !user.IsAdmin {
		return nil, utilerrors.NewBadRequest("project_id parameter is required for non-admin users")
	}

	// Without a project, only admins get here (see above), and they can read every template.
	if req.ProjectID != "" {
		if err := permission.RequireRead(user, req.ProjectID, "get policy templates"); err != nil {
			return nil, err
		}
	}
	// A missing template and a template the project can't see return the same error, so a caller can't
	// find out which template names exist in other projects.
	notFound := utilerrors.NewNotFound("policy template", req.PolicyTemplateName)

	policyTemplate, err := provider.GetUnsecured(ctx, req.PolicyTemplateName)

	if err != nil {
		if apierrors.IsNotFound(err) {
			return nil, notFound
		}
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	// Without a project (admins only), every template can be read. With a project, only the templates
	// that the project's list shows, so that list and get agree.
	if req.ProjectID != "" {
		project, err := projectProvider.GetUnsecured(ctx, req.ProjectID, nil)
		if err != nil {
			return nil, common.KubernetesErrorToHTTPError(err)
		}

		if !IsVisibleToProject(policyTemplate, project) {
			return nil, notFound
		}
	}

	return &apiv2.PolicyTemplate{
		Name: policyTemplate.Name,
		Spec: *policyTemplate.Spec.DeepCopy(),
	}, nil
}

func DecodeGetPolicyTemplateReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req getPolicyTemplateReq

	req.PolicyTemplateName = mux.Vars(r)["template_name"]
	if req.PolicyTemplateName == "" {
		return "", fmt.Errorf("'template_name' parameter is required but was not provided")
	}

	req.ProjectID = r.URL.Query().Get("project_id")

	return req, nil
}

func CreateEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter, provider provider.PolicyTemplateProvider) (interface{}, error) {
	req, ok := request.(createPolicyTemplateReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}

	userInfo, err := userInfoGetter(ctx, req.Body.Spec.ProjectID)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if req.Body.Spec.Visibility == globalVisibility {
		if err := permission.RequireAdmin(userInfo, "create policy templates with global visibility"); err != nil {
			return nil, err
		}
	}
	if err := permission.RequireWrite(userInfo, req.Body.Spec.ProjectID, "create policy templates"); err != nil {
		return nil, err
	}

	if req.Body.Spec.ProjectID == "" && req.Body.Spec.Visibility == projectVisibility {
		return nil, utilerrors.NewBadRequest("ProjectID is required for Project visibility")
	}

	var selector *metav1.LabelSelector
	if req.Body.Spec.Target != nil {
		selector = req.Body.Spec.Target.ProjectSelector
	}
	if req.Body.Spec.ProjectID != "" && !kubernetes.IsEmptySelector(selector) {
		return nil, utilerrors.NewBadRequest("cannot use projectSelector when projectID is specified")
	}

	policyTemplateSpec := req.Body.Spec.DeepCopy()

	policyTemplate := &kubermaticv1.PolicyTemplate{
		ObjectMeta: metav1.ObjectMeta{
			Name: req.Body.Name,
		},
		Spec: *policyTemplateSpec,
	}

	created, err := provider.Create(ctx, userInfo, policyTemplate)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	return &apiv2.PolicyTemplate{
		Name: created.Name,
		Spec: *created.Spec.DeepCopy(),
	}, nil
}

func DecodeCreatePolicyTemplateReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req createPolicyTemplateReq
	if err := json.NewDecoder(r.Body).Decode(&req.Body); err != nil {
		return nil, err
	}

	return req, nil
}

func PatchEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter, provider provider.PolicyTemplateProvider) (interface{}, error) {
	req, ok := request.(patchPolicyTemplateReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}

	userInfo, err := userInfoGetter(ctx, req.Spec.ProjectID)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if req.Spec.Visibility == globalVisibility {
		if err := permission.RequireAdmin(userInfo, "update policy templates with global visibility"); err != nil {
			return nil, err
		}
	}
	if err := permission.RequireWrite(userInfo, req.Spec.ProjectID, "update policy templates"); err != nil {
		return nil, err
	}

	var selector *metav1.LabelSelector
	if req.Spec.Target != nil {
		selector = req.Spec.Target.ProjectSelector
	}
	if req.Spec.ProjectID != "" && !kubernetes.IsEmptySelector(selector) {
		return nil, utilerrors.NewBadRequest("cannot use projectSelector when projectID is specified")
	}

	policyTemplate := &kubermaticv1.PolicyTemplate{
		ObjectMeta: metav1.ObjectMeta{
			Name: req.PolicyTemplateName,
		},
		Spec: req.Spec,
	}

	patchedPolicyTemplate, err := provider.Patch(ctx, userInfo, policyTemplate)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	return &apiv2.PolicyTemplate{
		Name: patchedPolicyTemplate.Name,
		Spec: *patchedPolicyTemplate.Spec.DeepCopy(),
	}, nil
}

func DecodePatchPolicyTemplateReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req patchPolicyTemplateReq

	req.PolicyTemplateName = mux.Vars(r)["template_name"]
	if req.PolicyTemplateName == "" {
		return "", fmt.Errorf("'template_name' parameter is required but was not provided")
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		return nil, err
	}

	return req, nil
}

func DeleteEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter, provider provider.PolicyTemplateProvider) error {
	req, ok := request.(deletePolicyTemplateReq)
	if !ok {
		return utilerrors.NewBadRequest("invalid request")
	}

	userInfo, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return common.KubernetesErrorToHTTPError(err)
	}

	if err := permission.RequireWrite(userInfo, req.ProjectID, "delete policy templates"); err != nil {
		return err
	}

	if err := provider.Delete(ctx, userInfo, req.PolicyTemplateName, req.ProjectID); err != nil {
		return common.KubernetesErrorToHTTPError(err)
	}

	return nil
}

func DecodeDeletePolicyTemplateReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req deletePolicyTemplateReq

	req.PolicyTemplateName = mux.Vars(r)["template_name"]
	if req.PolicyTemplateName == "" {
		return "", fmt.Errorf("'template_name' parameter is required but was not provided")
	}

	req.ProjectID = r.URL.Query().Get("project_id")

	return req, nil
}

// IsVisibleToProject reports whether a template is available to the given project: a Project template
// of that project, or a Global template whose project selector matches the project's labels.
// Other visibilities are not supported and are never visible.
func IsVisibleToProject(template *kubermaticv1.PolicyTemplate, project *kubermaticv1.Project) bool {
	switch template.Spec.Visibility {
	case projectVisibility:
		return template.Spec.ProjectID == project.Name
	case globalVisibility:
		return MatchesProjectSelector(template.Spec.Target, project.Labels)
	default:
		return false
	}
}

func MatchesProjectSelector(target *kubermaticv1.PolicyTemplateTarget, projectLabels map[string]string) bool {
	if target == nil || IsLabelSelectorEmpty(target.ProjectSelector) {
		return true
	}

	selector, err := metav1.LabelSelectorAsSelector(target.ProjectSelector)
	if err != nil {
		return false
	}
	return selector.Matches(labels.Set(projectLabels))
}

func IsLabelSelectorEmpty(selector *metav1.LabelSelector) bool {
	if selector == nil {
		return true
	}
	return len(selector.MatchLabels) == 0 && len(selector.MatchExpressions) == 0
}
