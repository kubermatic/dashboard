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

package policybinding_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	apiv1 "k8c.io/dashboard/v2/pkg/api/v1"
	"k8c.io/dashboard/v2/pkg/handler/test"
	"k8c.io/dashboard/v2/pkg/handler/test/hack"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	ctrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client"
)

const (
	userEmail = "bob@acme.com"
	projectA  = "foo-ID"
	projectB  = "bar-ID"
	clusterA  = "clustera"
	clusterB  = "clusterb"
)

func genProject(name string, labels map[string]string) *kubermaticv1.Project {
	project := test.GenProject(name, kubermaticv1.ProjectActive, test.DefaultCreationTimestamp())
	project.Labels = labels
	return project
}

func genTemplate(name, visibility, projectID string, matchLabels map[string]string) *kubermaticv1.PolicyTemplate {
	template := &kubermaticv1.PolicyTemplate{
		ObjectMeta: metav1.ObjectMeta{Name: name},
		Spec: kubermaticv1.PolicyTemplateSpec{
			Title:       name,
			Description: name,
			Visibility:  visibility,
			ProjectID:   projectID,
		},
	}
	if matchLabels != nil {
		template.Spec.Target = &kubermaticv1.PolicyTemplateTarget{
			ProjectSelector: &metav1.LabelSelector{MatchLabels: matchLabels},
		}
	}
	return template
}

func genBinding(name, clusterID, templateName string) *kubermaticv1.PolicyBinding {
	return &kubermaticv1.PolicyBinding{
		ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: "cluster-" + clusterID},
		Spec: kubermaticv1.PolicyBindingSpec{
			PolicyTemplateRef: corev1.ObjectReference{Name: templateName},
		},
	}
}

// genGlobalTemplate returns a Global template with the given project selector, nil for no target.
func genGlobalTemplate(name string, selector *metav1.LabelSelector) *kubermaticv1.PolicyTemplate {
	template := genTemplate(name, "Global", "", nil)
	if selector != nil {
		template.Spec.Target = &kubermaticv1.PolicyTemplateTarget{ProjectSelector: selector}
	}
	return template
}

// baseObjects returns two projects with one cluster each, templates of every kind and one binding per cluster.
func baseObjects() []ctrlruntimeclient.Object {
	return []ctrlruntimeclient.Object{
		test.GenTestSeed(),
		genProject("foo", map[string]string{"team": "a"}),
		genProject("bar", map[string]string{"team": "b"}),
		test.GenCluster(clusterA, "cluster-a", projectA, test.DefaultCreationTimestamp()),
		test.GenCluster(clusterB, "cluster-b", projectB, test.DefaultCreationTimestamp()),
		genTemplate("pt-a", "Project", projectA, nil),
		genTemplate("pt-b", "Project", projectB, nil),
		genTemplate("pt-global-match", "Global", "", map[string]string{"team": "a"}),
		genTemplate("pt-global-nomatch", "Global", "", map[string]string{"team": "b"}),
		// only one of the two labels matches projectA, so it doesn't match
		genGlobalTemplate("pt-global-partial", &metav1.LabelSelector{MatchLabels: map[string]string{"team": "a", "env": "prod"}}),
		genGlobalTemplate("pt-global-expr", &metav1.LabelSelector{MatchExpressions: []metav1.LabelSelectorRequirement{
			{Key: "team", Operator: metav1.LabelSelectorOpIn, Values: []string{"a"}},
		}}),
		genGlobalTemplate("pt-global-all", nil),
		genTemplate("pt-cluster", "Cluster", "", nil),
		genBinding("pb-a", clusterA, "pt-a"),
		genBinding("pb-b", clusterB, "pt-b"),
	}
}

type caller struct {
	user *apiv1.User
	// role in projectA, empty for a non-member or an admin
	role string
}

