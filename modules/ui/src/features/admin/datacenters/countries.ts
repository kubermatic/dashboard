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

import type {Option} from '@/components/form-fields';

const CODES =
  'AF AL DZ AS AD AO AI AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BA BW BR VG BN BG BF BI KH CM CA CV KY ' +
  'CF TD CL CN CX CC CO KM CG CK CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE ET FK FO FJ FI FR GF PF GA GM GE DE ' +
  'GH GI GR GL GD GP GU GT GN GW GY HT VA HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR ' +
  'LY LI LT LU MK MG MW MY MV ML MT IM MH MQ MR MU YT MX FM MD MC MN MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MP ' +
  'NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW KN LC PM VC SM ST SA SN SC SL SG SK SI SB SO ZA ES LK SD ' +
  'SR SJ SZ SE CH SY TW TJ TZ TH TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VI WF EH WS YE CD ZM ZW ' +
  'HK MO AQ BV IO TF HM SH GS GG RS BL ME JE CW MF SX TL SS AX BQ XK';

const names = new Intl.DisplayNames(['en'], {type: 'region'});

/** The English name for an ISO 3166 code. Datacenters may contain anything else, which is shown as it is. */
export function countryName(code = ''): string {
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

export const COUNTRIES: Option[] = CODES.split(' ')
  .map(value => ({value, label: countryName(value)}))
  .sort((a, b) => a.label.localeCompare(b.label));
