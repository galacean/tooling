import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { isRecord } from '../config/validation';

const execute = promisify(execFile);

type FetchCommand = (args: string[], directory: string) => Promise<void>;

function stderrOf(error: unknown): string {
  return isRecord(error) && typeof error['stderr'] === 'string' ? error['stderr'] : '';
}

function transientFailure(error: unknown): boolean {
  const stderr = stderrOf(error);

  if (/couldn't find remote ref|repository .*not found|authentication failed|permission denied|returned error: (?:401|403|404)/iu.test(stderr)) {
    return false;
  }

  return /empty reply from server|HTTP2 framing layer|HTTP\/2.*(?:error|not supported|not closed)|unsupported HTTP version|connection reset|failed to connect|could not resolve host|timed out|TLS connection was non-properly terminated|unexpected (?:EOF|disconnect)|early EOF|remote end hung up|returned error: (?:500|502|503|504)/iu.test(stderr) ||
    isRecord(error) && error['killed'] === true && error['signal'] === 'SIGTERM';
}

const runGit: FetchCommand = async (args, directory) => {
  try {
    const { stdout, stderr } = await execute('git', args, {
      cwd: directory, encoding: 'utf8', timeout: 60_000, maxBuffer: 8 * 1024 * 1024,
    });

    process.stdout.write(stdout);
    process.stderr.write(stderr);
  } catch (error) {
    process.stderr.write(stderrOf(error));
    throw error;
  }
};

/** Retry only transport failures; never turn an unavailable tag into a successful build. */
export async function fetchAPITag(
  directory: string,
  version: string,
  run: FetchCommand = runGit,
  pause: (milliseconds: number) => Promise<unknown> = delay,
): Promise<void> {
  let httpVersion = 'HTTP/2';

  for (let attempt = 1; attempt <= 3; attempt++) {
    const args = ['-c', `http.version=${httpVersion}`, 'fetch', '--depth=1', 'origin', `refs/tags/${version}`];

    try {
      await run(args, directory);

      return;
    } catch (error) {
      if (attempt === 3 || !transientFailure(error)) { throw error; }
      const milliseconds = attempt * 1000;

      console.warn(`[docs-tools][api generate][WARN] Git fetch ${version} over ${httpVersion} failed; retrying over HTTP/1.1 (${attempt + 1}/3) in ${milliseconds}ms`);
      httpVersion = 'HTTP/1.1';
      await pause(milliseconds);
    }
  }
}
