# GitHub public repository viewer

GitHub Center requests public repository, branch, commit and Actions run data from the GitHub REST API in the browser. The owner and repository fields choose a repository name, while requests go only to api.github.com. No account authorization or credential is used.

The viewer displays the response data that GitHub returns. A repository, branch, commit or workflow request error is shown as an error or an unavailable result. It does not create repositories, publish project files, create commits, push branches, merge pull requests, manage webhooks or deploy applications.

GitHub applies unauthenticated request rate limits. The viewer explains HTTP 403 rate-limit and permission responses and does not retry them automatically. Workflow data is optional. If that request fails, repository, branch and commit data can still display.

The current test uses mocked REST responses. No test writes to a real GitHub repository.