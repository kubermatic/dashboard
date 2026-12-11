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

package permission

import (
	"errors"
	"net/http"
	"testing"

	"k8c.io/dashboard/v2/pkg/provider"
	utilerrors "k8c.io/kubermatic/v2/pkg/util/errors"

	"k8s.io/apimachinery/pkg/util/sets"
)

func TestRequireReadAndWrite(t *testing.T) {
	testCases := []struct {
		name       string
		userInfo   *provider.UserInfo
		allowRead  bool
		allowWrite bool
	}{
		{name: "admin without project roles", userInfo: &provider.UserInfo{IsAdmin: true, Roles: sets.New[string]()}, allowRead: true, allowWrite: true},
		{name: "owner", userInfo: &provider.UserInfo{Roles: sets.New("owners")}, allowRead: true, allowWrite: true},
		{name: "editor", userInfo: &provider.UserInfo{Roles: sets.New("editors")}, allowRead: true, allowWrite: true},
		{name: "viewer", userInfo: &provider.UserInfo{Roles: sets.New("viewers")}, allowRead: true, allowWrite: false},
		{name: "project manager", userInfo: &provider.UserInfo{Roles: sets.New("projectmanagers")}, allowRead: false, allowWrite: false},
		{name: "project manager and editor", userInfo: &provider.UserInfo{Roles: sets.New("projectmanagers", "editors")}, allowRead: true, allowWrite: true},
		{name: "non-member", userInfo: &provider.UserInfo{Roles: sets.New[string]()}, allowRead: false, allowWrite: false},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			assertAllowed(t, "read", RequireRead(tc.userInfo, "project", "read things"), tc.allowRead)
			assertAllowed(t, "write", RequireWrite(tc.userInfo, "project", "write things"), tc.allowWrite)
		})
	}
}

func TestRequireAdmin(t *testing.T) {
	assertAllowed(t, "admin", RequireAdmin(&provider.UserInfo{IsAdmin: true}, "do things"), true)
	assertAllowed(t, "owner", RequireAdmin(&provider.UserInfo{Roles: sets.New("owners")}, "do things"), false)
}

func assertAllowed(t *testing.T, check string, err error, allowed bool) {
	t.Helper()

	if allowed {
		if err != nil {
			t.Errorf("%s: expected no error, got %v", check, err)
		}
		return
	}

	var httpErr utilerrors.HTTPError
	if !errors.As(err, &httpErr) || httpErr.StatusCode() != http.StatusForbidden {
		t.Errorf("%s: expected a 403 error, got %v", check, err)
	}
}
