import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matchesMediaSignature, validateUploadedMedia } from './media-storage';

describe('media upload validation', () => {
  it('accepts a PNG signature and rejects a mislabeled text file', () => {
    expect(matchesMediaSignature('image/png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(matchesMediaSignature('image/png', Buffer.from('not an image'))).toBe(false);
  });

  it('removes an uploaded file whose content does not match its declared type', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'shoppe-media-test-'));
    const path = join(directory, 'fake.png');
    try {
      await writeFile(path, 'not an image');
      await expect(validateUploadedMedia([{ filename: 'fake.png', mimetype: 'image/png', path }]))
        .rejects.toMatchObject({ status: 400 });
      await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
