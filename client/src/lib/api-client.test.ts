import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const getStoredToken = jest.fn<() => string | null>();

jest.unstable_mockModule('@/features/auth/token-storage', () => ({ getStoredToken }));

const { ApiError, apiRequest } = await import('./api-client');

const fetchMock = jest.fn<typeof fetch>();

/** A JSON response as the Kicks API would send it. */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The URL and options of the first fetch() call. */
function firstFetchCall(): { url: string; init: RequestInit; headers: Headers } {
  const [input, init = {}] = fetchMock.mock.calls[0] ?? [];
  const url =
    input instanceof Request ? input.url : input instanceof URL ? input.href : (input ?? '');
  return { url, init, headers: new Headers(init.headers) };
}

/** Awaits a promise that is expected to reject and returns the rejection reason. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject');
}

beforeEach(() => {
  getStoredToken.mockReset();
  getStoredToken.mockReturnValue(null);
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});

describe('apiRequest', () => {
  it('calls /api with GET by default and returns the data of a success response', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { user: { id: '1' } } }));

    const data = await apiRequest<{ user: { id: string } }>('/users/me');

    const { url, init, headers } = firstFetchCall();
    expect(url).toBe('/api/users/me');
    expect(init.method).toBe('GET');
    expect(init.body).toBeNull();
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.has('Content-Type')).toBe(false);
    expect(data).toEqual({ user: { id: '1' } });
  });

  it('sends no Authorization header when no token is stored', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: null }));

    await apiRequest('/users/me');

    expect(firstFetchCall().headers.has('Authorization')).toBe(false);
  });

  it('sends the stored token as a Bearer Authorization header', async () => {
    getStoredToken.mockReturnValue('header.payload.signature');
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: null }));

    await apiRequest('/users/me');

    expect(firstFetchCall().headers.get('Authorization')).toBe('Bearer header.payload.signature');
  });

  it('sends FormData as it is, letting the browser set the multipart content type', async () => {
    getStoredToken.mockReturnValue('header.payload.signature');
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, data: { url: 'https://res.cloudinary.com/x.jpg' } }, 201),
    );
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }));

    await apiRequest('/admin/product-images', { method: 'POST', body: form });

    const { init, headers } = firstFetchCall();
    expect(init.body).toBe(form);
    expect(headers.has('Content-Type')).toBe(false);
    expect(headers.get('Authorization')).toBe('Bearer header.payload.signature');
  });

  it('sends a JSON body with a JSON content type', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { token: 't' } }, 201));
    const body = { name: 'Ada', email: 'ada@example.com', password: 'correct-horse' };

    await apiRequest('/users', { method: 'POST', body });

    const { init, headers } = firstFetchCall();
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify(body));
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('throws an ApiError with the status, message and field errors of a failure', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: 'An account with this email already exists',
          fieldErrors: { email: ['An account with this email already exists'] },
        },
        409,
      ),
    );

    const error = await rejectionOf(apiRequest('/users', { method: 'POST', body: {} }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      message: 'An account with this email already exists',
      fieldErrors: { email: ['An account with this email already exists'] },
    });
  });

  it('uses empty field errors when a failure has none, such as a wrong password', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: 'Invalid email or password' }, 401),
    );

    const error = await rejectionOf(apiRequest('/sessions', { method: 'POST', body: {} }));

    expect(error).toMatchObject({ status: 401, message: 'Invalid email or password' });
    expect((error as InstanceType<typeof ApiError>).fieldErrors).toEqual({});
  });

  it('throws an ApiError with status 0 when the network request fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const error = await rejectionOf(apiRequest('/users/me'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 0,
      message: "We couldn't reach Kicks. Check your connection and try again.",
    });
  });

  it('throws a generic ApiError when the response is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 }));

    const error = await rejectionOf(apiRequest('/users/me'));

    expect(error).toMatchObject({
      status: 502,
      message: 'Something went wrong. Please try again.',
    });
  });
});

describe('apiRequest cancellation signal', () => {
  it('passes the caller signal to fetch', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { products: [] } }));
    const controller = new AbortController();

    await apiRequest('/products', { signal: controller.signal });

    expect(firstFetchCall().init.signal).toBe(controller.signal);
  });

  it('sends a null signal when the caller gives none', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: null }));

    await apiRequest('/products');

    expect(firstFetchCall().init.signal).toBeNull();
  });

  it('returns the data when a signal is given but never aborted', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { products: [] } }));

    const data = await apiRequest<{ products: [] }>('/products', {
      signal: new AbortController().signal,
    });

    expect(data).toEqual({ products: [] });
  });

  it('re-throws the original abort error, not a network ApiError, when the request is cancelled', async () => {
    const controller = new AbortController();
    const abortError = new DOMException('The operation was aborted.', 'AbortError');
    fetchMock.mockImplementation(() => {
      controller.abort();
      return Promise.reject(abortError);
    });

    const error = await rejectionOf(apiRequest('/products', { signal: controller.signal }));

    expect(error).toBe(abortError);
    expect(error).not.toBeInstanceOf(ApiError);
  });

  it('re-throws the abort reason when the signal was aborted before the request', async () => {
    const controller = new AbortController();
    const abortError = new DOMException('The operation was aborted.', 'AbortError');
    controller.abort(abortError);
    fetchMock.mockImplementation(() => Promise.reject(abortError));

    const error = await rejectionOf(apiRequest('/products', { signal: controller.signal }));

    expect(error).toBe(abortError);
    expect(error).not.toBeInstanceOf(ApiError);
  });

  it('still reports a network failure as ApiError status 0 when the signal was not aborted', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const error = await rejectionOf(
      apiRequest('/products', { signal: new AbortController().signal }),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 0,
      message: "We couldn't reach Kicks. Check your connection and try again.",
    });
  });

  it('still throws an ApiError for an API failure response when a signal is given', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, error: 'Validation failed', fieldErrors: { category: ['Invalid'] } },
        400,
      ),
    );

    const error = await rejectionOf(
      apiRequest('/products?category=sandals', { signal: new AbortController().signal }),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      message: 'Validation failed',
      fieldErrors: { category: ['Invalid'] },
    });
  });
});
