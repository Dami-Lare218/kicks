/** Router state that asks the login and signup pages to return somewhere after success. */
export interface ReturnState {
  from: string;
}

const HOME_PATH = '/';

/**
 * Where to go after a successful login or signup. Only a local path is trusted:
 * it must start with a single `/` and contain no backslash or whitespace, so
 * `//host`, `/\host` and full URLs (open redirects) fall back to the home page. A query string such as `?size=40` is kept.
 */
export function getReturnPath(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) {
    return HOME_PATH;
  }

  const { from } = state;
  if (typeof from !== 'string' || !from.startsWith('/')) {
    return HOME_PATH;
  }
  // Browsers ignore tabs and newlines in URLs and treat `\` like `/`, so any of
  // them could turn the path into `//host`. A real app path never contains them.
  if (from.startsWith('//') || /[\\\s]/.test(from)) {
    return HOME_PATH;
  }
  return from;
}

/** Router state to pass along between login and signup, or undefined when there is none. */
export function toReturnState(state: unknown): ReturnState | undefined {
  const from = getReturnPath(state);
  return from === HOME_PATH ? undefined : { from };
}
