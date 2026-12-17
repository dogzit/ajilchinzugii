import { afterEach, describe, expect, it, vi } from 'vitest';

/** robots.ts reads the environment when it loads, so each case loads it afresh. */
async function robotsWith(env: Record<string, string>) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://ajilchinzugii.com');
  vi.stubEnv('VERCEL_ENV', '');
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const { default: robots } = await import('../../src/app/robots');
  const { rules, sitemap } = robots();
  const [rule] = Array.isArray(rules) ? rules : [rules];
  return { rule, sitemap };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('robots.txt', () => {
  const live = { DEPLOY_ENV: 'production', NEXT_PUBLIC_ALLOW_INDEXING: 'true' };

  it('lets a crawler fetch what it needs to render a page', async () => {
    const { rule, sitemap } = await robotsWith(live);
    expect(rule?.allow).toBe('/');
    expect([rule?.disallow].flat().some((path) => path?.startsWith('/_next'))).toBe(
      false,
    );
    expect(sitemap).toBe('https://ajilchinzugii.com/sitemap.xml');
  });

  it('keeps the admin panel, the API and the handbook out', async () => {
    const { rule } = await robotsWith(live);
    expect(rule?.disallow).toEqual(['/admin', '/admin/', '/api/', '/guide']);
  });

  it('turns every crawler away until indexing is opened', async () => {
    const { rule } = await robotsWith({ ...live, NEXT_PUBLIC_ALLOW_INDEXING: 'false' });
    expect(rule?.disallow).toBe('/');
  });
});