var (
	admin     = caller{user: test.GenAPIAdminUser("john", "john@acme.com", true)}
	owner     = caller{user: test.GenAPIUser("bob", userEmail), role: "owners"}
	editor    = caller{user: test.GenAPIUser("bob", userEmail), role: "editors"}
	viewer    = caller{user: test.GenAPIUser("bob", userEmail), role: "viewers"}
	pm        = caller{user: test.GenAPIUser("bob", userEmail), role: "projectmanagers"}
	nonMember = caller{user: test.GenAPIUser("bob", userEmail)}
)

func (c caller) objects() []ctrlruntimeclient.Object {
	objs := append(baseObjects(), test.APIUserToKubermaticUser(*c.user))
	if c.role != "" {
		objs = append(objs, test.GenBinding(projectA, c.user.Email, c.role))
	}
	return objs
}

func bindingsURL(projectID, clusterID string) string {
	return "/api/v2/projects/" + projectID + "/clusters/" + clusterID + "/policybindings"
}

func TestPolicyBindingEndpoints(t *testing.T) {
	t.Parallel()

	createBody := func(templateName string) string {
		return `{"name":"pb-new","spec":{"policyTemplateRef":{"name":"` + templateName + `"}}}`
	}
	patchBody := func(templateName string) string {
		return `{"spec":{"policyTemplateRef":{"name":"` + templateName + `"}}}`
	}

	testcases := []struct {
		name         string
		caller       caller
		method       string
		url          string
		body         string
		extraObjects []ctrlruntimeclient.Object
		httpStatus   int
		bodyContains string
		// verify checks the seed state after the request
		verify func(t *testing.T, seedClient ctrlruntimeclient.Client)
	}{
		// role matrix on the project's own cluster
		{name: "admin can list", caller: admin, method: http.MethodGet, url: bindingsURL(projectA, clusterA), httpStatus: http.StatusOK, bodyContains: `"pb-a"`},
		{name: "owner can list", caller: owner, method: http.MethodGet, url: bindingsURL(projectA, clusterA), httpStatus: http.StatusOK, bodyContains: `"pb-a"`},
		{name: "editor can list", caller: editor, method: http.MethodGet, url: bindingsURL(projectA, clusterA), httpStatus: http.StatusOK, bodyContains: `"pb-a"`},
		{name: "viewer can list", caller: viewer, method: http.MethodGet, url: bindingsURL(projectA, clusterA), httpStatus: http.StatusOK, bodyContains: `"pb-a"`},
		{name: "viewer can get", caller: viewer, method: http.MethodGet, url: bindingsURL(projectA, clusterA) + "/pb-a", httpStatus: http.StatusOK, bodyContains: `"pb-a"`},
		{name: "project manager cannot list", caller: pm, method: http.MethodGet, url: bindingsURL(projectA, clusterA), httpStatus: http.StatusForbidden, bodyContains: "list policy bindings"},
		{name: "non-member cannot list", caller: nonMember, method: http.MethodGet, url: bindingsURL(projectA, clusterA), httpStatus: http.StatusForbidden, bodyContains: "doesn't belong to project"},
		{name: "non-member cannot create", caller: nonMember, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-a"), httpStatus: http.StatusForbidden, bodyContains: "doesn't belong to project"},

		{
			name: "editor can create", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-a"),
			httpStatus: http.StatusOK, bodyContains: `"pb-new"`,
			verify: expectBinding("pb-new", clusterA, "pt-a"),
		},
		{
			name: "owner can create", caller: owner, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-global-match"),
			httpStatus: http.StatusOK,
			verify:     expectBinding("pb-new", clusterA, "pt-global-match"),
		},
		{
			name: "viewer cannot create", caller: viewer, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-a"),
			httpStatus: http.StatusForbidden, bodyContains: "create policy bindings",
			verify: expectNoBinding("pb-new", clusterA),
		},
		{
			name: "project manager cannot create", caller: pm, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-a"),
			httpStatus: http.StatusForbidden,
			verify:     expectNoBinding("pb-new", clusterA),
		},
		{
			name: "editor can patch", caller: editor, method: http.MethodPatch, url: bindingsURL(projectA, clusterA) + "/pb-a", body: patchBody("pt-global-match"),
			httpStatus: http.StatusOK,
			verify:     expectBinding("pb-a", clusterA, "pt-global-match"),
		},
		{
			name: "viewer cannot patch", caller: viewer, method: http.MethodPatch, url: bindingsURL(projectA, clusterA) + "/pb-a", body: patchBody("pt-global-match"),
			httpStatus: http.StatusForbidden,
			verify:     expectBinding("pb-a", clusterA, "pt-a"),
		},
		{
			name: "editor can delete", caller: editor, method: http.MethodDelete, url: bindingsURL(projectA, clusterA) + "/pb-a",
			httpStatus: http.StatusOK,
			verify:     expectNoBinding("pb-a", clusterA),
		},
		{
			name: "viewer cannot delete", caller: viewer, method: http.MethodDelete, url: bindingsURL(projectA, clusterA) + "/pb-a",
			httpStatus: http.StatusForbidden,
			verify:     expectBinding("pb-a", clusterA, "pt-a"),
		},
		{
			name: "deleting a missing binding succeeds", caller: editor, method: http.MethodDelete, url: bindingsURL(projectA, clusterA) + "/missing",
			httpStatus: http.StatusOK,
		},
		{
			name: "getting a missing binding returns 404", caller: editor, method: http.MethodGet, url: bindingsURL(projectA, clusterA) + "/missing",
			httpStatus: http.StatusNotFound,
		},

		// cluster of another project
		{name: "editor gets 404 listing a cluster of another project", caller: editor, method: http.MethodGet, url: bindingsURL(projectA, clusterB), httpStatus: http.StatusNotFound},
		{
			name: "editor gets 404 deleting in a cluster of another project", caller: editor, method: http.MethodDelete, url: bindingsURL(projectA, clusterB) + "/pb-b",
			httpStatus: http.StatusNotFound,
			verify:     expectBinding("pb-b", clusterB, "pt-b"),
		},
		{
			name: "admin gets 404 creating in a cluster of another project", caller: admin, method: http.MethodPost, url: bindingsURL(projectA, clusterB), body: createBody("pt-a"),
			httpStatus: http.StatusNotFound,
			verify:     expectNoBinding("pb-new", clusterB),
		},
		{name: "admin gets 404 listing a cluster of another project", caller: admin, method: http.MethodGet, url: bindingsURL(projectA, clusterB), httpStatus: http.StatusNotFound},

		// cluster without a namespace yet
		{
			name: "a cluster without a namespace returns 409", caller: editor, method: http.MethodGet, url: bindingsURL(projectA, "clusternew"),
			extraObjects: []ctrlruntimeclient.Object{
				test.GenCluster("clusternew", "cluster-new", projectA, test.DefaultCreationTimestamp(), func(c *kubermaticv1.Cluster) { c.Status.NamespaceName = "" }),
			},
			httpStatus: http.StatusConflict,
		},

		// referenced template
		{
			name: "creating with a template of another project returns 400", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-b"),
			httpStatus: http.StatusBadRequest, bodyContains: `policy template \"pt-b\" not found`,
			verify: expectNoBinding("pb-new", clusterA),
		},
		{
			name: "creating with a missing template returns 400", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("missing"),
			httpStatus: http.StatusBadRequest, bodyContains: `policy template \"missing\" not found`,
			verify: expectNoBinding("pb-new", clusterA),
		},
		{
			name: "creating with a template being deleted returns 400", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-deleting"),
			extraObjects: []ctrlruntimeclient.Object{
				func() *kubermaticv1.PolicyTemplate {
					template := genTemplate("pt-deleting", "Project", projectA, nil)
					template.DeletionTimestamp = &metav1.Time{Time: test.DefaultCreationTimestamp()}
					// the fake client refuses objects with a deletion timestamp and no finalizer
					template.Finalizers = []string{"test"}
					return template
				}(),
			},
			httpStatus: http.StatusBadRequest, bodyContains: `policy template \"pt-deleting\" not found`,
			verify: expectNoBinding("pb-new", clusterA),
		},
		{
			name: "creating with a Global template that doesn't match returns 400", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-global-nomatch"),
			httpStatus: http.StatusBadRequest,
			verify:     expectNoBinding("pb-new", clusterA),
		},
		{
			name: "creating with a Global template where only one label matches returns 400", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-global-partial"),
			httpStatus: http.StatusBadRequest, bodyContains: `policy template \"pt-global-partial\" not found`,
			verify: expectNoBinding("pb-new", clusterA),
		},
		{
			name: "creating with a Global template matching with an expression succeeds", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-global-expr"),
			httpStatus: http.StatusOK,
			verify:     expectBinding("pb-new", clusterA, "pt-global-expr"),
		},
		{
			name: "creating with a Global template without a selector succeeds", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-global-all"),
			httpStatus: http.StatusOK,
			verify:     expectBinding("pb-new", clusterA, "pt-global-all"),
		},
		{
			name: "admin creating with a Cluster template returns 400", caller: admin, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: createBody("pt-cluster"),
			httpStatus: http.StatusBadRequest,
			verify:     expectNoBinding("pb-new", clusterA),
		},
		{
			name: "creating without a template returns 400", caller: editor, method: http.MethodPost, url: bindingsURL(projectA, clusterA), body: `{"name":"pb-new","spec":{}}`,
			httpStatus: http.StatusBadRequest,
			verify:     expectNoBinding("pb-new", clusterA),
		},
		{
			name: "patching to a template of another project returns 400 and keeps the binding", caller: editor, method: http.MethodPatch, url: bindingsURL(projectA, clusterA) + "/pb-a", body: patchBody("pt-b"),
			httpStatus: http.StatusBadRequest, bodyContains: `policy template \"pt-b\" not found`,
			verify: expectBinding("pb-a", clusterA, "pt-a"),
		},
	}

	for _, tc := range testcases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			objects := append(tc.caller.objects(), tc.extraObjects...)
			router, clients, err := test.CreateTestEndpointAndGetClients(*tc.caller.user, nil, nil, nil, objects, nil, hack.NewTestRouting)
			if err != nil {
				t.Fatalf("failed to create test endpoint: %v", err)
			}

			req := httptest.NewRequest(tc.method, tc.url, strings.NewReader(tc.body))
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)

			if res.Code != tc.httpStatus {
				t.Fatalf("expected HTTP status %d, got %d: %s", tc.httpStatus, res.Code, res.Body.String())
			}
			if tc.bodyContains != "" && !strings.Contains(res.Body.String(), tc.bodyContains) {
				t.Fatalf("expected the response to contain %q, got: %s", tc.bodyContains, res.Body.String())
			}
			if tc.verify != nil {
				tc.verify(t, clients.FakeSeedClient)
			}
		})
	}
}

