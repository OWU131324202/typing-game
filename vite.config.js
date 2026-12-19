import { defineConfig, loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const problemSchema = {
  type: 'object', additionalProperties: false,
  properties: { text: { type: 'string', minLength: 2, maxLength: 60 }, reading: { type: 'string', minLength: 2, maxLength: 40 } },
  required: ['text', 'reading']
};
function problemsSchema(count) {
  return {
    type: 'object', additionalProperties: false,
    properties: { problems: { type: 'array', minItems: count, maxItems: count, items: problemSchema } }, required: ['problems']
  };
}
const analysisSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    summary: { type: 'string', minLength: 1, maxLength: 500 }, weakPattern: { type: 'string', minLength: 1, maxLength: 100 },
    advice: { type: 'string', minLength: 1, maxLength: 300 }, challenge: { type: 'array', minItems: 3, maxItems: 6, items: problemSchema }
  }, required: ['summary', 'weakPattern', 'advice', 'challenge']
};
const generatePrompt = readFileSync(resolve('prompts/generate.md'), 'utf8');
const analysisPrompt = readFileSync(resolve('prompts/analyze.md'), 'utf8');

function readRequest(request) {
  return new Promise((resolve, reject) => {
    let raw = '';
    request.on('data', (chunk) => { raw += chunk; if (raw.length > 50000) { reject(new Error('Request body too large')); request.destroy(); } });
    request.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Invalid JSON')); }
    });
    request.on('error', reject);
  });
}
function sendJson(response, status, value) {
  response.statusCode = status; response.setHeader('Content-Type', 'application/json; charset=utf-8'); response.end(JSON.stringify(value));
}
function extractOutputText(data) {
  return (data.output || []).flatMap((item) => item.content || []).filter((part) => part.type === 'output_text').map((part) => part.text).join('');
}
async function generateResponse(schemaName, schema, instructions, input, { timeoutMs = 30000 } = {}) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw Object.assign(new Error('AI is not configured'), { status: 503 });
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-6-luna',
      instructions,
      input: JSON.stringify(input),
      text: { format: { type: 'json_schema', name: schemaName, strict: true, schema } }
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error?.message || 'AI request failed'), { status: 502 });
  console.info('[OpenAI] request succeeded', JSON.stringify({
    model: result.model || process.env.OPENAI_MODEL || 'gpt-6-luna',
    usage: result.usage || null
  }));
  const text = extractOutputText(result);
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('AI returned invalid structured data'), { status: 502 }); }
}
function aiRoutes() {
  const handler = async (request, response, next) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (!['/api/ai/generate', '/api/ai/analyze'].includes(pathname)) return next();
    if (request.method !== 'POST') return sendJson(response, 405, { error: 'POST required' });
    try {
      const body = await readRequest(request);
      if (pathname.endsWith('/generate')) {
        const questionCount = Number(body.questionCount);
        if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 100) {
          return sendJson(response, 400, { error: 'questionCount must be an integer from 1 to 100' });
        }
        const length = ['word', 'short', 'long', 'random'].includes(body.length) ? body.length : 'short';
        const genre = ['daily', 'polite', 'service', 'business', 'food', 'travel', 'animals', 'any'].includes(body.genre) ? body.genre : 'any';
        const genreName = { daily: '日常会話', polite: '敬語', service: '接客用語', business: 'ビジネス', food: '料理・食べ物', travel: '旅行', animals: '動物', any: 'おまかせ' }[genre];
        const requestText = typeof body.request === 'string' ? body.request.slice(0, 180) : '';
        const result = await generateResponse('kotoba_typing_problems', problemsSchema(questionCount),
          generatePrompt,
          { questionCount, length, genre: genreName, request: requestText },
          { timeoutMs: 90000 });
        const problems = Array.isArray(result.problems) ? result.problems : [];
        const seenTexts = new Set(), seenReadings = new Set();
        let duplicateCount = 0;
        for (const problem of problems) {
          const textKey = typeof problem?.text === 'string' ? problem.text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ja') : '';
          const readingKey = typeof problem?.reading === 'string' ? problem.reading.normalize('NFKC').trim() : '';
          if (seenTexts.has(textKey) || seenReadings.has(readingKey)) duplicateCount += 1;
          seenTexts.add(textKey);
          seenReadings.add(readingKey);
        }
        return sendJson(response, 200, { ...result, source: 'openai', requestedCount: questionCount, generatedCount: problems.length, duplicateCount });
      }
      const questions = Array.isArray(body.questions) ? body.questions.slice(0, 120) : [];
      const analysis = await generateResponse('kotoba_typing_analysis', analysisSchema,
        analysisPrompt,
        { score: Number(body.score) || 0, speed: Number(body.speed) || 0, accuracy: Number(body.accuracy) || 0, clearRate: Number(body.clearRate) || 0, elapsed: Number(body.elapsed) || 0, configuredQuestions: Number(body.configuredQuestions) || 0, timeLimit: body.timeLimit === null ? null : Number(body.timeLimit) || 0, correct: Number(body.correct) || 0, misses: Number(body.misses) || 0, completed: Number(body.completed) || 0, genre: String(body.genre || ''), length: String(body.length || ''), modeStats: body.modeStats || {}, errors: Array.isArray(body.errors) ? body.errors.slice(0, 80) : [], questions });
      return sendJson(response, 200, analysis);
    } catch (error) {
      return sendJson(response, error.status || 400, { error: error.message || 'Request failed' });
    }
  };
  return {
    name: 'kotoba-typing-ai-routes',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (!process.env.OPENAI_API_KEY && env.OPENAI_API_KEY) process.env.OPENAI_API_KEY = env.OPENAI_API_KEY;
  if (!process.env.OPENAI_MODEL && env.OPENAI_MODEL) process.env.OPENAI_MODEL = env.OPENAI_MODEL;
  return { plugins: [aiRoutes()] };
});
