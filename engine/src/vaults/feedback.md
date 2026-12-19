# Vault answer feedback

The requester can report one issue per card. The review queue stores the category, card ID, account ID, and timestamp. It does not store the prompt, answer text, source contents, or screen capture. The card ID can link the report to recovery and latency events when analytics is enabled.

Review pending reports from the service role. Compare recurring categories with `evidence_outcome` and `recovery_steps` in vault card events. Reproduce the failure with a public or synthetic document, or use an example the owner explicitly approved for review. Avoid copying production vault material into test fixtures.

For a confirmed regression, add a case to the nearest vault test and run it against both the current and proposed behavior. Replay the existing answer, recovery, chart, and scope suite, then compare against the blind benchmark before rollout. Mark a queue row reviewed after triage by setting `reviewed_at`. A report does not automatically change production prompts or training data.
