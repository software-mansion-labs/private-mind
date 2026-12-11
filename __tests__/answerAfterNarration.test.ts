import { answerAfterNarration } from '../utils/web/agent/answerAfterNarration';

describe('answerAfterNarration', () => {
  it('keeps what follows a bold Answer label', () => {
    const text =
      'The search results show a page for Sony WH-1000XM6 on Amazon. The snippet does not show the price.\n\n**Answer:** The results do not give the price of the Sony WH-1000XM6.';
    expect(answerAfterNarration(text)).toBe(
      'The results do not give the price of the Sony WH-1000XM6.'
    );
  });

  it('keeps what follows a Polish closing answer label', () => {
    const text =
      'Z podstrony widać listę dań, ale opis mówi o burgerach.\n\nZatem odpowiedź: Bar Mleczny Prasowy ma w menu kaszę perłową, kluski śląskie i kopytka.';
    expect(answerAfterNarration(text)).toBe(
      'Bar Mleczny Prasowy ma w menu kaszę perłową, kluski śląskie i kopytka.'
    );
  });

  it('drops a leaked plan for writing the answer', () => {
    const text =
      'The first result is the Nike.com page with a red Windrunner jacket for $123.97.\n\nThus, I will answer in Polish: Provide that the red Nike jacket can be found at the link';
    expect(answerAfterNarration(text)).toBe(
      'The first result is the Nike.com page with a red Windrunner jacket for $123.97.'
    );
  });

  it('leaves an answer that opens with its label alone', () => {
    const text = 'Answer: the museum opens at 10:00 on Sundays.';
    expect(answerAfterNarration(text)).toBe(text);
  });

  it('leaves a list whose items carry a colon alone', () => {
    const text =
      'Opening hours:\n- Monday: 9–17\n- Tuesday: 9–17\nThe answer depends on the holiday schedule.';
    expect(answerAfterNarration(text)).toBe(text);
  });

  it('keeps the whole text when the label is followed by almost nothing', () => {
    const text =
      'The page lists the price as 233 PLN for size 44.\n\nAnswer: yes';
    expect(answerAfterNarration(text)).toBe(text);
  });
});
