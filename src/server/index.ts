import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4008);
const host = process.env.HOST ?? '0.0.0.0';

const { app } = await createApp();

