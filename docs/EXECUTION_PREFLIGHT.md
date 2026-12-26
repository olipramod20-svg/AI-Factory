# Execution preflight

Project Builder can inspect project file metadata and read a saved package manifest. It reports package scripts, detected runtimes, lockfiles, file count, and whether build and test scripts are declared.

The preflight never runs a script. Its build.status and tests.status values remain not_run. It reports preview as unavailable because no execution provider is configured. A declared command is text from a project manifest, not a verified runtime or a test result.

The read-only endpoint is GET /api/v1/projects/:id/runtime. The Project Builder overview displays the same preflight report.

Cloud execution, dependency installation, test execution, logs, cleanup, and live previews are not available in this phase. No sandbox was configured or tested.
