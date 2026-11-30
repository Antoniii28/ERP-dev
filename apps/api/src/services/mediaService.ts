import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ValidationError } from '../middlewares/errorHandler.js';
import { MediaBlobModel } from '../models/MediaBlob.js';

/** Raíz del almacenamiento en disco. Respaldar esta carpeta junto con la base de datos. */
export const mediaRoot = () => resolve(process.env.MEDIA_DIR || 'storage/media');
/**
 * Dónde se guardan los archivos: «disk» (MEDIA_DIR) o «mongodb» (colección mediablobs).
 * En producción sin MEDIA_DIR se usa MongoDB: el disco de servicios como Render se borra al reiniciar o desplegar.
 */
export const mediaStorage = (): 'disk' | 'mongodb' => {
  const v = process.env.MEDIA_STORAGE?.trim().toLowerCase();
  if (v === 'mongodb' || v === 'disk') return v;
  return process.env.NODE_ENV === 'production' && !process.env.MEDIA_DIR ? 'mongodb' : 'disk';
};
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_THUMB_BYTES = 600 * 1024;
export const MAX_IMAGES_PER_MODEL = 12;
const MAX_SIDE = 6000;
const MIN_SIDE = 64;

export type ImageInfo = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp'; width: number; height: number };

/** Detecta el formato por su firma binaria (no por la extensión) y lee las dimensiones. */
export const inspectImage = (buf: Buffer): ImageInfo | null => {
  if (buf.length < 32) return null;
  // PNG
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && buf.toString('ascii', 12, 16) === 'IHDR')
    return { mime: 'image/png', ext: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  // WebP (RIFF....WEBP + VP8/VP8L/VP8X)
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { mime: 'image/webp', ext: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (chunk === 'VP8L' && buf[20] === 0x2f) {
      const b = buf.readUInt32LE(21);
      return { mime: 'image/webp', ext: 'webp', width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a)
      return { mime: 'image/webp', ext: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    return null;
  }
  // JPEG: busca el marcador SOFn
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1]!;
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        i += 2;
        continue;
      }
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) return null;
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { mime: 'image/jpeg', ext: 'jpg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
};

export const validateImage = (buf: unknown, maxBytes: number): ImageInfo & { bytes: number } => {
  if (!Buffer.isBuffer(buf) || !buf.length) throw new ValidationError('Selecciona una imagen JPG, PNG o WebP');
  if (buf.length > maxBytes) throw new ValidationError(`La imagen supera ${Math.round(maxBytes / 1024 / 1024 * 10) / 10} MB`);
  const info = inspectImage(buf);
  if (!info) throw new ValidationError('El archivo no es una imagen JPG, PNG o WebP válida');
  if (info.width < MIN_SIDE || info.height < MIN_SIDE) throw new ValidationError('La imagen es demasiado pequeña (mínimo 64 px)');
  if (info.width > MAX_SIDE || info.height > MAX_SIDE) throw new ValidationError('La imagen excede 6000 px por lado');
  return { ...info, bytes: buf.length };
};

const safeCompany = (companyId: string) => {
  if (!/^[a-f0-9]{24}$/i.test(companyId)) throw new ValidationError('Empresa no válida');
  return companyId.toLowerCase();
};
export const FILE_PATTERN = /^[a-f0-9]{32}(-t)?\.(jpg|png|webp)$/;

/** Escribe el archivo con nombre aleatorio generado por el servidor (nunca el nombre del usuario). */
export const storeFile = async (companyId: string, buf: Buffer, ext: string, thumb = false) => {
  const company = safeCompany(companyId);
  const file = randomBytes(16).toString('hex') + (thumb ? '-t' : '') + '.' + ext;
  if (!FILE_PATTERN.test(file)) throw new ValidationError('Archivo no válido');
  if (mediaStorage() === 'mongodb') {
    await MediaBlobModel.create({ companyId: company, file, mime: MIME[ext], bytes: buf.length, data: buf });
    return file;
  }
  const dir = join(mediaRoot(), company);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file), buf, { flag: 'wx', mode: 0o640 });
  return file;
};
export const removeFile = async (companyId: string, file: string | null | undefined) => {
  if (!file || !FILE_PATTERN.test(file)) return;
  if (mediaStorage() === 'mongodb') {
    await MediaBlobModel.deleteOne({ companyId: safeCompany(companyId), file });
    return;
  }
  await unlink(join(mediaRoot(), safeCompany(companyId), file)).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ENOENT') throw e;
  });
};
/** Lee un archivo guardado; null si no existe. */
export const readMedia = async (companyId: string, file: string): Promise<Buffer | null> => {
  if (!FILE_PATTERN.test(file)) throw new ValidationError('Archivo no válido');
  if (mediaStorage() === 'mongodb') {
    const blob = await MediaBlobModel.findOne({ companyId: safeCompany(companyId), file }).select('data');
    return blob ? Buffer.from(blob.data) : null;
  }
  return readFile(join(mediaRoot(), safeCompany(companyId), file)).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
};

// URLs firmadas: permiten <img src> sin exponer el token de sesión; caducan y están ligadas a empresa y archivo.
const secret = () => process.env.JWT_SECRET || 'dev-media-secret';
const sign = (companyId: string, file: string, exp: number) =>
  createHmac('sha256', secret()).update(`${companyId}/${file}:${exp}`).digest('base64url');
export const signedUrl = (companyId: string, file: string | null | undefined) => {
  if (!file) return null;
  const hour = 3600;
  const exp = (Math.floor(Date.now() / 1000 / hour) + 13) * hour; // 12–13 h, redondeado para caché
  const c = String(companyId).toLowerCase();
  return `/api/v1/media/${c}/${file}?exp=${exp}&sig=${sign(c, file, exp)}`;
};
export const verifySignature = (companyId: string, file: string, exp: unknown, sig: unknown) => {
  const e = Number(exp);
  if (!Number.isFinite(e) || e * 1000 < Date.now() || typeof sig !== 'string') return false;
  const expected = Buffer.from(sign(companyId.toLowerCase(), file, e));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
};
export const colorKeyOf = (color: unknown) =>
  typeof color === 'string' && color.trim() ? color.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-MX') : null;
