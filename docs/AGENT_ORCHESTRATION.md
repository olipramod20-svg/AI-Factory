# Agent orchestration

The Agent Center persists workflows in D1. A planner produces a validated dependency graph through the Phase 3 router. The manager coordinates claims, dependencies, budgets and human reviews. Independent tasks can be claimed concurrently. Each step executes at most one task and persists its result before returning.

## Roles

| Agent | Responsibility |
| --- | --- |
| Manager | Coordinates workflow state and review checkpoints |
| Planner | Produces the task graph and assigns specialist roles |
| Research | Analyzes supplied material and identifies constraints |
| Architect | Describes components, data structures and interfaces |
| Developer | Produces text files for explicit application to the project |
| Asset Creator | Describes asset requirements and known provenance |
| Tester | Proposes tests and evaluates supplied results |
| Deployment | Produces deployment preparation checklists |

The manager currently uses deterministic coordination. Specialists use routed model calls. Research has no retrieval tool, asset creation has no image generation tool, and testing and deployment agents do not run tests or deploy applications. Their outputs describe proposed work. The developer can write approved text files to the project file store through an explicit apply action. No generated code is executed.

## Lifecycle

1. Create a workflow for an existing project.
2. Run ready tasks. The planner returns a JSON task graph. Duplicate keys, unknown dependencies and cycles are rejected.
3. Review the plan. Approval makes eligible tasks ready. Independent tasks can run in parallel.
4. Review each result. An optional routed reviewer records feedback. A human approves, requests changes or rejects the result.
5. Apply approved developer files explicitly. File contents are stored in R2 and version metadata in D1.
6. Completion is recorded when all remaining tasks are completed or cancelled.

Project Builder supplies relevant file versions to agent tasks. Applying a change to an existing file requires the matching expectedVersion and a recorded context reference for that task. A checkpoint is created before applying the files.

Task state is stored in D1. Pending tasks wait for dependencies, ready tasks can be claimed, running tasks have a lease, and results move to review. Waiting tasks pause when no compatible free model is available. Failed tasks can be retried or reassigned within limits. Cancelling a task also cancels its unstarted dependents. Pausing and cancelling a workflow prevent new claims. Running calls may finish before a pause takes effect. Cancellation discards late results.

The command center drives steps while the user selects Run ready tasks. Each request claims at most one task. There is no scheduled queue consumer or always-on worker. Reopen the workflow and run ready tasks to continue after an interruption. Expired leases can be reclaimed for text generation within the call budget.

## Communication and context

Messages record the workflow, project, task, sender, recipient, type, content, artifact references and timestamp. They are stored in D1 and displayed in the activity feed. Artifacts remain available across requests. Prompts include the request, task instructions, selected dependency artifacts and the latest review feedback within a character limit. Selection truncates text; it does not use a separate summarization model.

## Routing and limits

Every specialist generation and optional agent review passes through the central router with free-only selection. The router checks capabilities, context, verified access, reported quota and availability. Transient failures can use bounded fallback. Routing history records actual attempts and distinguishes reported usage from estimates.

Workflow creation accepts an optional limits object. Values can lower the default ceilings shown below.

| Limit | Default ceiling |
| --- | --- |
| maxTasks | 16 including planner |
| concurrency | 3 |
| maxCalls | 3 per task including review and fallback |
| maxRetries | 2 revisions or retries |
| durationMs | 3600000 |
| contextChars | 6000 |
| artifactChars | 16000 |
| maxMessages | 250 |

The router additionally limits attempt time and count. A provider call may continue remotely after a local timeout if its binding cannot cancel it. Quotas are only as current as provider observations.

## Cloudflare configuration

Apply migrations 0001 through 0006 in order to D1. Configure the existing R2 binding for project file application. The optional Workers AI binding is included when FACTORY_WORKERS_AI is true. WORKERS_AI_FREE_PLAN must also be set to confirmed for the adapter to register. Set this only after confirming the account is on Workers Free and the selected model is available under its free allocation.

Migration 0006 adds a documented catalog entry for Llama 3.3 70B FP8 Fast. It remains ineligible until the operator verifies actual account access, supported structured output, capability labels and output limits, then updates the model metadata and corresponding indexed fields. Set availability to available, verificationStatus to verified and freeTierStatus to verified_free only when supported by that verification. Set maxOutputTokens to the confirmed limit. Registry verification is not automated.

Cloudflare documents a daily free allocation and charges above the allocation on Workers Paid. Some models require paid billing. The application cannot independently verify the account plan, and the confirmation setting is an operator assertion. Local development with the remote binding sends requests to Cloudflare. See [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [bindings](https://developers.cloudflare.com/workers-ai/configuration/bindings/) and [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/).

## API

All paths are under /api/v1.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /agents | List profiles |
| GET | /agents/:id | Retrieve a profile |
| GET | /agents/:id/tasks | List agent tasks |
| POST | /agents/workflows | Create with projectId, request and optional limits |
| GET | /agents/workflows | List workflows |
| GET | /agents/workflows/:id | Retrieve state, tasks, dependencies, artifacts, messages and reviews |
| GET | /agents/workflows/:id/report | Retrieve the current completion report |
| POST | /agents/workflows/:id/step | Claim and execute one ready task |
| POST | /agents/workflows/:id/pause | Pause new claims |
| POST | /agents/workflows/:id/resume | Resume a paused workflow |
| POST | /agents/workflows/:id/cancel | Cancel unfinished tasks |
| GET | /agents/tasks | List tasks |
| POST | /agents/tasks/:id/retry | Retry an eligible failed or waiting task |
| POST | /agents/tasks/:id/reassign | Reassign with agent |
| POST | /agents/tasks/:id/cancel | Cancel a task and its dependents |
| POST | /agents/tasks/:id/review-check | Request an optional routed review |
| POST | /agents/tasks/:id/review | Record outcome and feedback |
| POST | /agents/tasks/:id/apply | Apply approved developer files |
| GET | /agents/messages | List messages, optionally filtered by workflowId |
| GET | /agents/reviews | List reviews, optionally filtered by workflowId |
| GET | /projects/:id/files | List file versions |
| GET | /projects/:id/files/:fileId | Read a file as text |

## Limitations

The workspace remains shared and does not implement per-user ownership. Workflows require D1 and file application requires R2. The Workers AI adapter is opt-in and no live inference was exercised in the test suite. A verified model is required before the router will run. There is no background scheduler, autonomous execution of generated code, external publishing or deployment. Applying multiple files can partially succeed if storage fails. Repeating apply uses the same file IDs and skips files already recorded in D1.
