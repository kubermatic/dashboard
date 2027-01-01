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

import {Page, PageContent, PageHeader} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Link} from 'react-router';
import {isAuthenticated} from '@/api/session';

/** Visible without a login. The text must match the one in the classic UI. */
export function TermsOfServicePage(): ReactNode {
  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <Page>
        <PageHeader
          title="Terms of Use"
          description="Kubermatic GmbH"
          back={{label: 'Go Back', render: <Link to={isAuthenticated() ? '/projects' : '/'} />}}
        />
        <PageContent className="flex flex-col gap-4 text-sm leading-6 [&_h2]:mt-4 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-heading">
          <p>
            <strong>Last Updated: May 18, 2018</strong>
          </p>
          <p>
            These Terms of Use (these “Terms”) are a legal agreement between you and Kubermatic GmbH (“Kubermatic,”
            “we,” or “our”) providing, among other things, the terms and conditions of your use of the web-services and
            information we make available under these terms (the “Services”) and any downloadable software that
            Kubermatic makes available to you in connection with the Services (the “Software”). The Services and
            Software are sometimes individually referred to in these Terms as a “Property” or collectively as the
            “Properties.”
          </p>
          <p>
            <strong>Agreement.</strong> By accessing any Property, you agree to these Terms. If you do not agree to
            these Terms, you are not authorized to use the Properties.
          </p>
          <p>
            <strong>Disclaimers.</strong> THESE TERMS INCLUDE PROVISIONS THAT LIMIT THE WARRANTIES AND LIABILITIES OF
            Kubermatic.
          </p>
          <p>
            <strong>Additional Terms.</strong> These Terms hereby incorporate any additional terms provided to you by
            Kubermatic when you access the Properties, for example, additional service terms or software license terms.
            To the extent there is a conflict between these Terms and such additional terms, such additional terms will
            prevail.
          </p>
          <p>
            <strong>Update of Terms.</strong> We may, from time to time, modify these Terms. You will be deemed to have
            accepted these Terms, as may be amended, each time you use any of the Properties. The modified version of
            these Terms will govern your use after such acceptance.
          </p>
          <h2>1. Requirements; Accounts.</h2>
          <p>
            <strong>1.1 Requirements.</strong> You may not use the Properties unless you are at least 13 years of age.
            You represent that you have read and understood, and that you agree to be bound by, these Terms. If you do
            not agree to, or cannot comply with, any of the terms and conditions of these Terms, please do not agree to
            them and do not attempt to access any of the Properties.
          </p>
          <p>
            <strong>1.2 Accounts.</strong> You may be required to register and provide certain information, including,
            for example, a member or username, a password, and a valid email address (the “Account Information”) before
            using the Properties. You agree to provide accurate Account Information and to update such information as
            necessary to keep it accurate. You agree to notify us immediately of any unauthorized use of your Account
            Information or account. Kubermatic is not responsible for any losses arising out of the unauthorized use of
            your Account Information or account and you agree to indemnify and hold harmless Kubermatic, its partners,
            parents, subsidiaries, agents, affiliates and licensors, as applicable, for your improper, unauthorized, or
            illegal uses of the same.
          </p>
          <h2>2. Use Rights.</h2>
          <p>
            Subject to your compliance with these Terms and any additional terms made available to you by Kubermatic,
            Kubermatic grants you the limited, non-exclusive, non-transferable right to access and use the Properties
            only with supported browsers and devices, and solely in the manner and for the purposes described in these
            Terms or in any relevant Kubermatic documentation. You may install and use one copy of downloaded Software
            only in a manner consistent with its documentation and design and only for purposes of using the Services.
          </p>
          <h2>3. Restrictions.</h2>
          <p>
            You will not: (1) use any Property if you are under the age of 13; (2) use any Property for any illegal
            purpose; (3) sell, transfer, sublicense, rent, lease, trade, gift, assign or otherwise transfer any Service
            account or other Property; (4) create more than one Service account for the same Service at any given time
            or create an account using a false identity or information, or on behalf of someone other than yourself; (5)
            create a Service account or use any Property if you have previously been removed by Kubermatic; (6) use any
            Property if you are prohibited by any law from doing so, for example, because you are located in a nation
            embargoed by the United States or Germany; (7) use your Service account or any Property to advertise,
            solicit, or transmit any commercial advertisements, including chain letters, junk email, or repetitive
            messages; (8) use any software, bots, hacks, mods or any unauthorized software to modify, disable, or
            interfere with any Property, or to assist anyone to do so; (9) decompile, reverse engineer, or otherwise
            attempt to discover the source code of any Property; (10) disrupt, overburden, or aid or assist in the
            disruption or overburdening of, any computer or server used to offer or support any Property; (11) attempt
            to gain unauthorized access to any Property or to the computers, servers, or networks connected to any
            Property by any means other than the user interface provided by Kubermatic, including but not limited to, by
            circumventing or modifying, attempting to circumvent or modify, or encouraging or assisting any other person
            to circumvent or modify, any security, technology, device, or software that is part of any Property; (12)
            upload to any Service or cause a link from any Property to any file, content, or other information that is
            illegal, untrue, abusive, threatening, obscene, defamatory, libelous, or racially, sexually, or religiously
            offensive, or that promotes any of the foregoing, or that is otherwise objectionable or offensive; (13)
            upload to any Service or cause a link from any Property to any file, content, or other information that
            contains nudity, excessive violence, or offensive subject matter or that contains a link to such content;
            (14) harass, abuse, or harm, or advocate or incite harassment, abuse, or harm of another person, or group,
            including Kubermatic employees; (15) make available through any Property any material or information that
            infringes any copyright, trademark, patent, trade secret, right of privacy, right of publicity, or other
            right of any person or entity or impersonates any other person; (16) use any Property to publish, solicit,
            or collect personal data, including telephone numbers, addresses, last names, email addresses, or any kind
            of information about users, including without limitation, through such means as spidering, screen scraping,
            database scraping, harvesting, or any other automatic means of accessing, logging-in, or registering on a
            Property; (17) make any Service or other Property available over a network not controlled by Kubermatic
            where it could be used by others; or (18) use, copy, distribute, or otherwise exploit the Properties other
            than as expressly permitted by these Terms. We will contact the authorities in the event that we discover
            that you are using any Property in any illegal manner or for any illegal purpose.
          </p>
          <h2>4. Ownership.</h2>
          <p>
            You acknowledge that the Properties are owned by Kubermatic and its licensors. All title and intellectual
            property rights in and to the Properties are the property of the respective owner and may be protected by
            applicable copyright or other intellectual property laws and treaties and subject to use restrictions under
            such laws or treaties. Except as expressly granted in these Terms, Kubermatic does not grant any rights in
            the Properties.
          </p>
          <h2>5. Trademarks.</h2>
          <p>
            You are not granted any right or license in any trademark, including the Kubermatic trademark or logo.
            Please contact Kubermatic for information about the use of its trademarks.
          </p>
          <h2>6. Disclaimers.</h2>
          <p>
            <strong>6.1 No Warranty.</strong> UNLESS MAY BE EXPRESSLY PROVIDED BY Kubermatic IN ADDITIONAL TERMS, THE
            PROPERTIES ARE PROVIDED “AS-IS.” ANY USE OF THE PROPERTIES IS AT YOUR OWN RISK. TO THE MAXIMUM EXTENT
            PERMITTED BY APPLICABLE LAW, Kubermatic AND ITS SUPPLIERS DISCLAIM ALL WARRANTIES, EITHER EXPRESS OR
            IMPLIED, INCLUDING, BUT NOT LIMITED TO, IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
            PURPOSE, TITLE, QUALITY, AND NON-INFRINGEMENT. Kubermatic MAKES NO REPRESENTATIONS OR GUARANTEES THAT THE
            PROPERTIES WILL BE FREE FROM LOSS, ERROR, DESTRUCTION, DAMAGE, CORRUPTION, ATTACK, VIRUSES, INTERFERENCE,
            HACKING, OR OTHER SECURITY INTRUSION, AND Kubermatic DISCLAIMS ANY LIABILITY RELATING THERETO. SOME
            JURISDICTIONS DO NOT ALLOW THE EXCLUSION OF IMPLIED WARRANTIES, SO THE ABOVE EXCLUSIONS AND LIMITATIONS MAY
            OR MAY NOT APPLY TO YOU.
          </p>
          <h2>7. Limitation of Liability.</h2>
          <p>
            <strong>7.1 No Consequential Damages.</strong> IN NO EVENT SHALL Kubermatic, ITS OFFICERS, DIRECTORS,
            EMPLOYEES, PARTNERS, OR SUPPLIERS BE LIABLE TO YOU OR ANY THIRD PARTY FOR ANY SPECIAL, INCIDENTAL, INDIRECT,
            CONSEQUENTIAL, OR PUNITIVE DAMAGES WHATSOEVER, INCLUDING THOSE RESULTING FROM LOSS OF USE, DATA OR PROFITS,
            WHETHER OR NOT FORESEEABLE OR IF Kubermatic HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES, OR BASED ON
            ANY THEORY OF LIABILITY, INCLUDING BREACH OF CONTRACT OR WARRANTY, NEGLIGENCE, OR OTHER TORTIOUS ACTION, OR
            ANY OTHER CLAIM ARISING OUT OF OR IN CONNECTION WITH YOUR USE OF OR ACCESS TO THE PROPERTIES.
          </p>
          <p>
            <strong>7.2 Aggregate Limit.</strong> Kubermatic’S AGGREGATE LIABILITY AND THAT OF ITS AFFILIATES AND
            SUPPLIERS UNDER OR IN CONNECTION WITH THESE TERMS SHALL BE LIMITED TO US $5. THE ABOVE LIMITATIONS WILL
            APPLY EVEN IF Kubermatic HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES AND NOTWITHSTANDING ANY FAILURE
            OF ESSENTIAL PURPOSE OF ANY LIMITED REMEDY.
          </p>
          <p>
            <strong>7.3 Applicability.</strong> THE LIMITATIONS AND EXCLUSIONS IN THIS SECTION APPLY TO THE MAXIMUM
            EXTENT PERMITTED BY APPLICABLE LAW IN YOUR JURISDICTION. SOME JURISDICTIONS PROHIBIT THE EXCLUSION OR
            LIMITATION OF LIABILITY FOR INCIDENTAL, CONSEQUENTIAL OR PUNITIVE DAMAGES. ACCORDINGLY, THE LIMITATIONS AND
            EXCLUSIONS SET FORTH ABOVE MAY NOT APPLY TO YOU.
          </p>
          <h2>8. Indemnity.</h2>
          <p>
            You will indemnify and hold Kubermatic, its directors, officers, employees, affiliates, agents, contractors,
            and suppliers harmless from any damages, liabilities, or expenses arising from or based upon your failure to
            comply with these Terms. Kubermatic may, at your expense, assume the exclusive defense and control of any
            matter for which you are required to indemnify Kubermatic, and you agree to cooperate with Kubermatic’s
            defense of these claims. Kubermatic will use reasonable efforts to notify you of any such claim, action, or
            proceeding upon becoming aware of it. This Section will survive any termination of your Service accounts or
            right to use any other Property
          </p>
          <h2>9. Termination.</h2>
          <p>
            <strong>9.1 Your Access.</strong> Kubermatic will determine, in its sole discretion, your compliance with
            these Terms and may immediately terminate your access and right to use the Properties if you fail to comply.
            In any event, unless otherwise agreed by Kubermatic, for example in the separate terms of a paid-for service
            provided by Kubermatic, Kubermatic may terminate your access and right to use the Properties for any reason,
            or no reason, in its sole discretion. You may cancel any Service account at any time by following the
            instructions on the relevant Property. If Kubermatic terminates your access and right to use a Property or
            you cancel your account, then you will cease all use of the Property or your account.
          </p>
          <p>
            <strong>9.2 Discontinuation of Properties.</strong> Unless otherwise agreed by Kubermatic in writing,
            Kubermatic may, without prior notice, modify, suspend, or discontinue the Properties or your use of them. In
            the event that Kubermatic elects to modify, suspend, or discontinue a Property, or your use of it,
            Kubermatic will not be liable to you or any third party as a result. Kubermatic has no responsibility for
            maintenance or storage of any of your data.
          </p>
          <h2>10. General.</h2>
          <p>
            <strong>10.1 Facilities.</strong> You are responsible for providing the DSL, cable modem, and any other
            hardware and software necessary to use the Properties.
          </p>
          <p>
            <strong>10.2 Governing Law; Forum.</strong> These Terms are governed by the laws of the Germany]. If
            Licensee is a merchant within the meaning of the German Commercial Code (HGB), section 1, or a public-law
            juristic person or special fund, the sole place of jurisdiction for all differences arising out of or in
            connection with these Terms shall be Hamburg, Germany. In any event, these Terms will be construed without
            regard to any provisions of law governing conflict of laws. Either party may seek injunctive or other
            emergency relief in any competent court. The parties expressly disclaim the application of the United
            Nations Convention on Contracts for the International Sale of Goods and Uniform Computer Information
            Transactions Act.
          </p>
          <p>
            <strong>10.3 Severability.</strong> If any portion of these Terms is found illegal or unenforceable in whole
            or in part by any court of competent jurisdiction, such provision shall, as to such jurisdiction, be
            ineffective solely to the extent of such determination of invalidity or unenforceability without affecting
            the validity or enforceability thereof in any other manner or jurisdiction and without affecting the
            remaining provisions of these Terms, which shall continue to be in full force and effect.
          </p>
          <p>
            <strong>10.4 Assignment.</strong> Kubermatic may assign or delegate these Terms, in whole or in part, to any
            person or entity at any time with or without your consent. You may not assign or delegate any rights or
            obligations under these Terms without Kubermatic’s prior written consent, and any unauthorized assignment
            and delegation by you is void and ineffective.
          </p>
          <p>
            <strong>10.5 Entire Agreement.</strong> These Terms contain the entire understanding of you and Kubermatic,
            and supersede all prior understandings of the parties hereto relating to the subject matter hereof, whether
            electronic, oral or written, or whether established by custom, practice, policy or precedent, between you
            and Kubermatic with respect to the Properties.
          </p>
          <p>
            <strong>10.6. Waiver.</strong> The failure of Kubermatic to require or enforce strict performance by you of
            any provision of these Terms or failure to exercise any right under them shall not be construed as a waiver
            or relinquishment of Kubermatic’s right to assert or rely upon any such provision or right in that or any
            other instance.
          </p>
          <p>
            <strong>10.7. Modification.</strong> Except as expressly and specifically set forth in this these Terms, no
            representations, statements, consents, waivers, or other acts or omissions by Kubermatic shall be deemed a
            modification of these Terms nor be legally binding unless documented in physical writing, hand signed by you
            and a duly appointed officer of Kubermatic.
          </p>
          <p>
            <strong>10.8 Notices.</strong> We may notify you through the Services or via email or any other means to the
            contact address you provide to us. All notices given by you or required from you under these Terms will be
            in writing and addressed to: Kubermatic GmbH, Eppendorfer Baum 28 20249 Hamburg, GERMANY. Any notices that
            you provide not in compliance with this Section will have no legal effect.
          </p>
          <p>
            <strong>10.9 Update of Terms.</strong> We may from time to time modify these Terms. You will be deemed to
            have entered into and accepted these Terms and our Privacy Policy, as may be amended, each time you use any
            of the Properties.
          </p>
        </PageContent>
      </Page>
    </main>
  );
}
