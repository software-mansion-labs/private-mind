export class DamagedDownloadError extends Error {
  constructor(source: string) {
    super(`The downloaded file does not match the published one: ${source}`);
    this.name = 'DamagedDownloadError';
  }
}
