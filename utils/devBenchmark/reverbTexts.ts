import type { ReverbLanguage } from 'react-native-executorch';

export interface ReverbBenchmarkText {
  id: string;
  language: ReverbLanguage;
  text: string;
}

export const REVERB_BENCHMARK_TEXTS: ReverbBenchmarkText[] = [
  {
    id: 'en-short',
    language: 'en',
    text: 'Leaves change colour because the tree stops making chlorophyll.',
  },
  {
    id: 'en-medium',
    language: 'en',
    text: 'In autumn the days get shorter and the nights get colder. The tree stops making chlorophyll, the green pigment that powers photosynthesis. Without it, the yellow and orange pigments that were always there finally show through.',
  },
  {
    id: 'en-long',
    language: 'en',
    text: 'The Earth orbits the Sun because of gravity. The Sun is so massive that it bends the space around it, and the planets follow the curves of that space. The Earth moves fast enough sideways that it keeps missing the Sun, so it falls around it instead of into it. One full lap takes a little over three hundred and sixty five days, which is what we call a year. The Moon does the same thing around the Earth, only on a smaller scale and in about a month. Together they travel around the Sun at roughly thirty kilometres every second, and nobody on the ground feels a thing.',
  },
  {
    id: 'pl-medium',
    language: 'pl',
    text: 'Drzewo przestaje wytwarzać chlorofil, więc zielony kolor znika z liści. Wtedy widać żółte i pomarańczowe barwniki, które były tam przez cały czas. Dlatego jesienią las robi się złoty.',
  },
  {
    id: 'de-medium',
    language: 'de',
    text: 'Im Herbst werden die Tage kürzer und die Nächte kälter. Der Baum hört auf, Chlorophyll zu bilden, und das Grün verschwindet aus den Blättern. Dann kommen die gelben und orangefarbenen Farbstoffe zum Vorschein.',
  },
];
