---
kb_export:
  doc_type: procedure
  title: "Headnode Failover Drill"
  purpose:
    summary: "Verify that the cluster headnode fails over to its standby within the agreed window, and that nothing downstream needs manual intervention."
    details:
      - label: "Why this is run quarterly"
        items:
          - "The standby node's state diverges slowly, so an untested failover is an unknown failover."
          - "Two of the three downstream mounts are configured by hand and drift."
  scope:
    - "Primary and standby headnodes in the production cluster"
    - "The shared scheduler state and its replication"
    - "Downstream compute node mounts"
  prerequisites:
    - label: "Access"
      items:
        - "Console access to both headnodes"
        - "Membership of the cluster operators group"
    - label: "Timing"
      items:
        - "A declared maintenance window of at least ninety minutes"
        - "No queued jobs with a wall time over four hours"
  dependencies:
    - "Scheduler replication service"
    - "Shared storage export"
    - "Monitoring agent on each compute node"
  related_documents:
    - "Cluster Runbook"
    - "Scheduler Replication Design"
  revision_history:
    - version: "1.0"
      date: "2026-04-02"
      author: "Operations"
      description: "First issue after the spring maintenance window."
    - version: "1.1"
      date: "2026-07-18"
      author: "Operations"
      description: "Added the pre-drill queue drain, which was previously assumed."
    - version: "1.2"
      date: "2026-10-01"
      author: "Operations"
      description: "Corrected the standby promotion order; the old order left the export read-only."
---

# Headnode Failover Drill

This paragraph sits between the title and the first heading, so it is preamble. The KB Preview overlay is expected to hide it, because the rendered document carries its own Purpose section instead.

A second preamble paragraph, for the same reason.

## Step-by-step

### Drain the queue

1. Announce the window on the operations channel.
2. Set the scheduler to drain and wait for running jobs to finish.
3. Confirm no job remains in a running state.

### Promote the standby

1. Stop the replication service on the primary.
2. Promote the standby and confirm it holds the virtual address.
3. Re-export the shared storage read-write from the new primary.

> [!warning] Order matters
> Promoting before the export is re-exported leaves the export read-only, and the compute nodes will silently queue writes until they time out.

### Verify downstream

1. On three sample compute nodes, confirm the mount is writable.
2. Submit a short canary job and confirm it completes.
3. Check the monitoring dashboard for stale agents.

```bash
scontrol update nodename=all state=resume
sinfo -R
```

| Check | Expected | Tolerance |
| --- | --- | --- |
| Virtual address held | Standby | 30 s |
| Export writable | Yes | 60 s |
| Canary job | Completes | 5 min |

### Filler for scroll testing

The next sections exist only to make this note long enough that the reading view virtualizes it, so the preview overlay is scrolled out of the rendered range and back again.

Paragraph one of the filler. The failover drill has been run eleven times and has failed twice, both times at the export step rather than the promotion step, which is why the warning above is phrased the way it is.

Paragraph two of the filler. The scheduler's replication lag is the figure most worth watching during the drill, because it is the one number that predicts how much queued state is lost.

Paragraph three of the filler. A drill that is declared successful without a canary job is not a successful drill, since the mount can be writable from the headnode and unwritable from a compute node.

Paragraph four of the filler. Monitoring agents are the slowest thing to recover, and they recover without help, so an operator watching only the dashboard will believe the drill failed for several minutes after it succeeded.

Paragraph five of the filler. The queue drain is the longest part of the window by a wide margin and is almost entirely waiting.

Paragraph six of the filler. Where a step says confirm, it means read the value back from the system rather than from the command that set it.

Paragraph seven of the filler. The hand-configured mounts are the known weak point, and replacing them with generated configuration has been deferred twice.

Paragraph eight of the filler. Nothing in this procedure requires a reboot, and a step that seems to require one is a sign that the promotion order was wrong.

Paragraph nine of the filler. The drill is deliberately run during business hours, because an out-of-hours drill tests the cluster without testing the people.

Paragraph ten of the filler. If the drill is abandoned partway, the recovery path is to fail back rather than to fix forward.

Paragraph eleven of the filler. The report goes on the operations channel the same day, including the timings, because the timings are the only thing that shows drift.

Paragraph twelve of the filler. The standby's divergence is measured before the drill and after it, and the two figures are recorded in the revision history of this document when they change the procedure.

Paragraph thirteen of the filler. This is the last filler paragraph.

## Related documents

- Cluster Runbook
- Scheduler Replication Design
