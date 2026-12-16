import {
  pricesMissingFromEvidence,
  withoutUnbackedPrices,
  reducedPricesGivenAsFull,
} from '../utils/web/agent/answerFigures';

const ALLEGRO =
  'Buty męskie Nike Air Max 90 Czarne Rozmiar 44 HM0628-001 4,65(116) | 114 osób kupiło ostatnio 469,00 zł';

describe('prices the answer states against what the tools read', () => {
  it('keeps a yearly difference worked out from two quoted monthly prices', () => {
    const answer =
      'Ab Januar 2027 kostet es 66,80 € statt 63 €. Pro Jahr zahlen Sie 45,60 € mehr.';
    expect(
      pricesMissingFromEvidence(
        answer,
        'Ab Januar 2027 kostet es 66,80 Euro statt bisher 63 Euro.',
        'Wie viel spare ich im Jahr, wenn ich es 12 Monate nutze?'
      )
    ).toEqual([]);
  });

  it('keeps the gap between two prices the answer states', () => {
    expect(
      pricesMissingFromEvidence(
        'Gold costs $117,604.85 per kg and one bitcoin $43,872.26, so gold is $73,732.59 more.',
        'Gold: $117,604.85 per kilogram\nBTC price: $43,872.26'
      )
    ).toEqual([]);
  });

  it('still flags a price no quoted figure leads to', () => {
    expect(
      pricesMissingFromEvidence(
        'Gold costs $117,604.85 per kg and one bitcoin $43,872.26, so gold is $70,000.00 more.',
        'Gold: $117,604.85 per kilogram\nBTC price: $43,872.26'
      )
    ).toEqual(['$70,000.00']);
  });

  it('does not let a price the answer invents vouch for a total built on it', () => {
    expect(
      pricesMissingFromEvidence(
        'One ticket is 80 zł, so three cost 240 zł.',
        'Bilet normalny: 95 zł',
        'Ile zapłacę za 3 bilety?'
      )
    ).toEqual(['80 zł', '240 zł']);
  });

  it('flags a rating given as a price', () => {
    expect(
      pricesMissingFromEvidence('**4,65 zł** za rozmiar 44.', ALLEGRO)
    ).toEqual(['4,65 zł']);
  });

  it('accepts a price the page shows in another number format', () => {
    expect(pricesMissingFromEvidence('They cost 469.00 PLN.', ALLEGRO)).toEqual(
      []
    );
  });

  it('accepts a price whose currency sits on the next line', () => {
    expect(
      pricesMissingFromEvidence(
        'Prosecco kostet 18,50 €.',
        'PROSECCO\n      18,50\n      €\n'
      )
    ).toEqual([]);
  });

  it('accepts a price followed by a size on the next line', () => {
    expect(
      pricesMissingFromEvidence(
        'Ab 1.699,00 €.',
        'ab | 1.699,00 €\n2000GB Tiefblau'
      )
    ).toEqual([]);
  });

  it('accepts a whole-number rounding of a listed price', () => {
    expect(
      pricesMissingFromEvidence('It costs about €1,200.', 'ab 1.199,90 €')
    ).toEqual([]);
  });

  it('accepts a price glued to the size before it', () => {
    expect(
      pricesMissingFromEvidence(
        '"Gr. - 42 69,95 €"',
        'Gr. - 42 69,95 € | 74,85 €'
      )
    ).toEqual([]);
  });

  it('flags a count shown as a price', () => {
    expect(
      pricesMissingFromEvidence(
        '- Gulaschsuppe: 126 €',
        'Gulaschsuppe bei 126 weiteren Restaurants in München'
      )
    ).toEqual(['126 €']);
  });

  it('accepts a total the calculator worked out even when the answer gives no operand', () => {
    expect(
      pricesMissingFromEvidence(
        '50 ग्राम सोने की कुल कीमत ₹5,42,123 है।',
        'The 24K Gold Price per Gram in India today is ₹10,842.46 INR.\n10842.46 * 50 = 542123\n(3 tool steps left.)'
      )
    ).toEqual([]);
  });

  it('keeps a yearly and monthly cost worked out from a price per kWh in cents', () => {
    expect(
      pricesMissingFromEvidence(
        'Bei 37,3 Cent pro kWh und 2500 kWh zahlen Sie 932,50 Euro im Jahr, also etwa 77,71 Euro pro Monat.',
        'Der durchschnittliche Strompreis liegt bei 37,3 Cent pro kWh (BDEW).',
        'Was kostet mich das im Jahr bei 2500 kWh Verbrauch?'
      )
    ).toEqual([]);
  });

  it('keeps a price in cents restated in euros and a monthly share of a calculated total', () => {
    const evidence =
      'Der Strompreis beträgt rund 37,2 Cent pro kWh.\n2500 * 0.372 = 930\n';
    expect(
      pricesMissingFromEvidence(
        'Bei 0,372 € pro kWh zahlen Sie im Jahr 930 €, im Monat 77,50 €.',
        evidence,
        'Was kostet mich das im Jahr bei 2500 kWh Verbrauch?'
      )
    ).toEqual([]);
  });

  it('still flags a yearly cost that the stated price per kWh does not lead to', () => {
    expect(
      pricesMissingFromEvidence(
        'Bei 37,3 Cent pro kWh und 2500 kWh zahlen Sie 1.250 Euro im Jahr.',
        'Der durchschnittliche Strompreis liegt bei 37,3 Cent pro kWh (BDEW).',
        'Was kostet mich das im Jahr bei 2500 kWh Verbrauch?'
      )
    ).toEqual(['1.250 Euro']);
  });

  it('accepts a fare a fare table lists without a currency sign, and a total for several people', () => {
    expect(
      pricesMissingFromEvidence(
        'एक वयस्क का किराया ₹3,235 है। चार लोगों के लिए कुल 3,235 × 4 = ₹12,940 होगा।',
        'वयस्क (12+) बच्चे (5-11) कुल किराया 1 वयस्क 1A 2A 3A | 5,335 | 3,235 | 2,405',
        'चार लोगों के लिए कुल कितना लगेगा?'
      )
    ).toEqual([]);
  });

  it('says nothing about an answer with no prices', () => {
    expect(pricesMissingFromEvidence('Open 10 to 18.', ALLEGRO)).toEqual([]);
  });
});

