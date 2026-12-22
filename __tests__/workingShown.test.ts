import { draftTail, showsItsWorking } from '../utils/web/agent/workingShown';

describe('showsItsWorking', () => {
  it.each([
    'We need to answer: "When was the previous time the Bank raised the rate?" From the page we saw rows.',
    'Die Frage ist: „Wie spät ist es in New York?“ Ich habe `convert_time` mit den Argumenten aufgerufen.',
    'Ich habe die Funktion `convert_time` mit den Parametern aufgerufen. Du landest um 17:55.',
    'मैं `convert_units` tool का उपयोग करूँगा: value = 53500000000',
    'न्यूयॉर्क में 6:00 बजे हैं। लेकिन मैंने पहले 7:30 कहा था। मैंने गलत किया हुआ होगा।',
    'Es ist 12:00 Uhr in New York.\n\nAntwort auf Deutsch.',
    'In Tokio jest 23:00. Odpowiedź w języku polskim: 23:00.',
    'It is 14:00 (actually 18:00 - 10:30? Wait, the tool result says 07:30).',
    '```tool_call web_open_page with target "https://example.com/usd-to-pkr"\n```',
    '<tool_call> <function=open_page> <parameter=page_number> 4 </parameter> </function> </tool_call>',
    'Otwółkowałem stronę "President of France". W tekście widać: "The current president is Emmanuel Macron".',
    "Borussia Dortmund last won the German championship in the 2011–12 season.  Let's provide that.",
    'The rate was raised in August 2023. Let me check the newer rows first.',
    'Otwórzę wynik 1. Zobaczę na stronie: "The current president is Emmanuel Macron".',
    'Obecnie prezydentem jest Emmanuel Macron. Odpowiadam: **Emmanuel Macron.**',
    'In Tokio landest du um 17:55. Dies ergibt sich aus dem Tool\u2011Antwort: „17:55“.',
    'Laut Tool-Ergebnis ist es 14:00 Uhr.',
    'Ich habe die Seite zur Tagesschau (Ergebnis 1) geöffnet. Dort steht: „Das Deutschlandticket kostet 63 €.“',
    'I opened the first result and it says the tower is 330 m tall.',
    'Approximately **259 euros**. I\'ll phrase: "Around 259 euros (including VAT)."',
    "Thus I'll answer: Un billet pour la Tour Eiffel coûte 36,70 €.",
    'لندن میں 9:00 بجے ہوں گے۔\n\n```json\n{\n "from": "London",\n "to": "Kolkata",\n "time": "9:00"\n}\n```',
    'Paris has 2.1 million people.\n```json\n{"name": "web_search", "arguments": {"query": "Paris population"}}\n```',
  ])('flags %s', (text) => {
    expect(showsItsWorking(text)).toBe(true);
  });

  it.each([
    'The Bank of England last raised Bank Rate on 3 August 2023, to 5.25%.',
    'W Tokio jest 23:00, czyli 8 godzin później niż w Warszawie.',
    'Du landest in Tokio um 17:55 Uhr Ortszeit, am Freitag, 18. Dezember.',
    'दुबई में शाम 4:30 बजे होंगे।',
    "David Bowie released Let's Dance in 1983.",
    'The film "Let Me In" came out in 2010.',
    'You can calculate it yourself: 2,500 kWh × 0.373 € = 932.50 € a year.',
    'Prezydentem Francji jest Emmanuel Macron, wybrany ponownie w 2022 roku.',
    'Wynik meczu to 2:1, a bramkę na wagę zwycięstwa strzelił Lewandowski.',
    'Za bezpieczeństwo odpowiadam ja – mówi kierownik budowy.',
    'Das Werkzeug kostet 20 € im Baumarkt.',
    "If you send me the receipt, I'll answer your question about the VAT.",
    'Ich habe die Seite nicht gefunden, die du meinst – nenn mir bitte die Adresse.',
    'The museum opened its new wing in 2019, and the result was a record year.',
    'Der Eintritt kostet 12 € (ermäßigt 6 €).',
    'According to the Wikipedia page (result 1), Atlanta is the capital of Georgia.',
    'W tekście ustawy nie ma tego przepisu, więc kara nie grozi.',
    'Here is the config:\n```json\n{"theme": "dark", "haptics": false}\n```',
  ])('leaves a plain answer alone: %s', (text) => {
    expect(showsItsWorking(text)).toBe(false);
  });
});

describe('draftTail', () => {
  it('keeps the end of a long draft, where the conclusion sits', () => {
    const draft = `${'x'.repeat(5000)} So the answer is 42.`;
    expect(draftTail(draft).endsWith('So the answer is 42.')).toBe(true);
    expect(draftTail(draft).length).toBeLessThan(draft.length);
  });
});
