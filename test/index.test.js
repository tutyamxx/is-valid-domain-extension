import { jest } from '@jest/globals';

const fetchTlds = jest.fn();
jest.doMock('axios', () => ({ default: { get: fetchTlds } }));

let isValidDomainExtension;

beforeEach(async () => {
    jest.resetModules();
    fetchTlds.mockReset().mockResolvedValue({ data: '# Version 1\r\n COM \r\nORG\nXN--FIQS8S\nXN--Q9JYB4C\n' });
    ({ default: isValidDomainExtension } = await import('../index.js'));
});

afterEach(() => {
    jest.restoreAllMocks();
});

const validLegitimateDomainExtensions = [
    'www.example.com',                 // --| ASCII
    'http://example.org',              // --| ASCII
    'http://example.中国',             // --| Unicode
    'https://example.みんな',          // --| Unicode
    'https://example.xn--fiqs8s',      // --| Punycode
    'https://example.COM',             // --| Uppercase TLD
    '  https://example.com  '          // --| Surrounding whitespace
];

const invalidDomainExtensions = [
    'https://example.comdasdsadasdsadasdsa',  // --| Invalid TLD
    'http://example.comxxxxxx',               // --| Invalid TLD
    'http://example',                         // --| No TLD
    'http://example.wolterskluwer'            // --| Not an actual IANA TLD
];

test('Check for valid domain extensions', async () => {
    for (const urlElement of validLegitimateDomainExtensions) {
        expect(await isValidDomainExtension(urlElement)).toBe(true);
    }
});

test('Check for invalid domain extensions', async () => {
    for (const urlElement of invalidDomainExtensions) {
        expect(await isValidDomainExtension(urlElement)).toBe(false);
    }
});

test('Should return false if url param is not specified or empty', async () => {
    expect(await isValidDomainExtension()).toBe(false);
    expect(await isValidDomainExtension('')).toBe(false);
    expect(await isValidDomainExtension(null)).toBe(false);
});

test('Should return false if url param is not a string', async () => {
    expect(await isValidDomainExtension(123)).toBe(false);
    expect(await isValidDomainExtension({})).toBe(false);
    expect(await isValidDomainExtension(['example.com'])).toBe(false);
});

test('Should handle concurrent calls', async () => {
    const results = await Promise.all([
        isValidDomainExtension('https://example.com'),
        isValidDomainExtension('https://example.org'),
        isValidDomainExtension('https://example.invalidtld')
    ]);

    expect(results).toEqual([true, true, false]);
    expect(fetchTlds).toHaveBeenCalledTimes(1);
});

test('Rejects whitespace without fetching the TLD list', async () => {
    expect(await isValidDomainExtension('   ')).toBe(false);
    expect(fetchTlds).not.toHaveBeenCalled();
});

test('Rejects an extension when punycode conversion fails', async () => {
    jest.spyOn(jest.requireActual('punycode/'), 'toASCII').mockImplementationOnce(() => {
        throw new RangeError('Invalid extension');
    });

    expect(await isValidDomainExtension('example.com')).toBe(false);
    expect(fetchTlds).not.toHaveBeenCalled();
});

test('Retries after a shared request fails without a cached list', async () => {
    fetchTlds.mockRejectedValueOnce(new Error('Offline'));

    const results = await Promise.all([
        isValidDomainExtension('example.com'),
        isValidDomainExtension('example.org')
    ]);

    expect(results).toEqual([false, false]);
    expect(fetchTlds).toHaveBeenCalledTimes(1);
    expect(await isValidDomainExtension('example.com')).toBe(true);
    expect(fetchTlds).toHaveBeenCalledTimes(2);
});

test('Reuses the list for 24 hours and falls back to it if refresh fails', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    const day = 24 * 60 * 60 * 1000;

    expect(await isValidDomainExtension('example.com')).toBe(true);
    now.mockReturnValue(day - 1);
    expect(await isValidDomainExtension('example.org')).toBe(true);
    expect(fetchTlds).toHaveBeenCalledTimes(1);

    now.mockReturnValue(day);
    fetchTlds.mockRejectedValueOnce(new Error('Offline'));
    expect(await isValidDomainExtension('example.com')).toBe(true);
    expect(fetchTlds).toHaveBeenCalledTimes(2);
});
