import { handler } from './handler';
import { verifyServiceToken } from './auth';
import { computeOurAnalytics, fetchGa4 } from './analytics';

jest.mock('./auth', () => ({ verifyServiceToken: jest.fn() }));
jest.mock('./analytics', () => ({
  computeOurAnalytics: jest.fn(),
  fetchGa4: jest.fn(),
}));
jest.mock('@aws-sdk/lib-dynamodb', () => {
  const send = jest.fn();
  return {
    DynamoDBDocumentClient: { from: jest.fn(() => ({ send })) },
    send,
    GetCommand: jest.fn((i) => i),
    UpdateCommand: jest.fn((i) => i),
    DeleteCommand: jest.fn((i) => i),
    ScanCommand: jest.fn((i) => i),
  };
});

// Deferred call: handler.ts constructs the client during import, before
// mockCognitoSend is initialised (const TDZ), so resolve it per call.
const mockCognitoSend = jest.fn();
jest.mock('@aws-sdk/client-cognito-identity-provider', () => ({
  CognitoIdentityProviderClient: jest.fn(() => ({
    send: (...args: unknown[]) => mockCognitoSend(...args),
  })),
  ListUsersCommand: jest.fn((i) => i),
  AdminDeleteUserCommand: jest.fn((i) => i),
}));

const mockVerify = verifyServiceToken as jest.Mock;
const mockComputeOurAnalytics = computeOurAnalytics as jest.Mock;
const mockFetchGa4 = fetchGa4 as jest.Mock;
const { send } = require('@aws-sdk/lib-dynamodb') as { send: jest.Mock };

function event(method: string, rawPath: string, body?: unknown, query?: Record<string, string>) {
  return {
    requestContext: { http: { method, path: rawPath } },
    headers: { authorization: 'Bearer tok' },
    rawPath,
    queryStringParameters: query,
    body: body ? JSON.stringify(body) : undefined,
    isBase64Encoded: false,
  } as never;
}

