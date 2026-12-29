import { getStore } from '@netlify/blobs';
import { makeHandler } from './handler.mjs';

export default makeHandler(getStore);
export const config = { path: '/api/*' };
