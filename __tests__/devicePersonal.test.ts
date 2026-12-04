import {
  Contact,
  getPermissionsAsync,
  requestPermissionsAsync,
} from 'expo-contacts';
import { deviceContacts } from '../utils/tools/devicePersonal';

const MAMA = { fullName: 'Mama', phones: [{ number: '+48 602 500 600' }] };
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
