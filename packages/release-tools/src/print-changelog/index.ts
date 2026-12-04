import chalk from 'chalk';
import { Select } from 'enquirer';
import simpleGit from 'simple-git';
import {
  fetchPullRequest,
  parseGitHubRepository,
  queryWithJSDOM,
} from './github';
import { printPR } from './utils';

async function main(): Promise<void> {
  const { Command } = await import('commander');
  const program = new Command();

  program
    .name('print-changelog')
    .argument('[repository-path]')
    .option('-b, --body', 'print the pull request body')
    .option('-p, --proxy-url <url>', 'SOCKS proxy URL')
    .option('-r, --repository <owner/repository>', 'GitHub repository')
    .option('-B, --base-branch <branch>', 'base branch', 'main')
    .parse(process.argv);

  const options = program.opts<{
    body: boolean;
    proxyUrl?: string;
    repository?: string;
    baseBranch: string;
  }>();
  const [targetRepository = process.cwd()] = program.args;
  const git = simpleGit(targetRepository);
  const tags = await git.tags();
  const prompt = new Select({
    name: 'fromVersion',
    message: 'Please choose tag to compare with the target branch:',
    choices: tags.all
      .filter(tag => !tag.includes('experimental'))
      .filter(tag => !tag.includes('alpha'))
      .filter(tag => !tag.includes('resource'))
      .reverse()
      .slice(0, 50),
  });
  const fromVersion = await prompt.run();
  const repositoryOption = options.repository;
  const targetBranch = options.baseBranch;
  const logs = await git.log({ from: fromVersion, to: targetBranch });
  let repository = repositoryOption;

  if (repository === undefined || repository.length === 0) {
    const origin = await git.remote(['get-url', 'origin']);

    if (origin === undefined || origin.length === 0) {
      throw new Error(
        'Configure an origin remote or pass -r/--repository owner/repository.',
      );
    }

    repository = origin;
  }

  repository = parseGitHubRepository(repository);
  const pullRequests = [];

  for (const [index, commit] of logs.all.entries()) {
    const text = `${commit.message} ${commit.body}`;
    const pullRequestNumbers = [...text.matchAll(/#(\d+)/g)]
      .map(match => match[1])
      .filter((number): number is string => number !== undefined);

    console.info(
      `[${index + 1}/${logs.all.length}]`,
      commit.hash.slice(0, 6),
      '-',
      pullRequestNumbers.length
        ? pullRequestNumbers.map(number => `#${number}`).join(',')
        : '?',
    );

    for (const pullRequestNumber of pullRequestNumbers) {
      const { response, html } = await fetchPullRequest(
        pullRequestNumber,
        repository,
        options.proxyUrl,
      );
      const details = queryWithJSDOM(html);

      pullRequests.push({
        ...details,
        pr: pullRequestNumber,
        url: response.url,
      });
    }
  }

  console.info('\n', chalk.green('Done. Here is the log:'), '\n');
  await printPR(pullRequests.reverse(), { printBody: options.body });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