describe('admin-api handler', () => {
  beforeEach(() => { jest.clearAllMocks(); mockVerify.mockResolvedValue(true); });

  it('returns 401 when the token is invalid', async () => {
    mockVerify.mockResolvedValue(false);
    const res = await handler(event('GET', '/users/u1'));
    expect(res.statusCode).toBe(401);
  });

  it('GET /swagger.json serves the OpenAPI spec without auth', async () => {
    mockVerify.mockResolvedValue(false);
    const res = await handler(event('GET', '/swagger.json'));
    expect(res.statusCode).toBe(200);
    const spec = JSON.parse(res.body ?? '{}');
    expect(spec.openapi).toBe('3.0.1');
    expect(spec.paths['/users/{userId}']).toBeDefined();
  });

  it('GET /swagger serves the Swagger UI page without auth', async () => {
    mockVerify.mockResolvedValue(false);
    const res = await handler(event('GET', '/swagger'));
    expect(res.statusCode).toBe(200);
    expect(String(res.body)).toContain('swagger-ui');
  });

  it('GET returns the full user profile', async () => {
    send.mockResolvedValue({ Item: { userId: 'u1', email: 'a@b.com', displayName: 'A' } });
    const res = await handler(event('GET', '/users/u1'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toMatchObject({ userId: 'u1', email: 'a@b.com' });
  });

  it('GET returns 404 when missing', async () => {
    send.mockResolvedValue({});
    const res = await handler(event('GET', '/users/u1'));
    expect(res.statusCode).toBe(404);
  });

  it('GET returns 404 for an unmapped path', async () => {
    const res = await handler(event('GET', '/nope'));
    expect(res.statusCode).toBe(404);
  });

  it('GET /pending-signups lists unconfirmed Cognito users, newest first', async () => {
    process.env['COGNITO_USER_POOL_ID'] = 'test-pool';
    mockCognitoSend.mockResolvedValueOnce({
      Users: [
        { Username: 'old@x.com', UserCreateDate: new Date('2026-11-28T18:42:25.000Z'), Attributes: [{ Name: 'email', Value: 'old@x.com' }] },
        { Username: 'new@x.com', UserCreateDate: new Date('2026-11-30T08:07:49.000Z'), Attributes: [{ Name: 'email', Value: 'new@x.com' }, { Name: 'name', Value: 'Bakir' }] },
      ],
    });
    const res = await handler(event('GET', '/pending-signups'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual({
      signups: [
        { username: 'new@x.com', email: 'new@x.com', displayName: 'Bakir', createdAt: '2026-11-30T08:07:49.000Z' },
        { username: 'old@x.com', email: 'old@x.com', displayName: 'old', createdAt: '2026-11-28T18:42:25.000Z' },
      ],
      total: 2,
    });
    expect(mockCognitoSend.mock.calls[0][0]).toMatchObject({
      UserPoolId: 'test-pool',
      Filter: 'cognito:user_status = "UNCONFIRMED"',
    });
  });

  it('PUT rejects unknown fields', async () => {
    const res = await handler(event('PUT', '/users/u1', { hacker: true }));
    expect(res.statusCode).toBe(400);
  });

  it('PUT rejects a valid field mixed with an unknown field', async () => {
    const res = await handler(event('PUT', '/users/u1', { displayName: 'B', hacker: true }));
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ error: 'unknown field hacker' });
  });

  it('PUT rejects invalid JSON body', async () => {
    const res = await handler({
      requestContext: { http: { method: 'PUT', path: '/users/u1' } },
      headers: { authorization: 'Bearer tok' },
      body: '{not-json',
      isBase64Encoded: false,
    } as never);
    expect(res.statusCode).toBe(400);
  });

  it('PUT rejects a type mismatch (displayName must be string)', async () => {
    const res = await handler(event('PUT', '/users/u1', { displayName: 123 }));
    expect(res.statusCode).toBe(400);
  });

  it('PUT rejects a type mismatch (favoriteRagas must be string array)', async () => {
    const res = await handler(event('PUT', '/users/u1', { favoriteRagas: 'Kalyani' }));
    expect(res.statusCode).toBe(400);
  });

  it('PUT rejects a bad preference type', async () => {
    const res = await handler(event('PUT', '/users/u1', { preferences: { notificationsEnabled: 'yes' } }));
    expect(res.statusCode).toBe(400);
  });

  it('PUT updates allowed fields (displayName, favoriteRagas)', async () => {
    send.mockResolvedValue({ Attributes: { userId: 'u1', displayName: 'B' } });
    const res = await handler(event('PUT', '/users/u1', { displayName: 'B', favoriteRagas: ['Kalyani'] }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toMatchObject({ userId: 'u1', displayName: 'B' });
  });

  it('DELETE returns deleted', async () => {
    const res = await handler(event('DELETE', '/users/u1'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ deleted: true });
  });

  it('returns 405 for unsupported methods', async () => {
    const res = await handler(event('PATCH', '/users/u1'));
    expect(res.statusCode).toBe(405);
  });

  it('PUT rejects a JSON null body', async () => {
    const res = await handler({
      requestContext: { http: { method: 'PUT', path: '/users/u1' } },
      headers: { authorization: 'Bearer tok' },
      body: 'null',
      isBase64Encoded: false,
    } as never);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ error: 'Invalid JSON' });
  });

  it('PUT rejects an empty object body (no allowed fields)', async () => {
    const res = await handler(event('PUT', '/users/u1', {}));
    expect(res.statusCode).toBe(400);
  });

  it('PUT rejects a request with no body at all', async () => {
    const res = await handler(event('PUT', '/users/u1'));
    expect(res.statusCode).toBe(400);
  });

  it('OPTIONS returns 200 with an empty body', async () => {
    const res = await handler(event('OPTIONS', '/users/u1'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual({});
  });

  it('PUT rejects an invalid theme preference', async () => {
    const res = await handler(event('PUT', '/users/u1', { preferences: { theme: 'neon' } }));
    expect(res.statusCode).toBe(400);
  });

  it('PUT rejects an invalid instrument preference', async () => {
    const res = await handler(event('PUT', '/users/u1', { preferences: { instrument: 'flute' } }));
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 for a malformed percent-encoded userId', async () => {
    const res = await handler(event('GET', '/users/%E0%A4%A'));
    expect(res.statusCode).toBe(400);
  });

  it('returns 500 with a generic message when DynamoDB fails', async () => {
    send.mockRejectedValue(new Error('dynamo down'));
    const res = await handler(event('GET', '/users/u1'));
    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ error: 'Internal server error' });
  });

  it('GET /users returns 500 with a generic message when DynamoDB fails', async () => {
    send.mockRejectedValue(new Error('dynamo down'));
    const res = await handler(event('GET', '/users'));
    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ error: 'Internal server error' });
  });

  it('GET /users returns a paged, sorted slice with total', async () => {
    send.mockResolvedValue({
      Items: [
        { userId: 'u1', email: 'b@b.com', displayName: 'Bob', createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z', photoUrl: null },
        { userId: 'u2', email: 'a@a.com', displayName: 'Alice', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', photoUrl: 'https://cdn/a.jpg' },
        { userId: 'u3', email: 'c@c.com', displayName: 'Carol', createdAt: '2026-01-03T00:00:00.000Z', updatedAt: null, photoUrl: null },
      ],
    });
    // page=1, pageSize=2, sortBy=displayName asc
    const res = await handler(event('GET', '/users', undefined, { page: '1', pageSize: '2', sortBy: 'displayName', sortDir: 'asc' }));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body ?? '{}');
    expect(body.total).toBe(3);
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(2);
    expect(body.users.map((u: any) => u.displayName)).toEqual(['Alice', 'Bob']);
  });

  it('GET /users sorts descending by email', async () => {
    send.mockResolvedValue({
      Items: [
        { userId: 'u1', email: 'a@a.com', displayName: 'A', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
        { userId: 'u2', email: 'c@c.com', displayName: 'C', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
        { userId: 'u3', email: 'b@b.com', displayName: 'B', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
      ],
    });
    const res = await handler(event('GET', '/users', undefined, { sortBy: 'email', sortDir: 'desc' }));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body ?? '{}');
    expect(body.users.map((u: any) => u.email)).toEqual(['c@c.com', 'b@b.com', 'a@a.com']);
  });

  it('GET /users filters by search and returns the correct page', async () => {
    send.mockResolvedValue({
      Items: [
        { userId: 'u1', email: 'alice@a.com', displayName: 'Alice', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
        { userId: 'u2', email: 'bob@b.com', displayName: 'Bob', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
      ],
    });
    const res = await handler(event('GET', '/users', undefined, { search: 'alice' }));
    const body = JSON.parse(res.body ?? '{}');
    expect(body.users).toHaveLength(1);
    expect(body.users[0].displayName).toBe('Alice');
    expect(body.total).toBe(1);
  });

  it('GET /users rejects an unknown sortBy with 400', async () => {
    send.mockResolvedValue({ Items: [] });
    const res = await handler(event('GET', '/users', undefined, { sortBy: 'hacker' }));
    expect(res.statusCode).toBe(400);
  });

  it('GET /users maps fields to UserRow (photoUrl → thumbnail)', async () => {
    send.mockResolvedValue({
      Items: [
        { userId: 'u1', email: 'a@a.com', displayName: 'Alice', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', photoUrl: 'https://cdn/a.jpg' },
      ],
    });
    const res = await handler(event('GET', '/users'));
    const body = JSON.parse(res.body ?? '{}');
    expect(body.users[0]).toEqual({
      userId: 'u1', displayName: 'Alice', email: 'a@a.com',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', thumbnail: 'https://cdn/a.jpg', totalMinutes: 0,
    });
  });

  it('GET /users maps stats.totalMinutes into totalMinutes (0 default)', async () => {
    send.mockResolvedValue({
      Items: [
        { userId: 'u1', email: 'a@a.com', displayName: 'A', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null, stats: { totalMinutes: 120 } },
        { userId: 'u2', email: 'b@b.com', displayName: 'B', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
      ],
    });
    const res = await handler(event('GET', '/users'));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body ?? '{}');
    expect(body.users.find((u: any) => u.userId === 'u1').totalMinutes).toBe(120);
    expect(body.users.find((u: any) => u.userId === 'u2').totalMinutes).toBe(0);
  });

  it('GET /users sorts by totalMinutes numerically (asc)', async () => {
    send.mockResolvedValue({
      Items: [
        { userId: 'u1', email: 'a@a.com', displayName: 'A', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null, stats: { totalMinutes: 100 } },
        { userId: 'u2', email: 'b@b.com', displayName: 'B', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null, stats: { totalMinutes: 20 } },
        { userId: 'u3', email: 'c@c.com', displayName: 'C', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null, photoUrl: null },
      ],
    });
    const res = await handler(event('GET', '/users', undefined, { sortBy: 'totalMinutes', sortDir: 'asc' }));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body ?? '{}');
    expect(body.users.map((u: any) => u.totalMinutes)).toEqual([0, 20, 100]);
  });

  it('GET /feedback returns mapped rows newest first', async () => {
    send.mockResolvedValue({
      Items: [
        { feedbackId: 'f1', email: 'a@test.com', name: 'A', category: 'suggestion', rating: 4, message: 'old', createdAt: '2026-01-01T00:00:00.000Z' },
        { feedbackId: 'f2', email: 'b@test.com', name: '', category: 'comment', rating: 5, message: 'new', createdAt: '2026-01-03T00:00:00.000Z' },
        { feedbackId: 'f3', email: 'c@test.com', name: 'C', category: 'problem', rating: 1, message: 'mid', createdAt: '2026-01-02T00:00:00.000Z' },
      ],
    });
    const res = await handler(event('GET', '/feedback'));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body ?? '{}');
    expect(body.total).toBe(3);
    expect(body.feedback.map((f: any) => f.feedbackId)).toEqual(['f2', 'f3', 'f1']);
    expect(body.feedback[0]).toEqual({
      feedbackId: 'f2', email: 'b@test.com', name: '', category: 'comment', rating: 5, message: 'new', createdAt: '2026-01-03T00:00:00.000Z',
    });
  });

  it('GET /feedback returns 500 when DynamoDB fails', async () => {
    send.mockRejectedValue(new Error('dynamo down'));
    const res = await handler(event('GET', '/feedback'));
    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ error: 'Internal server error' });
  });

  it('GET /analytics/our returns the computeOurAnalytics result', async () => {
    const payload = {
      totals: { registeredUsers: 3, sessions: 5, practiceMinutes: 42, dau: 1, wau: 2, mau: 3 },
      series: [{ date: '2026-09-03', signups: 1, activeDevices: 1, sessions: 5, minutes: 42 }],
    };
    mockComputeOurAnalytics.mockResolvedValue(payload);
    const res = await handler(event('GET', '/analytics/our'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual(payload);
    expect(mockComputeOurAnalytics).toHaveBeenCalledTimes(1);
  });

  it('GET /analytics/our returns 500 when computeOurAnalytics throws', async () => {
    mockComputeOurAnalytics.mockRejectedValue(new Error('dynamo down'));
    const res = await handler(event('GET', '/analytics/our'));
    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ error: 'Internal server error' });
  });

  it('GET /analytics/ga4 returns { configured:false } when the property id is PLACEHOLDER', async () => {
    mockFetchGa4.mockResolvedValue({ configured: false });
    const res = await handler(event('GET', '/analytics/ga4'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ configured: false });
    expect(mockFetchGa4).toHaveBeenCalledTimes(1);
  });

  it('runs pending-signup cleanup for EventBridge scheduled events without an API token', async () => {
    process.env['COGNITO_USER_POOL_ID'] = 'test-pool';
    const oldDate = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    mockCognitoSend.mockImplementation(async (cmd: Record<string, unknown>) => {
      if ('Filter' in cmd) return { Users: [{ Username: 'old@x.com', UserCreateDate: oldDate }] };
      return {};
    });
    mockVerify.mockResolvedValue(false);

    const res = await handler({ source: 'aws.events', 'detail-type': 'Scheduled Event' } as never);

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual({ scanned: 1, deleted: 1, failed: 0 });
    expect(mockVerify).not.toHaveBeenCalled();
  });
});
