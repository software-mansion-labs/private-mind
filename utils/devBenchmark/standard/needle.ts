import {
  estimatePromptTokens,
  PROMPT_TOKEN_SAFETY,
} from '../../../constants/context-window';
import type { NeedleItem } from './types';

export const NEEDLE_INSTRUCTION =
  'Read the text below and answer the question at the end. Reply with the exact value only.';

const SENTENCES_PER_PARAGRAPH = 5;
const FILLER_STRIDE = 7;

export const FILLER_SENTENCES = [
  'The market square fills with stalls every morning, and the smell of fresh bread drifts down the side streets.',
  'A pair of old bicycles leans against the wall of the bakery, their baskets lined with checked cloth.',
  'Rain moved in from the west during the afternoon and left the cobblestones shining until evening.',
  'The town council meets on the first Tuesday of each month to discuss repairs to roads and public benches.',
  'Children from the primary school walk in a long line to the library, holding hands in pairs.',
  'A narrow canal runs behind the row of workshops where carpenters, potters and weavers share one courtyard.',
  'In autumn the chestnut trees along the avenue drop their leaves, and the gardeners sweep them into tidy piles.',
  'The station clock has been wound by hand every week for as long as anyone in the district can remember.',
  'Visitors often remark on how quiet the hills are once the last bus has gone down the valley.',
  'The orchard on the eastern slope produces more apples than the village can eat, so neighbours trade crates for jam.',
  'A small brass band practises on Thursday evenings in the hall above the hardware shop.',
  'Fishermen mend their nets on the quay and argue cheerfully about the weather forecast.',
  'The post office opens at eight, closes for lunch at noon and reopens at half past one.',
  'Along the river path, benches have been placed every few hundred steps for walkers who wish to rest.',
  'Wool from the surrounding farms is washed, dyed and spun in the mill at the edge of town.',
  'A travelling theatre company stops in the meadow each summer and performs for three nights under lanterns.',
  'The oldest house on the hill has a blue door, a crooked chimney and a garden full of rosemary.',
  'Schoolteachers say the best lessons are the ones that begin with a walk and end with a drawing.',
  'Every spring the villagers whitewash the stone walls that divide the pastures from the lanes.',
  'The ferry office keeps a shelf of well-thumbed novels for passengers who forget to bring one.',
  'Cheesemakers rise before dawn to turn the wheels that have been ageing in the cool cellar.',
  'During the harvest festival the main street is closed to traffic and lined with long tables.',
  'A retired surveyor draws maps of the district by hand and gives them away to anyone who asks.',
  'The pharmacy window displays a collection of glass jars that no one has ever seen opened.',
  'On windy days the sails of the little mill turn so fast that the dogs bark at them.',
  'The choir rehearses in the old chapel, where every note seems to linger for a second longer than expected.',
  'Bakers, tailors and boat builders all agree that the best customers are the ones who arrive without hurry.',
  'A long wooden footbridge crosses the meadow, and in winter it creaks pleasantly under each step.',
  'Local honey is sold in small jars with handwritten labels, and the jars are returned and refilled year after year.',
  'The librarian keeps a notebook of books that were borrowed most often, and updates it on the last day of the month.',
  'Beyond the last row of houses, the road turns to gravel and runs between fields of barley.',
  'A sleepy cat sits on the windowsill of the tailor shop and watches the street without ever moving.',
];

const sentenceAt = (index: number): string =>
  FILLER_SENTENCES[(index * FILLER_STRIDE) % FILLER_SENTENCES.length]!;

const fillerSentences = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => sentenceAt(index));

const withParagraphs = (sentences: string[]): string =>
  sentences
    .reduce<string[][]>((paragraphs, sentence, index) => {
      if (index % SENTENCES_PER_PARAGRAPH === 0) paragraphs.push([]);
      paragraphs.at(-1)!.push(sentence);
      return paragraphs;
    }, [])
    .map((paragraph) => paragraph.join(' '))
    .join('\n\n');

const questionBlock = (item: NeedleItem): string =>
  `Question: ${item.question} Answer with the value only.`;

const assemble = (item: NeedleItem, fillerCount: number): string => {
  const filler = fillerSentences(fillerCount);
  const at = Math.round(item.depth * filler.length);
  const sentences = [...filler.slice(0, at), item.fact, ...filler.slice(at)];
  return `${NEEDLE_INSTRUCTION}\n\n${withParagraphs(sentences)}\n\n${questionBlock(item)}`;
};

export const buildNeedlePrompt = (item: NeedleItem): string => {
  const perSentence = Math.max(
    1,
    estimatePromptTokens(`${FILLER_SENTENCES.join(' ')} `) /
      FILLER_SENTENCES.length
  );
  let fillerCount = Math.floor(item.targetTokens / perSentence);
  let prompt = assemble(item, fillerCount);
  while (fillerCount > 0 && estimatePromptTokens(prompt) > item.targetTokens) {
    fillerCount -= 1;
    prompt = assemble(item, fillerCount);
  }
  return prompt;
};

export const needleFitsBudget = (
  promptTokens: number,
  budgetTokens: number
): boolean => promptTokens <= Math.floor(budgetTokens * PROMPT_TOKEN_SAFETY);
