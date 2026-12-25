import { AdminDeleteUserCommand, ListUsersCommand } from '@aws-sdk/client-cognito-identity-provider';
import { cleanupPendingSignups } from './pending-cleanup';

const NOW = new Date('2026-12-24T12:00:00.000Z').getTime();
const daysAgo = (n: number) => new Date(NOW - n * 24 * 60 * 60 * 1000);

function makeClient() {
  return { send: jest.fn() } as unknown as { send: jest.Mock };
}

describe('cleanupPendingSignups', () => {
  it('deletes unconfirmed accounts older than 30 days and keeps recent ones', async () => {
    const client = makeClient();
    client.send
      .mockResolvedValueOnce({
        Users: [
          { Username: 'old@x.com', UserCreateDate: daysAgo(31) },
          { Username: 'recent@x.com', UserCreateDate: daysAgo(29) },
        ],
      })
      .mockResolvedValue({});

    const result = await cleanupPendingSignups(client as never, 'pool-1', NOW);

    expect(result).toEqual({ scanned: 2, deleted: 1, failed: 0 });
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(ListUsersCommand);
    expect(client.send.mock.calls[0][0].input).toMatchObject({
      UserPoolId: 'pool-1',
      Filter: 'cognito:user_status = "UNCONFIRMED"',
    });
    const deletes = client.send.mock.calls.map((c) => c[0]).filter((c) => c instanceof AdminDeleteUserCommand);
    expect(deletes).toHaveLength(1);
    expect(deletes[0].input).toEqual({ UserPoolId: 'pool-1', Username: 'old@x.com' });
  });

  it('follows pagination tokens and deletes matches from every page', async () => {
    const client = makeClient();
    client.send
      .mockResolvedValueOnce({
        Users: [{ Username: 'old1@x.com', UserCreateDate: daysAgo(45) }],
        PaginationToken: 'page-2',
      })
      .mockResolvedValueOnce({
        Users: [{ Username: 'old2@x.com', UserCreateDate: daysAgo(60) }],
      })
      .mockResolvedValue({});

    const result = await cleanupPendingSignups(client as never, 'pool-1', NOW);

    expect(result).toEqual({ scanned: 2, deleted: 2, failed: 0 });
    const listCalls = client.send.mock.calls.map((c) => c[0]).filter((c) => c instanceof ListUsersCommand);
    expect(listCalls).toHaveLength(2);
    expect(listCalls[1].input.PaginationToken).toBe('page-2');
  });

  it('continues deleting when one delete fails and counts the failure', async () => {
    const client = makeClient();
    const old1 = { Username: 'old1@x.com', UserCreateDate: daysAgo(40) };
    const old2 = { Username: 'old2@x.com', UserCreateDate: daysAgo(41) };
    let listDone = false;
    client.send.mockImplementation(async (cmd: unknown) => {
      if (cmd instanceof ListUsersCommand && !listDone) {
        listDone = true;
        return { Users: [old1, old2] };
      }
      if (cmd instanceof AdminDeleteUserCommand && cmd.input.Username === 'old1@x.com') {
        throw new Error('delete failed');
      }
      return {};
    });

    const result = await cleanupPendingSignups(client as never, 'pool-1', NOW);

    expect(result).toEqual({ scanned: 2, deleted: 1, failed: 1 });
  });

  it('ignores accounts with a missing or invalid creation date', async () => {
    const client = makeClient();
    client.send.mockResolvedValueOnce({
      Users: [{ Username: 'nodate@x.com' }, { Username: 'bad@x.com', UserCreateDate: 'nope' }],
    });

    const result = await cleanupPendingSignups(client as never, 'pool-1', NOW);

    expect(result).toEqual({ scanned: 2, deleted: 0, failed: 0 });
  });
});
