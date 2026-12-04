import chalk from 'chalk';
import { JSDOM } from 'jsdom';

export interface PullRequestDetails {
  author: string;
  body: string;
  title: string;
}

export function queryWithJSDOM(html: string): PullRequestDetails {
  const dom = new JSDOM(html);
  const { document } = dom.window;
  const titleElement = document.querySelector(
    '[data-component="PH_Title"] [data-component="Text"]',
  );
  const authorElement = document.querySelector(
    '[id^="pullrequest-"] .timeline-comment-header .author',
  );

  if (!titleElement || !authorElement) {
    throw new Error(
      'Could not find the pull request title or author in the GitHub page.',
    );
  }

  const copyMarkdown = document.querySelector(
    '[data-dd-action-name="pr.description.copy_markdown"]',
  );
  const markdown = copyMarkdown?.getAttribute('value') ?? '';
  const body = markdown
    .replace(
      /<!--\s*This is an auto-generated comment:[^>]*-->[\s\S]*?<!--\s*end of auto-generated comment:[^>]*-->/gi,
      '',
    )
    .trim();

  return {
    title: titleElement.textContent?.trim() ?? '',
    author: authorElement.textContent?.trim() ?? '',
    body,
  };
}

export function parseGitHubRepository(value: string): string {
  const repository = value
    .trim()
    .replace(
      /^(?:https?:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)/i,
      '',
    )
    .replace(/\.git$/i, '');

  if (!/^[^/\s]+\/[^/\s]+$/.test(repository)) {
    throw new Error(
      `Expected a GitHub repository in owner/repository format, received: ${value}`,
    );
  }

  return repository;
}

interface PullRequestResponse {
  ok: boolean;
  status: number;
  url: string;
}

const nodeFetchPromise = import('node-fetch').then(module => module.default);

async function createProxyAgent(proxyUrl?: string) {
  if (proxyUrl === undefined || proxyUrl.length === 0) {
    return undefined;
  }

  const { SocksProxyAgent } = await import('socks-proxy-agent');

  return new SocksProxyAgent(proxyUrl);
}

async function fetchPullRequestOnce(
  url: string,
  pullRequestNumber: string,
  proxyUrl?: string,
): Promise<{ response: PullRequestResponse; html: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const [nodeFetch, agent] = await Promise.all([
      nodeFetchPromise,
      createProxyAgent(proxyUrl),
    ]);
    const response = await nodeFetch(url, {
      agent,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `GitHub returned ${response.status} for pull request #${pullRequestNumber}.`,
      );
    }

    return { response, html: await response.text() };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPullRequest(
  pullRequestNumber: string,
  repository: string,
  proxyUrl?: string,
): Promise<{ response: PullRequestResponse; html: string }> {
  const url = `https://github.com/${repository}/pull/${pullRequestNumber}`;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await fetchPullRequestOnce(url, pullRequestNumber, proxyUrl);
    } catch (error) {
      if (attempt === 3) {
        throw error;
      }

      console.info(chalk.red(`Fetch error: ${String(error)}`));
      console.info(chalk.red(`Retrying (attempt ${attempt + 1}/3)...`));
    }
  }

  throw new Error(`Failed to fetch pull request #${pullRequestNumber}.`);
}
