// Claude client. AI features turn on when an Anthropic credential is present
// (ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or MERIDIAN_AI=on with an `ant auth login`
// profile). MERIDIAN_AI=off always turns them off.
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = process.env.MERIDIAN_AI_MODEL || 'claude-opus-5-5';
// Server-side refusal fallback: if the model declines, the API re-runs the request on
// Anthropic's recommended fallback model inside the same call.
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };

let client = null;

export function aiEnabled() {
  if (process.env.MERIDIAN_AI === 'off') return false;
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.MERIDIAN_AI === 'on');
}

export function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

// For tests: swap in a client pointed at a local stand-in for the API.
export function setClient(c) {
  client = c;
}

// Readable message for an API error.
export function aiErrorMessage(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.';
  if (e instanceof Anthropic.RateLimitError) return 'The AI is rate-limited right now. Try again in a minute.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the AI service. Check the internet connection.';
  if (e instanceof Anthropic.APIError) return `AI service error (${e.status}): ${e.message}`;
  return e?.message || 'Unexpected AI error.';
}

export const isBadRequest = (e) => e instanceof Anthropic.BadRequestError;

// Text of a response, or a clear error when the model declined or was cut off.
export function textOf(response) {
  if (response.stop_reason === 'refusal') throw new Error('The AI declined this request.');
  return response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

// One-shot writing task (report narratives, document drafts).
export async function writeWithClaude({ system, prompt, effort = 'medium', maxTokens = 8000 }) {
  const response = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    ...FALLBACK,
    output_config: { effort },
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'max_tokens') throw new Error('The AI response was cut off. Try again.');
  return textOf(response);
}
