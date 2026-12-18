import { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import type SharpType from 'sharp';
import { UPLOAD_DIR } from '../utils/cloudinary';

// ── On-the-fly image resizing for /uploads ───────────────────────────
// GET /uploads/<file>?w=640  → the same picture, at most 640px wide, as WebP.
// Originals are never touched; each size is made once and kept on disk.
// Anything unexpected falls through to the original file, so an image can
// never go missing because of this step.

// Fixed list of sizes, so nobody can fill the disk by asking for ?w=1, 2, 3…
const WIDTHS = [96, 192, 384, 640, 960, 1280, 1920];
const CACHE_DIR = path.join(UPLOAD_DIR, '.resized');
const ONE_YEAR = 'public, max-age=31536000, immutable';
const RESIZABLE = /^[\w-]+\.(jpe?g|png|webp)$/i;

// If sharp can't load on this machine the originals are simply served.
let sharp: typeof SharpType | null = null;
try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    sharp = require('sharp');
    sharp!.cache(false);
    sharp!.concurrency(1);
} catch (err) {
    console.warn('⚠️  sharp is unavailable — serving original images:', (err as Error).message);
}

// Same size requested twice at once → one job, shared.
const jobs = new Map<string, Promise<void>>();
// A cold page asks for dozens of images together; keep the CPU load small.
const MAX_PARALLEL = 2;
let running = 0;
const waiting: (() => void)[] = [];

async function withSlot(work: () => Promise<void>): Promise<void> {
    if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
        await work();
    } finally {
        const next = waiting.shift();
        if (next) next(); // hands its slot over
        else running--;
    }
}

async function build(source: string, target: string, width: number): Promise<void> {
    await fs.promises.mkdir(CACHE_DIR, { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    try {
        await sharp!(source)
            .rotate() // keep the camera orientation
            .resize({ width, withoutEnlargement: true })
            .webp({ quality: 80 })
            .toFile(temp);
        await fs.promises.rename(temp, target);
    } catch (err) {
        await fs.promises.unlink(temp).catch(() => undefined);
        throw err;
    }
}

export async function imageResizer(req: Request, res: Response, next: NextFunction) {
    try {
        const wanted = Number(req.query.w);
        if (!sharp || !wanted || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        if (!req.headers.accept?.includes('image/webp') && !req.headers.accept?.includes('*/*')) return next();

        const name = path.basename(req.path);
        if (req.path !== `/${name}` || !RESIZABLE.test(name)) return next();

        const width = WIDTHS.find((w) => w >= wanted) ?? WIDTHS[WIDTHS.length - 1];
        const source = path.join(UPLOAD_DIR, name);
        const target = path.join(CACHE_DIR, `${name}-${width}.webp`);

        if (!fs.existsSync(target)) {
            if (!fs.existsSync(source)) return next();
            let job = jobs.get(target);
            if (!job) {
                job = withSlot(() => build(source, target, width)).finally(() => jobs.delete(target));
                jobs.set(target, job);
            }
            await job;
        }

        res.setHeader('Cache-Control', ONE_YEAR);
        res.type('image/webp');
        return res.sendFile(target, { dotfiles: 'allow', cacheControl: false }, (err) => {
            if (err && !res.headersSent) next();
        });
    } catch (err) {
        console.warn('Image resize failed, serving the original:', (err as Error).message);
        return next();
    }
}
