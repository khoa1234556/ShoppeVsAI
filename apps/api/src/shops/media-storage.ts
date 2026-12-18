import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Request } from 'express';

export const mediaDirectory = process.env.UPLOAD_DIR ?? resolve(process.cwd(), 'uploads');

const allowedTypes: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm'
};

const allowedAvatarTypes: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

interface UploadFile {
  mimetype: string;
}

export interface StoredUpload extends UploadFile {
  filename: string;
  path: string;
}

export async function validateUploadedMedia(files: StoredUpload[]) {
  try {
    for (const file of files) {
      const handle = await open(file.path, 'r');
      let header: Buffer;
      try {
        header = Buffer.alloc(16);
        const { bytesRead } = await handle.read(header, 0, header.length, 0);
        header = header.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
      if (!matchesMediaSignature(file.mimetype, header)) {
        throw new BadRequestException('Nội dung tệp không khớp với định dạng ảnh hoặc video đã khai báo.');
      }
    }
  } catch (error) {
    await Promise.allSettled(files.map((file) => unlink(file.path)));
    throw error;
  }
}

export function matchesMediaSignature(mimetype: string, header: Buffer) {
  switch (mimetype) {
    case 'image/jpeg':
      return header.length >= 3 && header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case 'image/png':
      return header.length >= 8 && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case 'image/gif':
      return header.subarray(0, 6).toString('ascii') === 'GIF87a'
        || header.subarray(0, 6).toString('ascii') === 'GIF89a';
    case 'image/webp':
      return header.length >= 12 && header.subarray(0, 4).toString('ascii') === 'RIFF'
        && header.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'video/mp4':
      return header.length >= 12 && header.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/webm':
      return header.length >= 4 && header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    default:
      return false;
  }
}

const { diskStorage } = require('multer') as {
  diskStorage(options: {
    destination: (request: Request, file: UploadFile, callback: (error: Error | null, path: string) => void) => void;
    filename: (request: Request, file: UploadFile, callback: (error: Error | null, filename: string) => void) => void;
  }): unknown;
};

export const productMediaUploadOptions = {
  storage: diskStorage({
    destination: (_request, _file, callback) => {
      mkdirSync(mediaDirectory, { recursive: true });
      callback(null, mediaDirectory);
    },
    filename: (_request, file, callback) => {
      callback(null, `${randomUUID()}${allowedTypes[file.mimetype] ?? ''}`);
    }
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 8 },
  fileFilter: (_request: Request, file: UploadFile, callback: (error: Error | null, acceptFile: boolean) => void) => {
    if (!allowedTypes[file.mimetype]) {
      callback(new BadRequestException('Chỉ chấp nhận ảnh JPEG, PNG, WebP, GIF và video MP4, WebM.'), false);
      return;
    }
    callback(null, true);
  }
};

export const avatarUploadOptions = {
  storage: diskStorage({
    destination: (_request, _file, callback) => {
      mkdirSync(mediaDirectory, { recursive: true });
      callback(null, mediaDirectory);
    },
    filename: (_request, file, callback) => {
      callback(null, `${randomUUID()}${allowedAvatarTypes[file.mimetype] ?? ''}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request: Request, file: UploadFile, callback: (error: Error | null, acceptFile: boolean) => void) => {
    if (!allowedAvatarTypes[file.mimetype]) {
      callback(new BadRequestException('Ảnh đại diện chỉ hỗ trợ JPEG, PNG, WebP hoặc GIF.'), false);
      return;
    }
    callback(null, true);
  }
};
