/**
 * Shared OpenRouter-backed LLM client.
 * All backend services import from here to avoid hanging requests.
 */
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from './openRouterCompat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '..', '.env') });

const apiKey = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;

let ai = null;

if (apiKey) {
  try {
    ai = createOpenRouterCompatibleClient(apiKey);
  } catch (error) {
    console.error('Failed to initialize shared OpenRouter client:', error.message);
  }
}

export { ai };
export const getAI = () => ai;
export const getLLMModel = () => getOpenRouterModel();
