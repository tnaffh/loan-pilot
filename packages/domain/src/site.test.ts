import {
  canUseSiteTemplate,
  classifyHost,
  createTenantSchema,
  customDomainSchema,
  parseSiteContent,
  resolveSiteTemplate,
  siteTemplatesForTenant,
  tenantSlugSchema,
} from './site';

describe('classifyHost', () => {
  const root = 'loanpilot.example';

  it('treats the root domain, with or without www and a port, as the platform site', () => {
    expect(classifyHost('loanpilot.example', root)).toEqual({ kind: 'platform' });
    expect(classifyHost('WWW.LoanPilot.example:443', root)).toEqual({ kind: 'platform' });
  });

  it('reads a single label under the root as a tenant slug', () => {
    expect(classifyHost('kala.loanpilot.example', root)).toEqual({ kind: 'slug', slug: 'kala' });
    expect(classifyHost('kala.localhost:3000', 'localhost')).toEqual({
      kind: 'slug',
      slug: 'kala',
    });
  });

  it('never reads a reserved or nested label as a tenant', () => {
    expect(classifyHost('api.loanpilot.example', root)).toEqual({
      kind: 'domain',
      domain: 'api.loanpilot.example',
    });
    expect(classifyHost('a.b.loanpilot.example', root)).toEqual({
      kind: 'domain',
      domain: 'a.b.loanpilot.example',
    });
  });

  it("treats anything else as a tenant's own domain, dropping www", () => {
    expect(classifyHost('www.raccoonsfinance.com', root)).toEqual({
      kind: 'domain',
      domain: 'raccoonsfinance.com',
    });
  });

  it('does not mistake a look-alike suffix for the root', () => {
    expect(classifyHost('evil-loanpilot.example', root)).toEqual({
      kind: 'domain',
      domain: 'evil-loanpilot.example',
    });
  });

  it('treats every host as a tenant domain when no root is configured', () => {
    expect(classifyHost('raccoonsfinance.com', null)).toEqual({
      kind: 'domain',
      domain: 'raccoonsfinance.com',
    });
  });
});

describe('tenantSlugSchema', () => {
  it('accepts DNS-safe slugs and lower-cases them', () => {
    expect(tenantSlugSchema.parse('Kalahari-Cash')).toBe('kalahari-cash');
  });

  it.each(['ab', '1abc', 'abc-', 'a--b', 'has space', 'api', 'www', 'pilot'])(
    'rejects %s',
    (slug) => {
      expect(tenantSlugSchema.safeParse(slug).success).toBe(false);
    },
  );
});

describe('customDomainSchema', () => {
  it('normalises case and drops www', () => {
    expect(customDomainSchema.parse('WWW.Example.com')).toBe('example.com');
  });

  it.each(['https://example.com', 'example', 'example.com/path', 'exa mple.com'])(
    'rejects %s',
    (value) => {
      expect(customDomainSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('site templates', () => {
  it('offers the Raccoons template to Raccoons only', () => {
    expect(siteTemplatesForTenant('rfs').map((template) => template.id)).toContain('rfs');
    expect(siteTemplatesForTenant('kala').map((template) => template.id)).not.toContain('rfs');
    expect(canUseSiteTemplate('kala', 'rfs')).toBe(false);
  });

  it('falls back to the default for unknown or forbidden stored values', () => {
    expect(resolveSiteTemplate('kala', 'rfs')).toBe('trust');
    expect(resolveSiteTemplate('kala', 'nonsense')).toBe('trust');
    expect(resolveSiteTemplate('kala', null)).toBe('trust');
    expect(resolveSiteTemplate('kala', 'bold')).toBe('bold');
    expect(resolveSiteTemplate('rfs', 'rfs')).toBe('rfs');
  });
});

describe('parseSiteContent', () => {
  it('degrades malformed stored content to an empty object', () => {
    expect(parseSiteContent({ headline: 42 })).toEqual({});
    expect(parseSiteContent(null)).toEqual({});
    expect(parseSiteContent({ headline: ' Hello ' })).toEqual({ headline: 'Hello' });
  });
});

describe('createTenantSchema', () => {
  it('applies defaults and upper-cases the monogram', () => {
    const parsed = createTenantSchema.parse({
      name: 'Kalahari Cash',
      short: 'kc',
      slug: 'kalahari',
      adminName: 'Anna Shikongo',
      adminEmail: 'Anna@Kalahari.example',
    });

    expect(parsed).toMatchObject({
      short: 'KC',
      plan: 'starter',
      template: 'trust',
      accent: '#25397a',
      adminEmail: 'anna@kalahari.example',
    });
  });

  it('rejects a reserved address', () => {
    const result = createTenantSchema.safeParse({
      name: 'X Lender',
      short: 'XL',
      slug: 'admin',
      adminName: 'A Person',
      adminEmail: 'a@x.example',
    });

    expect(result.success).toBe(false);
  });
});