describe('dropping what still has no backing', () => {
  it('drops the list item and keeps the rest', () => {
    const answer = 'Auf der Karte:\n- Gulaschsuppe: 126 €\n- Prosecco: 18,50 €';
    expect(withoutUnbackedPrices(answer, ['126 €'])).toBe(
      'Auf der Karte:\n- Prosecco: 18,50 €'
    );
  });

  it('drops only the sentence that holds the price', () => {
    const answer =
      'Na Ceneo kosztuje 5664,00 zł. Raty do 199 zł są bez odsetek.';
    expect(withoutUnbackedPrices(answer, ['199 zł'])).toBe(
      'Na Ceneo kosztuje 5664,00 zł.'
    );
  });

  it('drops a whole sentence whose price has decimals, not just the part before the point', () => {
    const answer =
      'आज 24 कैरेट सोने की कीमत ₹10,842.46 प्रति ग्राम है। 50 ग्राम की कुल कीमत ₹5,42,123.80 INR है।';
    expect(withoutUnbackedPrices(answer, ['₹5,42,123.80'])).toBe(
      'आज 24 कैरेट सोने की कीमत ₹10,842.46 प्रति ग्राम है।'
    );
  });

  it('keeps a source link whole when the sentence before it is dropped', () => {
    const answer =
      'किराया ₹9,999 है।\nस्रोत: https://erail.in/train-fare/12952 पर देखें।';
    expect(withoutUnbackedPrices(answer, ['₹9,999'])).toBe(
      'स्रोत: https://erail.in/train-fare/12952 पर देखें।'
    );
  });

  it('keeps the answer when nothing would be left', () => {
    expect(withoutUnbackedPrices('**4,65 zł**', ['4,65 zł'])).toBe(
      '**4,65 zł**'
    );
  });
});

describe('reducedPricesGivenAsFull', () => {
  const page =
    'Gmach Główny Normalny: 45 zł / os. | Ulgowy: 35 zł / os. | Rodzinny: 90 zł';
  const question =
    'Ile kosztuje bilet normalny do Muzeum Narodowego w Krakowie?';

  it('flags a reduced ticket price given as the answer', () => {
    expect(
      reducedPricesGivenAsFull('Bilet kosztuje 35 zł.', page, question)
    ).toEqual(['35 zł']);
  });
  it('accepts the normal price', () => {
    expect(
      reducedPricesGivenAsFull('Bilet kosztuje 45 zł.', page, question)
    ).toEqual([]);
  });
  it('accepts a reduced price the answer calls reduced', () => {
    expect(
      reducedPricesGivenAsFull('Normalny 45 zł, ulgowy 35 zł.', page, question)
    ).toEqual([]);
  });
  it('accepts a reduced price when the user asked for one', () => {
    expect(
      reducedPricesGivenAsFull('35 zł.', page, 'Ile kosztuje bilet ulgowy?')
    ).toEqual([]);
  });
  it('ignores pages that do not label a normal price', () => {
    expect(
      reducedPricesGivenAsFull(
        'It costs €10.',
        'Students: €10',
        'How much is a ticket?'
      )
    ).toEqual([]);
  });
});
