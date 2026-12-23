import { claimsAnActionRan } from '../utils/tools/claimedAction';

describe('claimsAnActionRan', () => {
  it.each([
    'Reminder (alarm) for 6:10 has been removed. 🔔',
    'Ustawiam alarm na 19:15. Zajęto na to w aplikacji Clock.',
    'Alaż został zmieniony na 19:15.',
    'Usunąłem alarm na 6:10.',
    'Wysłałam SMS do Ani.',
    "I've set an alarm for 7:00.",
  ])(
    'reads %j, seen on the S26 Ultra, as a claim that something was done',
    (text) => {
      expect(claimsAnActionRan(text)).toBe(true);
    }
  );

  it.each([
    'Czy chcesz, żebym ustawił alarm na 7?',
    'Nie ustawiłam alarmu. Podaj godzinę.',
    'I can set an alarm if you tell me the time.',
    'The alarm was not set.',
    'Aby ustawić przypomnienie, podaj dokładną godzinę.',
    'Ala ma kota.',
  ])('reads %j as no claim', (text) => {
    expect(claimsAnActionRan(text)).toBe(false);
  });
});
