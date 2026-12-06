import {
  Contact,
  getPermissionsAsync,
  requestPermissionsAsync,
} from 'expo-contacts';
import { deviceContacts } from '../utils/tools/devicePersonal';

const MAMA = { fullName: 'Mama', phones: [{ number: '+48 602 500 600' }] };
const ANIA = {
  fullName: 'Ania Kowalska',
  phones: [{ number: '+48 600 100 200' }],
};
const PRIYA = {
  fullName: 'प्रिया शर्मा',
  phones: [{ number: '+91 98100 00000' }],
};
const TOMASZ = {
  fullName: 'Tomasz Nowak',
  phones: [{ number: '+48 601 300 400' }],
};

describe('deviceContacts', () => {
  beforeEach(() => {
    (requestPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
    (getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
  });

  it('keeps the contacts whose name starts with what was asked, not those that only contain it', async () => {
    (Contact.getAllDetails as jest.Mock).mockResolvedValueOnce([MAMA, TOMASZ]);
    const found = await deviceContacts().findContacts('ma');
    expect(found).toEqual([
      { name: 'Mama', phones: [{ number: '+48 602 500 600' }], emails: [] },
    ]);
  });

  it('finds a declined name by its first letters when the address book has no direct match', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MAMA, TOMASZ]);
    const found = await deviceContacts().findContacts('Tomka');
    expect(found).toEqual([expect.objectContaining({ name: 'Tomasz Nowak' })]);
  });

  it('finds a contact saved in Latin letters when asked in Devanagari', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MAMA, ANIA, TOMASZ]);
    const found = await deviceContacts().findContacts('अनिया');
    expect(found).toEqual([expect.objectContaining({ name: 'Ania Kowalska' })]);
  });

  it('finds a contact saved in Devanagari when asked in Latin letters', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MAMA, PRIYA, TOMASZ]);
    const found = await deviceContacts().findContacts('Priya');
    expect(found).toEqual([expect.objectContaining({ name: 'प्रिया शर्मा' })]);
  });

  it('finds Mama, not a name that starts like it, when asked for माँ', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { fullName: 'Manoj Kumar', phones: [{ number: '+91 98111 11111' }] },
        MAMA,
      ]);
    const found = await deviceContacts().findContacts('माँ');
    expect(found).toEqual([expect.objectContaining({ name: 'Mama' })]);
  });

  it('finds the contact saved as Mama when asked for mom', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MAMA, TOMASZ]);
    const found = await deviceContacts().findContacts('mom');
    expect(found).toEqual([expect.objectContaining({ name: 'Mama' })]);
  });

  it('finds who holds a number written with or without the country code', async () => {
    (Contact.getAllDetails as jest.Mock).mockResolvedValue([MAMA, TOMASZ]);
    await expect(
      deviceContacts().findContactByAddress('601-300-400', 'phone')
    ).resolves.toEqual(expect.objectContaining({ name: 'Tomasz Nowak' }));
    await expect(
      deviceContacts().findContactByAddress('+48 700 800 900', 'phone')
    ).resolves.toBeNull();
  });

  it('matches an email address whatever its letter case', async () => {
    (Contact.getAllDetails as jest.Mock).mockResolvedValueOnce([
      { fullName: 'Anna Kowalska', emails: [{ address: 'Anna@Example.com' }] },
    ]);
    await expect(
      deviceContacts().findContactByAddress('anna@example.com', 'email')
    ).resolves.toEqual(expect.objectContaining({ name: 'Anna Kowalska' }));
  });

  it('looks an address up without asking for the contacts permission', async () => {
    (requestPermissionsAsync as jest.Mock).mockClear();
    (getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
    });
    await expect(
      deviceContacts().findContactByAddress('+48 700 800 900', 'phone')
    ).resolves.toBe('denied');
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });
});
