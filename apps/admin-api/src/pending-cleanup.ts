import {
  AdminDeleteUserCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';

const DAY_MS = 24 * 60 * 60 * 1000;
export const PENDING_SIGNUP_MAX_AGE_DAYS = 30;

export interface PendingCleanupResult {
  scanned: number;
  deleted: number;
  failed: number;
}

/**
 * Deletes Cognito accounts that never confirmed their email once they are
 * older than 30 days. These accounts have no profile row and only block a
 * fresh signup with the same email.
 */
export async function cleanupPendingSignups(
  cognito: CognitoIdentityProviderClient,
  userPoolId: string,
  now = Date.now(),
): Promise<PendingCleanupResult> {
  if (!userPoolId) throw new Error('COGNITO_USER_POOL_ID not configured');

  const cutoff = now - PENDING_SIGNUP_MAX_AGE_DAYS * DAY_MS;
  const targets: string[] = [];
  let scanned = 0;
  let paginationToken: string | undefined;

  do {
    const res = await cognito.send(new ListUsersCommand({
      UserPoolId: userPoolId,
      Filter: 'cognito:user_status = "UNCONFIRMED"',
      Limit: 60,
      PaginationToken: paginationToken,
    }));
    for (const user of res.Users ?? []) {
      scanned++;
      const created = user.UserCreateDate ? new Date(user.UserCreateDate).getTime() : NaN;
      if (Number.isNaN(created) || created > cutoff || !user.Username) continue;
      targets.push(user.Username);
    }
    paginationToken = res.PaginationToken;
  } while (paginationToken);

  let deleted = 0;
  let failed = 0;
  for (const username of targets) {
    try {
      await cognito.send(new AdminDeleteUserCommand({ UserPoolId: userPoolId, Username: username }));
      deleted++;
    } catch (err) {
      failed++;
      console.error('[pending-cleanup] failed to delete', username, err);
    }
  }

  return { scanned, deleted, failed };
}
