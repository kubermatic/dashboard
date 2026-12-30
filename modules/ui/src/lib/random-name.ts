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

const ADJECTIVES = (
  'admiring adoring affectionate agitated amazing angry awesome blissful boring brave clever cocky ' +
  'compassionate competent condescending confident cranky dazzling determined distracted dreamy eager ' +
  'ecstatic elastic elated elegant eloquent epic fervent festive flamboyant focused friendly frosty gallant ' +
  'gifted goofy gracious happy hardcore heuristic hopeful hungry infallible inspiring jolly jovial keen ' +
  'kickass kind laughing loving lucid mystifying modest musing naughty nervous nifty nostalgic objective ' +
  'optimistic peaceful pedantic pensive practical priceless quirky quizzical relaxed reverent romantic sad ' +
  'serene sharp silly sleepy stoic stupefied suspicious tender thirsty trusting unruffled upbeat vibrant ' +
  'vigilant wizardly wonderful xenodochial youthful zealous zen'
).split(' ');

// Notable scientists and hackers.
const NAMES = (
  'albattani allen almeida agnesi archimedes ardinghelli aryabhata austin babbage banach bardeen bartik ' +
  'bassi beaver bell bhabha bhaskara blackwell bohr booth borg bose boyd brahmagupta brattain brown carson ' +
  'chandrasekhar shannon clarke colden cori cray curran curie darwin davinci dijkstra dubinsky easley edison ' +
  'einstein elion engelbart euclid euler fermat fermi feynman franklin galileo gates goldberg goldstine ' +
  'goldwasser golick goodall haibt hamilton hawking heisenberg heyrovsky hodgkin hoover hopper hugle hypatia ' +
  'jang jennings jepsen joliot jones kalam kare keller khorana kilby kirch knuth kowalevski lalande lamarr ' +
  'lamport leakey leavitt lewin lichterman liskov lovelace lumiere mahavira mayer mccarthy mcclintock mclean ' +
  'mcnulty meitner meninsky mestorf minsky mirzakhani morse murdock newton nightingale nobel noether ' +
  'northcutt noyce panini pare pasteur payne perlman pike poincare poitras ptolemy raman ramanujan ride ' +
  'montalcini ritchie roentgen rosalind saha sammet shaw shirley shockley sinoussi snyder spence stallman ' +
  'stonebraker swanson swartz swirles tesla thompson torvalds turing varahamihira visvesvaraya volhard ' +
  'wescoff wiles williams wilson wing wozniak wright yalow yonath'
).split(' ');

const pick = (list: string[]): string => list[Math.floor(Math.random() * list.length)]!;

/** A name that is easy to remember, such as "happy-lovelace". */
export const randomName = (): string => `${pick(ADJECTIVES)}-${pick(NAMES)}`;
