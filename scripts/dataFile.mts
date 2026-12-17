/**
 * Large generated data as one piece of text, read with JSON.parse when the server starts. Written as code, its hundreds of
 * thousands of values made Vercel's build analyze them one by one: 7 minutes, then no end (2026-12-17).
 */
export const asText = (json: string) => `JSON.parse(\`${json.replace(/[\\`]|\$\{/g, '\\$&')}\`)`;
