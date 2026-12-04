import type { PullRequestDetails } from './github';

export {
  fetchPullRequest,
  parseGitHubRepository,
  queryWithJSDOM,
} from './github';

interface PullRequest extends PullRequestDetails {
  pr: string;
  url: string;
}

export async function printPR(
  pullRequests: PullRequest[],
  options: { printBody?: boolean } = {},
): Promise<void> {
  const { default: configConventional } =
    await import('@commitlint/config-conventional');
  const commitTypes = configConventional.rules['type-enum'][2];

  pullRequests.forEach(pullRequest => {
    const { pr, url, author, title, body } = pullRequest;
    const isConventionalTitle = commitTypes.some(type =>
      new RegExp(`^${type}(?:\\(\\S+\\))?:\\s.+`, 'i').test(title),
    );

    if (!isConventionalTitle || title.includes('docs: ')) {
      return;
    }

    const titleText = title.charAt(0).toLocaleUpperCase() + title.slice(1);

    console.info(`- ${titleText}. [#${pr}](${url}) @${author}`);

    if (options.printBody === true) {
      for (const line of body.split(/\r?\n/)) {
        console.info(line ? `  ${line}` : '');
      }
    }
  });
}