func expectBinding(name, clusterID, templateName string) func(t *testing.T, seedClient ctrlruntimeclient.Client) {
	return func(t *testing.T, seedClient ctrlruntimeclient.Client) {
		t.Helper()
		binding := &kubermaticv1.PolicyBinding{}
		if err := seedClient.Get(context.Background(), types.NamespacedName{Namespace: "cluster-" + clusterID, Name: name}, binding); err != nil {
			t.Fatalf("expected binding %s in cluster %s: %v", name, clusterID, err)
		}
		if binding.Spec.PolicyTemplateRef.Name != templateName {
			t.Fatalf("expected binding %s to reference %q, got %q", name, templateName, binding.Spec.PolicyTemplateRef.Name)
		}
	}
}

func expectNoBinding(name, clusterID string) func(t *testing.T, seedClient ctrlruntimeclient.Client) {
	return func(t *testing.T, seedClient ctrlruntimeclient.Client) {
		t.Helper()
		err := seedClient.Get(context.Background(), types.NamespacedName{Namespace: "cluster-" + clusterID, Name: name}, &kubermaticv1.PolicyBinding{})
		if !apierrors.IsNotFound(err) {
			t.Fatalf("expected no binding %s in cluster %s, got err=%v", name, clusterID, err)
		}
	}
}
