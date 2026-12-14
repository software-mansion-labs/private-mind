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

  it('keeps what follows an answer label that names the language', () => {
    const text =
      'The question asks for the height of Minar-e-Pakistan.\n\nSo the height is approximately 60 meters.\n\nTherefore, the answer in Urdu:\nمینار پاکستان کی اونچائی تقریباً 60 میٹر ہے۔';
    expect(answerAfterNarration(text)).toBe(
      'مینار پاکستان کی اونچائی تقریباً 60 میٹر ہے۔'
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
  it('drops the number of a search result the model quotes as an ID', () => {
    expect(
      answerAfterNarration(
        'The most relevant result (ID 3) is the GSMArena page. It lists 3582 mAh.'
      )
    ).toBe('The most relevant result is the GSMArena page. It lists 3582 mAh.');
  });

  it('drops a result number written with a hash', () => {
    expect(
      answerAfterNarration('Netflix costs ₹149 a month (result #1).')
    ).toBe('Netflix costs ₹149 a month.');
  });

  it('keeps a number in brackets that is not a result reference', () => {
    const text = 'The tower is 330 m (1083 ft) tall [2].';
    expect(answerAfterNarration(text)).toBe(text);
  });
  it('drops an opening that only says which result the answer came from', () => {
    expect(
      answerAfterNarration(
        'The most relevant result (ID 1) from SmartPrix mentions that the cheapest Netflix plan costs Rs 149.'
      )
    ).toBe('The cheapest Netflix plan costs Rs 149.');
  });
  it('keeps an opening that carries the answer itself', () => {
    const text = 'The page lists the price as 233 PLN for size 44.';
    expect(answerAfterNarration(text)).toBe(text);
  });
});
